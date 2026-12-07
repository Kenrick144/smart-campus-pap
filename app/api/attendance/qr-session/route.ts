import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");
const makeToken = () => randomBytes(24).toString("base64url");

async function getActor() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { error: fail("Inicia sessão para continuar.", 401) } as const;
  const admin = createAdminClient();
  const { data: profile } = await admin.from("users").select("id,role,status").eq("id", user.id).maybeSingle();
  if (!profile || profile.status !== "Ativo" || !["Professor","Administrador","Administrador Adjunto"].includes(String(profile.role))) {
    return { error: fail("Não tens permissões para gerir a chamada QR.", 403) } as const;
  }
  return { user, profile, admin } as const;
}

function lisbonClock() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone:"Europe/Lisbon", weekday:"short", year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23" }).formatToParts(new Date());
  const get = (key: string) => parts.find(p => p.type === key)?.value ?? "";
  const day = ({Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7} as Record<string,number>)[get("weekday")] ?? 0;
  return { day, time: get("hour")+":"+get("minute"), date: get("year")+"-"+get("month")+"-"+get("day") };
}

export async function POST(request: Request) {
  const actor = await getActor();
  if ("error" in actor) return actor.error;
  const { user, profile, admin } = actor;
  const body = await request.json().catch(() => null) as { action?: string; horario_id?: string; session_id?: string } | null;
  const action = String(body?.action ?? "");
  if (action === "start") {
    const horarioId = String(body?.horario_id ?? "");
    if (!horarioId) return fail("Seleciona uma aula válida.");
    const { data: schedule } = await admin.from("horarios")
      .select("id,turma_id,professor_id,sala_id,hora_inicio,hora_fim,dia_semana")
      .eq("id", horarioId).maybeSingle();
    if (!schedule) return fail("A aula selecionada não existe.",404);
    const { data: assignment, error: assignmentError } = await admin.from("professores_disciplinas_turmas")
      .select("id").eq("professor_id", schedule.professor_id).eq("disciplina_turma_id", (await admin.from("horarios").select("disciplina_turma_id").eq("id", horarioId).single()).data?.disciplina_turma_id ?? "").maybeSingle();
    if (assignmentError || !assignment) return fail("O docente indicado no horário não está atribuído a esta disciplina e turma. Corrige a atribuição antes de iniciar a chamada.", 409);
    if (profile.role === "Professor" && String(schedule.professor_id) !== user.id) {
      const { data: turma } = await admin.from("turmas").select("professor_coordenador_id").eq("id", schedule.turma_id).maybeSingle();
      if (String(turma?.professor_coordenador_id) !== user.id) return fail("Só podes iniciar a chamada das tuas aulas ou da turma de que és Diretor de Turma.",403);
    }
    const clock = lisbonClock();
    if (Number(schedule.dia_semana) !== clock.day || clock.time < String(schedule.hora_inicio).slice(0,5) || clock.time >= String(schedule.hora_fim).slice(0,5)) {
      return fail("A chamada só pode ser iniciada durante o horário desta aula.",409);
    }
    if (!schedule.sala_id) return fail("Esta aula ainda não tem uma sala atribuída.",409);
    const token = makeToken();
    const now = Date.now();
    const { data: session, error } = await admin.from("presencas_qr_sessoes").insert({
      horario_id: horarioId, professor_id: user.id, token_hash: tokenHash(token),
      token_expires_at: new Date(now + 30_000).toISOString(),
      expires_at: new Date(now + 2 * 60 * 60 * 1000).toISOString(), estado: "Ativa",
    }).select("id").single();
    if (error || !session) return fail("Não foi possível iniciar a chamada QR. Confirma se a migração do módulo já foi aplicada.",500);
    return NextResponse.json({ ok:true, session_id:session.id, token, token_expires_at:new Date(now+30_000).toISOString() });
  }
  if (action === "rotate") {
    const sessionId = String(body?.session_id ?? "");
    if (!sessionId) return fail("Sessão QR inválida.");
    const { data: session } = await admin.from("presencas_qr_sessoes").select("id,horario_id,professor_id,estado,expires_at")
      .eq("id",sessionId).maybeSingle();
    if (!session || session.estado !== "Ativa" || new Date(session.expires_at).getTime() <= Date.now()) return fail("A chamada já terminou ou expirou.",410);
    if (String(session.professor_id) !== user.id && profile.role === "Professor") return fail("Não podes gerir esta chamada.",403);
    const { data: schedule } = await admin.from("horarios").select("hora_fim,dia_semana").eq("id",session.horario_id).maybeSingle();
    const clock = lisbonClock();
    if (!schedule || Number(schedule.dia_semana) !== clock.day || clock.time >= String(schedule.hora_fim).slice(0,5)) {
      await admin.from("presencas_qr_sessoes").update({estado:"Encerrada",updated_at:new Date().toISOString()}).eq("id",sessionId);
      return fail("O horário da aula terminou. A chamada foi encerrada.",410);
    }
    const token = makeToken();
    const expires = new Date(Date.now()+30_000).toISOString();
    const { error } = await admin.from("presencas_qr_sessoes").update({token_hash:tokenHash(token),token_expires_at:expires,updated_at:new Date().toISOString()}).eq("id",sessionId);
    if (error) return fail("Não foi possível renovar o QR Code.",500);
    return NextResponse.json({ok:true,session_id:sessionId,token,token_expires_at:expires});
  }
  if (action === "close") {
    const sessionId = String(body?.session_id ?? "");
    const { data: session } = await admin.from("presencas_qr_sessoes").select("id,professor_id").eq("id",sessionId).maybeSingle();
    if (!session) return fail("Chamada não encontrada.",404);
    if (String(session.professor_id) !== user.id && profile.role === "Professor") return fail("Não podes encerrar esta chamada.",403);
    const { error } = await admin.from("presencas_qr_sessoes").update({estado:"Encerrada",updated_at:new Date().toISOString()}).eq("id",sessionId);
    if (error) return fail("Não foi possível encerrar a chamada.",500);
    return NextResponse.json({ok:true});
  }
  return fail("Ação inválida.");
}
