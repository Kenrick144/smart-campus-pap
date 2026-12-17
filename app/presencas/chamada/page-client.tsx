"use client";
import {useEffect,useMemo,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import AttendanceQrProjector from "./projector";
type Schedule={id:string;turma_nome:string;disciplina_nome:string;hora_inicio:string;hora_fim:string;dia_semana:number;professor_id:string;alunos?:unknown[]};
function lisbonClock(){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
 const get=(key:string)=>parts.find(part=>part.type===key)?.value??"";
 const day=({Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7} as Record<string,number>)[get("weekday")]??0;
 return {day,time:get("hour")+":"+get("minute")};
}
export default function AttendanceQrCallPage(){
 const [schedules,setSchedules]=useState<Schedule[]>([]);
 const [userId,setUserId]=useState("");
 const [role,setRole]=useState("");
 const [error,setError]=useState("A validar permissões…");
 const [allowed,setAllowed]=useState(false);
 const [clockTick,setClockTick]=useState(0);
 useEffect(()=>{const timer=window.setInterval(()=>setClockTick(value=>value+1),15000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{
  let active=true;
  const load=async()=>{
   try{
    const supabase=createClient();
    const {data:{user},error:authError}=await supabase.auth.getUser();
    if(authError||!user)throw new Error("Inicia sessão para continuar.");
    const {data:profile,error:profileError}=await supabase.from("users").select("role,status").eq("id",user.id).maybeSingle();
    if(profileError||!profile||profile.status!=="Ativo"||!["Professor","Administrador","Administrador Adjunto"].includes(String(profile.role)))throw new Error("Não tens permissões para iniciar uma chamada QR.");
    const response=await fetch("/api/attendance/records",{cache:"no-store"});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||"Não foi possível carregar as aulas.");
    if(active){setUserId(user.id);setRole(String(profile.role));setSchedules(Array.isArray(data.schedules)?data.schedules:[]);setAllowed(true);setError("");}
   }catch(e){if(active)setError(e instanceof Error?e.message:"Erro ao carregar aulas.");}
  };
  void load();return()=>{active=false;};
 },[]);
 const activeSchedules=useMemo(()=>{
  void clockTick;const clock=lisbonClock();
  return schedules.filter(s=>(role!=="Professor"||s.professor_id===userId)&&s.dia_semana===clock.day&&clock.time>=s.hora_inicio.slice(0,5)&&clock.time<s.hora_fim.slice(0,5));
 },[schedules,role,userId,clockTick]);
 return <main className="page-content"><div className="page-heading"><div><div className="eyebrow">GESTÃO ESCOLAR</div><h1>Chamada por QR Code</h1><p>Projeta o código temporário na sala para os alunos registarem a presença.</p></div></div>{error&&<p role="alert">{error}</p>}{allowed&&<AttendanceQrProjector schedules={activeSchedules}/>}</main>;
}
