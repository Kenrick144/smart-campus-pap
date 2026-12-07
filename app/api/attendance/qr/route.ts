import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const fail=(message:string,status=400)=>NextResponse.json({error:message},{status});
const hash=(value:string)=>createHash("sha256").update(value).digest("hex");

function lisbonClock(){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
 const get=(k:string)=>parts.find(p=>p.type===k)?.value??"";
 return {date:get("year")+"-"+get("month")+"-"+get("day"),time:get("hour")+":"+get("minute")};
}

export async function POST(request:Request){
 try{
  const supabase=await createClient();
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user)return fail("Inicia sessão antes de registar a presença.",401);
  const {data:profile}=await supabase.from("users").select("role,status").eq("id",user.id).maybeSingle();
  if(!profile||profile.status!=="Ativo"||profile.role!=="Aluno")return fail("A leitura QR está disponível para contas de aluno ativas.",403);
  const body=await request.json().catch(()=>null) as {code?:string}|null;
  const code=String(body?.code??"").trim();
  const match=/^SC-ATTENDANCE\|([0-9a-f-]{36})\|([A-Za-z0-9_-]{20,})$/.exec(code);
  if(!match)return fail("QR de chamada inválido ou desatualizado. Digitaliza o código atualmente apresentado na sala.");
  const sessionId=match[1],token=match[2],admin=createAdminClient(),now=new Date();
  const {data:session,error:sessionError}=await admin.from("presencas_qr_sessoes")
   .select("id,horario_id,professor_id,token_hash,token_expires_at,expires_at,estado")
   .eq("id",sessionId).maybeSingle();
  if(sessionError||!session||session.estado!=="Ativa"||new Date(session.expires_at).getTime()<=now.getTime()||
    new Date(session.token_expires_at).getTime()<=now.getTime()||session.token_hash!==hash(token)){
    return fail("Este QR Code expirou. Digitaliza o código mais recente projetado na sala.",410);
  }
  const {data:schedule}=await admin.from("horarios").select("id,turma_id,professor_id,sala_id,hora_inicio,hora_fim,dia_semana").eq("id",session.horario_id).maybeSingle();
  if(!schedule)return fail("A aula associada à chamada já não existe.",404);
  const clock=lisbonClock();
  const weekday=new Date(clock.date+"T12:00:00").getDay();
  const isoDay=weekday===0?7:weekday;
  if(Number(schedule.dia_semana)!==isoDay||clock.time<String(schedule.hora_inicio).slice(0,5)||clock.time>=String(schedule.hora_fim).slice(0,5)){
    return fail("A chamada já não está dentro do horário desta aula.",410);
  }
  const {data:membership}=await admin.from("alunos_turmas").select("aluno_id").eq("aluno_id",user.id).eq("turma_id",schedule.turma_id).is("data_fim",null).maybeSingle();
  if(!membership)return fail("Não estás inscrito na turma desta aula.",403);
  const {data:existing}=await admin.from("presencas").select("id").eq("aluno_id",user.id).eq("horario_id",schedule.id).eq("data",clock.date).maybeSingle();
  if(existing)return NextResponse.json({ok:true,message:"A tua presença nesta aula já estava registada."});
  const start=String(schedule.hora_inicio).slice(0,5).split(":").map(Number),current=clock.time.split(":").map(Number);
  const late=current[0]*60+current[1]>start[0]*60+start[1]+10;
  const {error:insertError}=await admin.from("presencas").insert({aluno_id:user.id,horario_id:schedule.id,data:clock.date,estado:late?"Atraso":"Presente"});
  if(insertError){if(insertError.code==="23505")return NextResponse.json({ok:true,message:"A tua presença nesta aula já estava registada."});return fail("Não foi possível guardar a presença.",400);}
  await admin.from("logs").insert({user_id:user.id,acao:"Presença registada por QR temporário",entidade:"presencas",descricao:"Presença registada na chamada QR da aula "+schedule.id+"."});
  return NextResponse.json({ok:true,message:late?"Presença registada como atraso.":"Presença registada com sucesso."});
 }catch(error){console.error("Erro ao registar presença por QR:",error);return fail("Ocorreu um erro inesperado ao registar a presença.",500);}
}
