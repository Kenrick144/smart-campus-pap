import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const adminRoles = ["Administrador", "Administrador Adjunto"];
const allowedTypes = new Set(["turmas", "users"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authorize(request: Request, requireAdmin: boolean) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Não autenticado." }, { status: 401 }) };
  const { data: profile, error: profileError } = await supabase.from("users").select("role, status").eq("id", user.id).maybeSingle();
  if (profileError || !profile || profile.status !== "Ativo") {
    return { response: NextResponse.json({ error: "Conta inativa ou perfil inválido." }, { status: 403 }) };
  }
  if (requireAdmin && !adminRoles.includes(String(profile.role))) {
    return { response: NextResponse.json({ error: "Só a Administração pode alterar a visibilidade." }, { status: 403 }) };
  }
  return { user, role: String(profile.role) };
}

function parseEntity(request: Request) {
  const url = new URL(request.url);
  const entity_type = url.searchParams.get("entity_type") ?? "";
  const entity_id = url.searchParams.get("entity_id") ?? "";
  return { entity_type, entity_id };
}

export async function GET(request: Request) {
  const auth = await authorize(request, false);
  if ("response" in auth) return auth.response;
  const { entity_type } = parseEntity(request);
  if (entity_type === "users" && !adminRoles.includes(auth.role)) return NextResponse.json({ error: "Só a Administração pode consultar contas ocultas." }, { status: 403 });
  if (!allowedTypes.has(entity_type)) return NextResponse.json({ error: "Tipo de entidade inválido." }, { status: 400 });
  const admin = createAdminClient();
  const { data, error } = await admin.from("entidades_ocultas").select("entity_id").eq("entity_type", entity_type);
  if (error) {
    console.error("Erro ao consultar entidades ocultas:", error.message);
    return NextResponse.json({ error: "Não foi possível carregar a visibilidade das entidades." }, { status: 500 });
  }
  return NextResponse.json({ ids: (data ?? []).map((row) => row.entity_id) }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request) {
  const auth = await authorize(request, true);
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null) as { entity_type?: unknown; entity_id?: unknown } | null;
  const entity_type = String(body?.entity_type ?? "");
  const entity_id = String(body?.entity_id ?? "");
  if (!allowedTypes.has(entity_type) || !uuidPattern.test(entity_id)) {
    return NextResponse.json({ error: "Entidade inválida." }, { status: 400 });
  }
  const admin = createAdminClient();
  if (entity_type === "users") {
    const { data: target, error: targetError } = await admin.from("users").select("id, role").eq("id", entity_id).maybeSingle();
    if (targetError || !target || ["Administrador", "Administrador Adjunto"].includes(String(target.role)) || entity_id === auth.user.id) {
      return NextResponse.json({ error: "Não podes ocultar esta conta." }, { status: 400 });
    }
  }
  const { error } = await admin.from("entidades_ocultas").upsert(
    { entity_type, entity_id, hidden_by: auth.user.id },
    { onConflict: "entity_type,entity_id", ignoreDuplicates: true }
  );
  if (error) {
    console.error("Erro ao ocultar entidade:", error.message);
    return NextResponse.json({ error: "Não foi possível ocultar a entidade." }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const auth = await authorize(request, true);
  if ("response" in auth) return auth.response;
  const { entity_type, entity_id } = parseEntity(request);
  if (!allowedTypes.has(entity_type) || !uuidPattern.test(entity_id)) {
    return NextResponse.json({ error: "Entidade inválida." }, { status: 400 });
  }
  const admin = createAdminClient();
  const { error } = await admin.from("entidades_ocultas").delete().eq("entity_type", entity_type).eq("entity_id", entity_id);
  if (error) {
    console.error("Erro ao restaurar entidade:", error.message);
    return NextResponse.json({ error: "Não foi possível voltar a mostrar a entidade." }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
