import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const allowedRoles = ["Administrador", "Administrador Adjunto", "Professor", "Funcionário"];

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Inicia sessão para consultar este equipamento." }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("role, status")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile || profile.status !== "Ativo" || !allowedRoles.includes(profile.role)) {
      return NextResponse.json({ error: "Não tens permissão para consultar o inventário de equipamentos." }, { status: 403 });
    }

    const body = await request.json() as { code?: string };
    const code = String(body.code ?? "").trim();
    const match = /^EQUIPAMENTO-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(code);

    if (!match) {
      return NextResponse.json({ error: "Código QR de equipamento inválido." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: equipment, error: equipmentError } = await admin
      .from("equipamentos")
      .select("id, nome, tipo, estado, numero_inventario, marca, modelo, sala_id")
      .eq("id", match[1])
      .maybeSingle();

    if (equipmentError) {
      console.error("Erro ao consultar equipamento por QR:", equipmentError);
      return NextResponse.json({ error: "Não foi possível consultar o equipamento." }, { status: 500 });
    }
    if (!equipment || equipment.estado === "Inativo") {
      return NextResponse.json({ error: "O equipamento não existe ou está inativo." }, { status: 404 });
    }

    const { data: room, error: roomError } = await admin
      .from("salas")
      .select("nome")
      .eq("id", equipment.sala_id)
      .maybeSingle();

    if (roomError) {
      return NextResponse.json({ error: "Não foi possível consultar a sala do equipamento." }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      equipment: {
        id: equipment.id,
        nome: equipment.nome,
        tipo: equipment.tipo,
        estado: equipment.estado,
        numeroInventario: equipment.numero_inventario,
        marca: equipment.marca,
        modelo: equipment.modelo,
        sala: room?.nome ?? "Sala não identificada",
      },
    });
  } catch (error) {
    console.error("Erro ao processar leitura QR de equipamento:", error);
    return NextResponse.json({ error: "Ocorreu um erro inesperado ao consultar o equipamento." }, { status: 500 });
  }
}
