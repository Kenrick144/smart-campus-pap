"use client";

import {useEffect,useState} from "react";
import AttendanceQrProjector from "./projector";

type Schedule={id:string;turma_nome:string;disciplina_nome:string;hora_inicio:string;hora_fim:string;dia_semana:number;alunos?:unknown[]};

export default function AttendanceQrCallPage(){
  const [schedules,setSchedules]=useState<Schedule[]>([]);
  const [error,setError]=useState("A carregar aulas…");
  useEffect(()=>{
    let active=true;
    fetch("/api/attendance/records",{cache:"no-store"}).then(async r=>{
      const data=await r.json();if(!r.ok)throw new Error(data.error||"Não foi possível carregar as aulas.");
      if(active){setSchedules(Array.isArray(data.schedules)?data.schedules:[]);setError("");}
    }).catch(e=>{if(active)setError(e instanceof Error?e.message:"Erro ao carregar aulas.");});
    return()=>{active=false;};
  },[]);
  return <main className="page-content"><div className="page-heading"><div><div className="eyebrow">GESTÃO ESCOLAR</div><h1>Chamada por QR Code</h1><p>Projeta o código temporário na sala para os alunos registarem a presença.</p></div></div>{error&&<p role="alert">{error}</p>}<AttendanceQrProjector schedules={schedules}/></main>;
}
