import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
type ImportRow = {
  turma_id: string;
  professor_id: string;
  disciplina_turma_id: string;
  sala_id: string | null;
  semana_inicio: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fim: string;
  observacoes?: string;
};

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

function validTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
}
function minutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function key(row: ImportRow) {
  return [row.semana_inicio, row.turma_id, row.professor_id, row.disciplina_turma_id, row.sala_id,
    row.dia_semana, row.hora_inicio.slice(0, 5), row.hora_fim.slice(0, 5)].join("|");
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return fail("Inicia sessão para importar horários.", 401);

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin.from("users")
    .select("role,status").eq("id", user.id).maybeSingle();
  if (profileError || !profile || profile.status !== "Ativo" ||
      !["Administrador", "Administrador Adjunto"].includes(String(profile.role))) {
    return fail("Apenas Administrador ou Administrador Adjunto com conta ativa pode importar horários.", 403);
  }

  const body = await request.json().catch(() => null) as {
    academic_year_id?: string; semana_inicio?: string; rows?: ImportRow[];
  } | null;
  const yearId = String(body?.academic_year_id ?? "");
  const rows = body?.rows;
  const weekStart = String(body?.semana_inicio ?? "");
  const parsedWeekStart = /^\d{4}-\d{2}-\d{2}$/.test(weekStart) ? new Date(weekStart + "T00:00:00.000Z") : null;
  if (!parsedWeekStart || Number.isNaN(parsedWeekStart.getTime()) || parsedWeekStart.toISOString().slice(0, 10) !== weekStart || parsedWeekStart.getUTCDay() !== 1) return fail("Seleciona uma segunda-feira válida para a semana da importação.");
  if (!yearId || !Array.isArray(rows) || rows.length === 0 || rows.length > 2000) {
    return fail("Indica o ano letivo e uma lista de 1 a 2000 horários.");
  }

  const { data: year, error: yearError } = await admin.from("anos_letivos")
    .select("id,ativo").eq("id", yearId).maybeSingle();
  if (yearError || !year || year.ativo !== true) return fail("O ano letivo não existe ou não está ativo.", 400);

  const normalized: ImportRow[] = [];
  const invalid: Array<{ index: number; reason: string }> = [];
  rows.forEach((raw, index) => {
    const row = raw as ImportRow;
    const item: ImportRow = {
      turma_id: String(row?.turma_id ?? ""),
      professor_id: String(row?.professor_id ?? ""),
      disciplina_turma_id: String(row?.disciplina_turma_id ?? ""),
      sala_id: row?.sala_id ? String(row.sala_id) : null,
      semana_inicio: weekStart,
      dia_semana: Number(row?.dia_semana),
      hora_inicio: String(row?.hora_inicio ?? ""),
      hora_fim: String(row?.hora_fim ?? ""),
      observacoes: String(row?.observacoes ?? "").slice(0, 500),
    };
    if (!item.turma_id || !item.professor_id || !item.disciplina_turma_id ||
        !Number.isInteger(item.dia_semana) || item.dia_semana < 1 ||
        item.dia_semana > 5 || !validTime(item.hora_inicio) || !validTime(item.hora_fim) ||
        minutes(item.hora_fim) <= minutes(item.hora_inicio)) {
      invalid.push({ index, reason: "Campos obrigatórios, dia ou intervalo horário inválido." });
      return;
    }
    normalized.push(item);
  });
  if (invalid.length) return NextResponse.json({ error: "Existem linhas inválidas; nada foi importado.", invalid }, { status: 422 });

  const classIds = [...new Set(normalized.map(r => r.turma_id))];
  const teacherIds = [...new Set(normalized.map(r => r.professor_id))];
  const linkIds = [...new Set(normalized.map(r => r.disciplina_turma_id))];
  const roomIds = [...new Set(normalized.map(r => r.sala_id).filter((id): id is string => Boolean(id)))];
  const [classes, teachers, links, rooms, teacherLinks] = await Promise.all([
    admin.from("turmas").select("id,ano_letivo_id,estado").in("id", classIds),
    admin.from("professores").select("id,professional_status").in("id", teacherIds),
    admin.from("disciplinas_turmas").select("id,turma_id,ativa").in("id", linkIds),
    roomIds.length ? admin.from("salas").select("id,estado").in("id", roomIds) : Promise.resolve({ data: [], error: null }),
    admin.from("professores_disciplinas_turmas").select("professor_id,disciplina_turma_id").in("professor_id", teacherIds).in("disciplina_turma_id", linkIds),
  ]);
  if (classes.error || teachers.error || links.error || rooms.error || teacherLinks.error) {
    return fail("Não foi possível validar os catálogos do Smart Campus.", 500);
  }
  const classMap = new Map((classes.data ?? []).map((r: Row) => [String(r.id), r]));
  const teacherMap = new Map((teachers.data ?? []).map((r: Row) => [String(r.id), r]));
  const linkMap = new Map((links.data ?? []).map((r: Row) => [String(r.id), r]));
  const roomMap = new Map((rooms.data ?? []).map((r: Row) => [String(r.id), r]));
  const teacherLinkSet = new Set((teacherLinks.data ?? []).map((r: Row) => String(r.professor_id) + "|" + String(r.disciplina_turma_id)));

  const candidates: ImportRow[] = [];
  normalized.forEach((row, index) => {
    const cls = classMap.get(row.turma_id) as Row | undefined;
    const teacher = teacherMap.get(row.professor_id) as Row | undefined;
    const link = linkMap.get(row.disciplina_turma_id) as Row | undefined;
    const room = row.sala_id ? roomMap.get(row.sala_id) as Row | undefined : undefined;
    const reason = !cls || String(cls.ano_letivo_id) !== yearId || cls.estado !== "Ativa" ? "Turma inexistente, inativa ou de outro ano letivo."
      : !teacher || teacher.professional_status !== "Ativo" ? "Professor inexistente ou inativo."
      : !link || link.ativa !== true || String(link.turma_id) !== row.turma_id ? "A disciplina não está associada à turma."
      : !teacherLinkSet.has(row.professor_id + "|" + row.disciplina_turma_id) ? "O professor não está atribuído a esta disciplina/turma."
      : row.sala_id && (!room || room.estado !== "Ativa") ? "Sala inexistente ou inativa."
      : "";
    if (reason) invalid.push({ index, reason }); else candidates.push(row);
  });
  if (invalid.length) return NextResponse.json({ error: "Há referências por corrigir; nada foi importado.", invalid }, { status: 422 });

  const seen = new Set<string>();
  for (let i = 0; i < candidates.length; i++) {
    const k = key(candidates[i]);
    if (seen.has(k)) invalid.push({ index: i, reason: "Linha repetida no próprio ficheiro." });
    seen.add(k);
  }
  if (invalid.length) return NextResponse.json({ error: "O ficheiro contém horários repetidos; nada foi importado.", invalid }, { status: 409 });

  const selectExisting = "id,turma_id,professor_id,disciplina_turma_id,sala_id,semana_inicio,dia_semana,hora_inicio,hora_fim";
  const [byClass, byTeacher, byRoom] = await Promise.all([
    admin.from("horarios").select(selectExisting).eq("semana_inicio", weekStart).in("turma_id", classIds),
    admin.from("horarios").select(selectExisting).eq("semana_inicio", weekStart).in("professor_id", teacherIds),
    roomIds.length ? admin.from("horarios").select(selectExisting).eq("semana_inicio", weekStart).in("sala_id", roomIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (byClass.error || byTeacher.error || byRoom.error) {
    return fail("Não foi possível verificar os horários já existentes.", 500);
  }
  const existingMap = new Map<string, Row>();
  for (const row of [...(byClass.data ?? []), ...(byTeacher.data ?? []), ...(byRoom.data ?? [])]) {
    existingMap.set(String(row.id), row as Row);
  }
  const existing = [...existingMap.values()];
  const existingKeys = new Set(existing.map((r: Row) => key({
    turma_id: String(r.turma_id), professor_id: String(r.professor_id),
    disciplina_turma_id: String(r.disciplina_turma_id), sala_id: r.sala_id ? String(r.sala_id) : null,
    semana_inicio: String(r.semana_inicio),
    dia_semana: Number(r.dia_semana), hora_inicio: String(r.hora_inicio),
    hora_fim: String(r.hora_fim),
  })));
  const toInsert = candidates.filter(row => !existingKeys.has(key(row)));
  const duplicateCount = candidates.length - toInsert.length;

  // Compara apenas horários novos com existentes e entre si; conflitos antigos
  // não relacionados não podem bloquear uma importação válida.
  const conflicts = (a: {semana_inicio:string;turma_id:string;professor_id:string;sala_id:string;dia_semana:number;start:number;end:number},
                    b: {semana_inicio:string;turma_id:string;professor_id:string;sala_id:string;dia_semana:number;start:number;end:number}) =>
    a.semana_inicio === b.semana_inicio && a.dia_semana === b.dia_semana && a.start < b.end && b.start < a.end &&
    (a.turma_id === b.turma_id || a.professor_id === b.professor_id || (a.sala_id !== "" && b.sala_id !== "" && a.sala_id === b.sala_id));
  const toComparable = (r: Row | ImportRow) => ({
    semana_inicio: String(r.semana_inicio),
    turma_id: String(r.turma_id), professor_id: String(r.professor_id), sala_id: String(r.sala_id ?? ""),
    dia_semana: Number(r.dia_semana), start: minutes(String(r.hora_inicio)), end: minutes(String(r.hora_fim)),
  });
  const oldRows = existing.map(toComparable);
  const newRows = toInsert.map(toComparable);
  for (let i = 0; i < newRows.length; i++) {
    if (oldRows.some(old => conflicts(newRows[i], old)) ||
        newRows.slice(i + 1).some(next => conflicts(newRows[i], next))) {
      return fail("Foi detetado um conflito de turma, professor ou sala. Nada foi importado.", 409);
    }
  }

  if (!toInsert.length) return NextResponse.json({ ok: true, inserted: 0, duplicates: duplicateCount, message: "Todos os horários já estavam importados." });
  const payload = toInsert.map(row => ({ ...row, observacoes: row.observacoes?.trim() || null }));
  const { data: inserted, error: insertError } = await admin.from("horarios").insert(payload).select("id");
  if (insertError) return fail("A base de dados recusou a importação: " + insertError.message, 400);

  await admin.from("logs").insert({
    user_id: user.id, acao: "Importação de horários Untis", entidade: "horarios",
    descricao: inserted.length + " horários importados para o ano letivo " + yearId + ".",
  });
  return NextResponse.json({ ok: true, inserted: inserted.length, duplicates: duplicateCount });
}
