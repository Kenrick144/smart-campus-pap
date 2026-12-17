"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState } from "react";

type Schedule = { id:string; turma_nome:string; disciplina_nome:string; hora_inicio:string; hora_fim:string; sala_nome?:string };
type Props = { schedules:Schedule[] };

export default function AttendanceQrProjector({schedules}:Props) {
  const [scheduleId,setScheduleId]=useState("");
  const [sessionId,setSessionId]=useState("");
  const [token,setToken]=useState("");
  const [qr,setQr]=useState("");
  const [expires,setExpires]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const selected=useMemo(()=>schedules.find(s=>s.id===scheduleId),[schedules,scheduleId]);

  useEffect(()=>{setScheduleId(schedules.length===1?schedules[0].id:"");},[schedules]);

  const makeQr=useCallback(async (id:string,value:string)=>{
    const payload="SC-ATTENDANCE|"+id+"|"+value;
    setQr(await QRCode.toDataURL(payload,{width:640,margin:2,errorCorrectionLevel:"H"}));
  },[]);

  const start=async()=>{
    if(!scheduleId)return;
    setBusy(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/attendance/qr-session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"start",horario_id:scheduleId})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Não foi possível iniciar a chamada.");
      setSessionId(result.session_id);setToken(result.token);setExpires(result.token_expires_at);
      await makeQr(result.session_id,result.token);
    }catch(e){setError(e instanceof Error?e.message:"Erro ao iniciar a chamada.");}
    finally{setBusy(false);}
  };

  useEffect(()=>{
    if(!sessionId)return;
    let active=true;
    const rotate=async()=>{
      try{
        const response=await fetch("/api/attendance/qr-session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"rotate",session_id:sessionId})});
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||"A chamada terminou.");
        if(active){setToken(result.token);setExpires(result.token_expires_at);await makeQr(sessionId,result.token);}
      }catch(e){if(active){setError(e instanceof Error?e.message:"A chamada terminou.");setSessionId("");}}
    };
    const timer=window.setInterval(()=>void rotate(),25_000);
    return()=>{active=false;window.clearInterval(timer);};
  },[sessionId,makeQr]);

  const close=async()=>{
    if(!sessionId)return;
    setBusy(true);
    try{await fetch("/api/attendance/qr-session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"close",session_id:sessionId})});}
    finally{setSessionId("");setToken("");setQr("");setBusy(false);setMessage("Chamada encerrada.");}
  };

  if(sessionId)return <section className="surface" style={{minHeight:"90vh",display:"grid",placeItems:"center",padding:32,textAlign:"center",background:"#fff"}}>
    <div style={{width:"100%",maxWidth:820}}>
      <div className="eyebrow">SMART CAMPUS · CHAMADA EM CURSO</div>
      <h1 style={{fontSize:"clamp(2rem,5vw,4rem)",margin:"12px 0"}}>{selected?.turma_nome} · {selected?.disciplina_nome}</h1>
      <p style={{fontSize:22,color:"#526071"}}>{selected?.hora_inicio?.slice(0,5)}–{selected?.hora_fim?.slice(0,5)} {selected?.sala_nome? "· "+selected.sala_nome:""}</p>
      {qr?<img src={qr} alt="QR Code temporário da chamada" style={{width:"min(66vw,520px)",height:"auto",margin:"24px auto"}}/>:<p>A gerar QR Code…</p>}
      <h2 style={{fontSize:28}}>Digitaliza para registar a tua presença</h2>
      <p>O código muda automaticamente a cada 25–30 segundos.</p>
      <p style={{fontVariantNumeric:"tabular-nums",color:"#64748b"}}>Válido até {expires?new Date(expires).toLocaleTimeString("pt-PT"):"—"}</p>
      <button className="button button-secondary" onClick={()=>window.print()}>Imprimir ecrã</button>{" "}
      <button className="button button-primary" disabled={busy} onClick={()=>void close()}>Terminar chamada</button>
    </div>
    <style jsx>{`@media print{button{display:none!important}body{background:#fff!important}}`}</style>
  </section>;

  return <section className="surface" style={{padding:20}}>
    <div style={{display:"flex",justifyContent:"flex-end",marginBottom:16}}>
      <Link href="/horarios" className="button button-secondary">← Voltar aos horários</Link>
    </div>
    <div className="surface-heading"><div><h2>Chamada por QR Code</h2><p>Apresenta um código temporário no projetor ou televisão da sala.</p></div></div>
    {schedules.length===1?<div className="surface" style={{padding:16,marginBottom:16}}><strong>Aula em curso</strong><p style={{margin:"8px 0 0"}}>{schedules[0].turma_nome} · {schedules[0].disciplina_nome}</p><p style={{margin:"4px 0 0",color:"#64748b"}}>{schedules[0].hora_inicio.slice(0,5)}–{schedules[0].hora_fim.slice(0,5)}</p></div>:<p role="status">{schedules.length===0?"Não tens nenhuma aula tua a decorrer neste momento. A chamada só pode ser iniciada durante a aula.":"Foram encontradas várias aulas em simultâneo. Verifica o horário antes de iniciar a chamada."}</p>}
    <button className="button button-primary" disabled={schedules.length!==1||!scheduleId||busy} onClick={()=>void start()}>{busy?"A iniciar…":"Iniciar chamada da aula em curso"}</button>
    {message&&<p role="status">{message}</p>}
    {error&&<p role="alert" style={{color:"#a53c45"}}>{error}</p>}
  </section>;
}
