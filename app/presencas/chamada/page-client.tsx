"use client";

import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import AttendanceQrProjector from "./projector";

type Schedule={id:string;turma_nome:string;disciplina_nome:string;hora_inicio:string;hora_fim:string;dia_semana:number;alunos?:unknown[]};

export default function AttendanceQrCallPage(){
  const [schedules,setSchedules]=useState<Schedule[]>([]);
  const [error,setError]=useState("A validar permissões…");
  const [allowed,setAllowed]=useState(false);
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      try{
        const supabase=createClient();
        const {data:{user},error:authError}=await supabase.auth.getUser();
        if(authError||!user)throw new Error("Inicia sessão para continuar.");
        const {data:profile,error:profileError}=await supabase.from("users").select("role,status").eq("id",user.id).maybeSingle();
        if(profileError||!profile||profile.status!=="Ativo"||!["Professor","Administrador","Administrador Adjunto"].includes(String(profile.role))){
          throw new Error("Não tens permissões para iniciar uma chamada QR.");
        }
        const response=await fetch("/api/attendance/records",{cache:"no-store"});
        const data=await response.json();
        if(!response.ok)throw new Error(data.error||"Não foi possível carregar as aulas.");
        if(active){setSchedules(Array.isArray(data.schedules)?data.schedules:[]);setAllowed(true);setError("");}
      }catch(e){if(active)setError(e instanceof Error?e.message:"Erro ao carregar aulas.");}
    };
    void load();
    return()=>{active=false;};
  },[]);
  return <main className="page-content"><div className="page-heading"><div><div className="eyebrow">GESTÃO ESCOLAR</div><h1>Chamada por QR Code</h1><p>Projeta o código temporário na sala para os alunos registarem a presença.</p></div></div>{error&&<p role="alert">{error}</p>}{allowed&&<AttendanceQrProjector schedules={schedules}/>}</main>;
}
