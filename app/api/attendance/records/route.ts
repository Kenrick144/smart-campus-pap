import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

async function sessionProfile() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { error: fail("Inicia sessão para continuar.", 401) } as const;
  const admin = createAdminClient();
  const { data: profile } = await admin.from("users").select("id,role,status").eq("id", user.id).maybeSingle();
  if (!profile || profile.status !== "Ativo") return { error: fail("Conta inativa ou perfil inválido.", 403) } as const;
  if (!["Professor", "Administrador", "Administrador Adjunto", "Funcionário"].includes(String(profile.role))) {
    return { error: fail("Não tens permissões para gerir presenças.", 403) } as const;
  }
  return { user, profile, admin } as const;
}

export async function GET() {
  const session = await sessionProfile();
  if ("error" in session) return session.error;
  const { user, profile, admin } = session;
  const { data: schedules, error } = await admin.from("horarios")
    .select("id,turma_id,professor_id,hora_inicio,hora_fim,dia_semana,disciplina_turma_id")
    .order("dia_semana", { ascending: true });
  if (error) return fail("Não foi possível carregar as aulas.", 500);
  const allRows = (schedules ?? []) as Row[];
  const teacherIds = [...new Set(allRows.map(r => String(r.professor_id)).filter(Boolean))];
  const relationIds = [...new Set(allRows.map(r => String(r.disciplina_turma_id)).filter(Boolean))];
  const { data: assignments, error: assignmentsError } = teacherIds.length && relationIds.length
    ? await admin.from("professores_disciplinas_turmas").select("professor_id,disciplina_turma_id").in("professor_id", teacherIds).in("disciplina_turma_id", relationIds)
    : { data: [], error: null };
  if (assignmentsError) return fail("Não foi possível validar as atribuições dos docentes.", 500);
  const validAssignments = new Set((assignments ?? []).map(item => String(item.professor_id) + ":" + String(item.disciplina_turma_id)));
  const validRows = allRows.filter(r => validAssignments.has(String(r.professor_id) + ":" + String(r.disciplina_turma_id)));
  let rows = validRows;
  if (profile.role === "Professor") {
    const { data: coordinatedClasses } = await admin.from("turmas").select("id")
      .eq("professor_coordenador_id", user.id);
    const coordinatedIds = new Set((coordinatedClasses ?? []).map(row => String(row.id)));
    rows = validRows.filter(r => String(r.professor_id) === user.id || coordinatedIds.has(String(r.turma_id)));
  }
  const classIds = [...new Set(rows.map(r => String(r.turma_id)))];
  const disciplineLinkIds = [...new Set(rows.map(r => String(r.disciplina_turma_id)).filter(Boolean))];

  const [{ data: classes }, { data: links }] = await Promise.all([
    classIds.length ? admin.from("turmas").select("id,nome").in("id", classIds) : Promise.resolve({ data: [] as Row[] }),
    disciplineLinkIds.length ? admin.from("disciplinas_turmas").select("id,disciplina_id").in("id", disciplineLinkIds) : Promise.resolve({ data: [] as Row[] }),
  ]);
  const classById = new Map(((classes ?? []) as Row[]).map(r => [String(r.id), r]));
  const linkRows = (links ?? []) as Row[];
  const disciplineIds = [...new Set(linkRows.map(r => String(r.disciplina_id)).filter(Boolean))];
  const { data: disciplines } = disciplineIds.length
    ? await admin.from("disciplinas").select("id,nome").in("id", disciplineIds)
    : { data: [] as Row[] };
  const disciplineById = new Map(((disciplines ?? []) as Row[]).map(r => [String(r.id), String(r.nome)]));
  const disciplineByLink = new Map(linkRows.map(r => [String(r.id), disciplineById.get(String(r.disciplina_id)) ?? "Disciplina"]));

  const membershipsResult = classIds.length
    ? await admin.from("alunos_turmas").select("aluno_id,turma_id").in("turma_id", classIds).is("data_fim", null)
    : { data: [] as Row[], error: null };
  if (membershipsResult.error) return fail("Não foi possível carregar os alunos das turmas.", 500);
  const memberships = (membershipsResult.data ?? []) as Row[];
  const studentIds = [...new Set(memberships.map(r => String(r.aluno_id)))];
  const { data: students } = studentIds.length
    ? await admin.from("users").select("id,name").in("id", studentIds)
    : { data: [] as Row[] };
  const studentById = new Map(((students ?? []) as Row[]).map(r => [String(r.id), String(r.name ?? "Aluno")]));
  const studentsByClass = new Map<string, Array<{ id: string; name: string }>>();
  for (const membership of memberships) {
    const classId = String(membership.turma_id);
    const studentId = String(membership.aluno_id);
    studentsByClass.set(classId, [...(studentsByClass.get(classId) ?? []), { id: studentId, name: studentById.get(studentId) ?? "Aluno" }]);
  }

  return NextResponse.json({ schedules: rows.map(r => ({
    id: String(r.id), turma_id: String(r.turma_id), turma_nome: String(classById.get(String(r.turma_id))?.nome ?? "Turma"),
    disciplina_nome: disciplineByLink.get(String(r.disciplina_turma_id)) ?? "Disciplina",
    hora_inicio: String(r.hora_inicio), hora_fim: String(r.hora_fim), dia_semana: Number(r.dia_semana),
    alunos: studentsByClass.get(String(r.turma_id)) ?? [],
  })) });
}

export async function POST(request: Request) {
  const session = await sessionProfile();
  if ("error" in session) return session.error;
  const { user, profile, admin } = session;
  const body = await request.json().catch(() => null) as {
    horario_id?: string; aluno_id?: string; data?: string; estado?: string; observacoes?: string;
    registos?: Array<{ aluno_id?: string; estado?: string; observacoes?: string }>;
  } | null;
  if (Array.isArray(body?.registos)) {
    const horarioId = String(body?.horario_id ?? "");
    const date = String(body?.data ?? "");
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + "T12:00:00Z") : null;
    const validDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date);
    if (!horarioId || !validDate || !body.registos.length || body.registos.length > 200) {
      return fail("Seleciona uma aula, uma data e pelo menos um aluno.");
    }
    const { data: schedule } = await admin.from("horarios")
      .select("id,turma_id,professor_id,disciplina_turma_id,dia_semana").eq("id", horarioId).maybeSingle();
    if (!schedule) return fail("A aula selecionada não existe.", 404);
    const lessonWeekday = parsedDate!.getUTCDay() === 0 ? 7 : parsedDate!.getUTCDay();
    if (lessonWeekday !== Number(schedule.dia_semana)) return fail("A data selecionada não corresponde ao dia da semana desta aula.");
    const { data: assignment, error: assignmentError } = await admin.from("professores_disciplinas_turmas")
      .select("id").eq("professor_id", schedule.professor_id).eq("disciplina_turma_id", schedule.disciplina_turma_id).maybeSingle();
    if (assignmentError || !assignment) return fail("O docente indicado no horário não está atribuído a esta disciplina e turma.", 409);
    if (profile.role === "Professor" && String(schedule.professor_id) !== user.id) {
      const { data: turma } = await admin.from("turmas").select("professor_coordenador_id")
        .eq("id", schedule.turma_id).maybeSingle();
      if (String(turma?.professor_coordenador_id) !== user.id) {
        return fail("Só podes registar presenças nas tuas aulas ou na turma de que és Diretor de Turma.", 403);
      }
    }
    const records = body.registos.map(item => ({
      aluno_id: String(item.aluno_id ?? ""),
      horario_id: horarioId,
      data: date,
      estado: String(item.estado ?? ""),
      observacoes: String(item.observacoes ?? "").trim().slice(0, 1000) || null,
    }));
    if (records.some(item => !item.aluno_id || !["Presente", "Falta", "Atraso"].includes(item.estado))) {
      return fail("A lista contém alunos ou estados inválidos.");
    }
    if (new Set(records.map(item => item.aluno_id)).size !== records.length) {
      return fail("A lista contém alunos repetidos.");
    }
    const studentIds = records.map(item => item.aluno_id);
    const { data: memberships, error: membershipError } = await admin.from("alunos_turmas")
      .select("aluno_id").eq("turma_id", schedule.turma_id).is("data_fim", null).in("aluno_id", studentIds);
    if (membershipError) return fail("Não foi possível validar os alunos da turma.", 500);
    const allowed = new Set((memberships ?? []).map(item => String(item.aluno_id)));
    if (records.some(item => !allowed.has(item.aluno_id))) return fail("Um ou mais alunos não pertencem a esta turma ativa.", 403);
    const { data: inserted, error: insertError } = await admin.from("presencas")
      .upsert(records, { onConflict: "aluno_id,horario_id,data", ignoreDuplicates: true }).select("id");
    if (insertError) return fail("Não foi possível guardar a lista de presenças: " + insertError.message, 400);
    const insertedCount = inserted?.length ?? 0;
    await admin.from("logs").insert({
      user_id: user.id, acao: "Registo de presenças em lote", entidade: "presencas",
      descricao: insertedCount + " registos guardados na aula " + horarioId + " em " + date + ".",
    });
    return NextResponse.json({ ok: true, inserted: insertedCount, skipped: records.length - insertedCount });
  }
  const horarioId = String(body?.horario_id ?? "");
  const alunoId = String(body?.aluno_id ?? "");
  const date = String(body?.data ?? "");
  const state = String(body?.estado ?? "");
  const notes = String(body?.observacoes ?? "").trim().slice(0, 1000);
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + "T12:00:00Z") : null;
  const validDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date);
  if (!horarioId || !alunoId || !validDate || !["Presente", "Falta", "Atraso"].includes(state)) {
    return fail("Seleciona a aula, o aluno, a data e um estado válido.");
  }

  const { data: schedule } = await admin.from("horarios")
    .select("id,turma_id,professor_id,disciplina_turma_id,dia_semana").eq("id", horarioId).maybeSingle();
  if (!schedule) return fail("A aula selecionada não existe.", 404);
  const lessonWeekday = parsedDate!.getUTCDay() === 0 ? 7 : parsedDate!.getUTCDay();
  if (lessonWeekday !== Number(schedule.dia_semana)) return fail("A data selecionada não corresponde ao dia da semana desta aula.");
  const { data: assignment, error: assignmentError } = await admin.from("professores_disciplinas_turmas")
    .select("id").eq("professor_id", schedule.professor_id).eq("disciplina_turma_id", schedule.disciplina_turma_id).maybeSingle();
  if (assignmentError || !assignment) return fail("O docente indicado no horário não está atribuído a esta disciplina e turma.", 409);
  if (profile.role === "Professor" && String(schedule.professor_id) !== user.id) {
    const { data: turma } = await admin.from("turmas").select("professor_coordenador_id")
      .eq("id", schedule.turma_id).maybeSingle();
    if (String(turma?.professor_coordenador_id) !== user.id) {
      return fail("Só podes registar presenças nas tuas aulas ou na turma de que és Diretor de Turma.", 403);
    }
  }
  const { data: membership } = await admin.from("alunos_turmas")
    .select("aluno_id").eq("aluno_id", alunoId).eq("turma_id", schedule.turma_id).is("data_fim", null).maybeSingle();
  if (!membership) return fail("O aluno não pertence a esta turma ativa.", 403);

  const { data: existing, error: existingError } = await admin.from("presencas").select("id")
    .eq("aluno_id", alunoId).eq("horario_id", horarioId).eq("data", date).maybeSingle();
  if (existingError) return fail("Não foi possível verificar registos duplicados.", 500);
  if (existing) return fail("Já existe um registo para este aluno nesta aula e data.", 409);

  const { data: inserted, error } = await admin.from("presencas").insert({
    aluno_id: alunoId, horario_id: horarioId, data: date, estado: state, observacoes: notes || null,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") return fail("Já existe um registo para este aluno nesta aula e data.", 409);
    return fail("Não foi possível guardar a presença.", 400);
  }
  await admin.from("logs").insert({
    user_id: user.id, acao: "Registo de presença manual", entidade: "presencas",
    descricao: state + " registado para o aluno " + alunoId + " no horário " + horarioId + ".",
  });
  return NextResponse.json({ ok: true, id: inserted.id });
}

export async function PATCH(request: Request) {
  const session = await sessionProfile();
  if ("error" in session) return session.error;
  const { user, profile, admin } = session;
  const body = await request.json().catch(() => null) as { id?: string; estado?: string; observacoes?: string } | null;
  const id = String(body?.id ?? "");
  const state = String(body?.estado ?? "");
  const notes = String(body?.observacoes ?? "").trim().slice(0, 1000);
  if (!id || !["Presente", "Falta", "Atraso"].includes(state)) return fail("Indica um registo e um estado válido.");

  const { data: presence } = await admin.from("presencas")
    .select("id,horario_id,aluno_id").eq("id", id).maybeSingle();
  if (!presence) return fail("O registo de presença não existe.", 404);
  const { data: schedule } = await admin.from("horarios")
    .select("id,turma_id,professor_id").eq("id", presence.horario_id).maybeSingle();
  if (!schedule) return fail("A aula associada ao registo não existe.", 404);

  if (profile.role === "Professor") {
    const { data: turma } = await admin.from("turmas").select("professor_coordenador_id")
      .eq("id", schedule.turma_id).maybeSingle();
    const isTeacher = String(schedule.professor_id) === user.id;
    const isDirector = String(turma?.professor_coordenador_id) === user.id;
    if (!isTeacher && !isDirector) return fail("Não podes alterar presenças desta turma.", 403);
  }

  const { error } = await admin.from("presencas")
    .update({ estado: state, observacoes: notes || null }).eq("id", id);
  if (error) return fail("Não foi possível atualizar a presença.", 400);
  await admin.from("logs").insert({
    user_id: user.id, acao: "Alteração de presença", entidade: "presencas",
    descricao: "Registo " + id + " atualizado para " + state + ".",
  });
  return NextResponse.json({ ok: true, id });
}
