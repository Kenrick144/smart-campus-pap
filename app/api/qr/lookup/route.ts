import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const allowedRoles = ["Administrador", "Administrador Adjunto", "Professor", "Funcionário"];

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Inicia sessão para consultar este código QR." }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("role, status")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile || profile.status !== "Ativo" || !allowedRoles.includes(profile.role)) {
      return NextResponse.json({ error: "Não tens permissão para consultar códigos QR do campus." }, { status: 403 });
    }

    let body: { code?: string };
    try {
      body = await request.json() as { code?: string };
    } catch {
      return NextResponse.json({ error: "Pedido inválido. Envia um código QR válido." }, { status: 400 });
    }
    const code = String(body.code ?? "").trim();
    if (code.length > 100) {
      return NextResponse.json({ error: "O código QR excede o tamanho permitido." }, { status: 400 });
    }

    const roomMatch = /^SALA-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(code);
    if (roomMatch) {
      const admin = createAdminClient();
      if (profile.role === "Professor") {
        const { data: schedules, error: scheduleError } = await admin
          .from("horarios")
          .select("sala_id")
          .eq("professor_id", user.id);
        if (scheduleError) {
          console.error("Erro ao validar a sala atribuída ao professor:", scheduleError);
          return NextResponse.json({ error: "Não foi possível validar a sala desta aula." }, { status: 500 });
        }
        const assignedRoomIds = new Set((schedules ?? []).map((schedule) => String(schedule.sala_id ?? "")).filter(Boolean));
        if (!assignedRoomIds.has(roomMatch[1])) {
          return NextResponse.json({ error: "Esta sala não está atribuída às tuas aulas." }, { status: 404 });
        }
      }

      const { data: room, error: roomError } = await admin
        .from("salas")
        .select("id, nome, estado, edificio, piso")
        .eq("id", roomMatch[1])
        .maybeSingle();

      if (roomError) {
        console.error("Erro ao consultar sala por QR:", roomError);
        return NextResponse.json({ error: "Não foi possível consultar a sala." }, { status: 500 });
      }
      if (!room || room.estado === "Inativo") {
        return NextResponse.json({ error: "A sala não existe ou está inativa." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, room });
    }

    const match = /^EQUIPAMENTO-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(code);

    if (!match) {
      return NextResponse.json({ error: "Código QR de equipamento inválido." }, { status: 400 });
    }

    if (profile.role === "Professor") {
      return NextResponse.json({ error: "O acesso aos QR de equipamentos está reservado à gestão do campus." }, { status: 403 });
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

