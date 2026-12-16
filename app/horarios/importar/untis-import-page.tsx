"use client";

import { useMemo, useState } from "react";

type Catalog = {
  academicYears: {id:string;nome:string}[];
  classes: {id:string;nome:string;ano_letivo_id:string}[];
  teachers: {id:string;nome:string;numero:string}[];
  disciplines: {id:string;codigo:string|null;nome:string}[];
  rooms: {id:string;nome:string}[];
  classDisciplineLinks: {id:string;turma_id:string;disciplina_id:string}[];
  teacherDisciplineClassLinks: {professor_id:string;disciplina_turma_id:string}[];
};
type Lesson = {line:number; class_code:string;teacher_code:string;subject_code:string;room_code:string;day_code:string;period_code:string};
const FILES = ["Turmas.TXT","Professores.TXT","Disciplinas.TXT","Salas.TXT","Horarios.TXT"];
// Códigos de dia e período são campos independentes no TXT do Untis.
const UNTIS_DAYS: Record<number,string> = {
  1:"Segunda-feira", 2:"Terça-feira", 3:"Quarta-feira", 4:"Quinta-feira", 5:"Sexta-feira",
};
// Grelha oficial dos dez períodos Untis, incluindo o período adicional confirmado.
const UNTIS_PERIODS: Record<string,{start:string;end:string}> = {
  "1": {start:"08:15",end:"09:15"},
  "2": {start:"09:15",end:"10:15"},
  "3": {start:"10:25",end:"11:25"},
  "4": {start:"11:25",end:"12:25"},
  "5": {start:"12:30",end:"13:30"},
  "6": {start:"13:35",end:"14:35"},
  "7": {start:"14:35",end:"15:35"},
  "8": {start:"15:45",end:"16:45"},
  "9": {start:"16:45",end:"17:45"},
  "10": {start:"17:50",end:"18:50"},
};
const norm = (v:string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
function parse(file:string) {
  return file.replace(/^\uFEFF/,"").split(/\r?\n/).filter(line=>line.trim()).map(line=>{
    const fields:string[]=[]; let value=""; let quoted=false;
    for(let i=0;i<line.length;i++){
      const ch=line[i];
      if(ch === '"'){
        if(quoted && line[i+1] === '"'){ value+='"'; i++; }
        else quoted=!quoted;
      } else if(ch === ';' && !quoted){ fields.push(value.trim()); value=""; }
      else value+=ch;
    }
    fields.push(value.trim());
    return fields;
  });
}
function readFile(file:File) { return new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result??""));r.onerror=()=>reject(new Error("Falha ao ler "+file.name));r.readAsText(file,"UTF-8");}); }

export default function UntisImportPage() {
  const [files,setFiles]=useState<Record<string,File>>({});
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [year,setYear]=useState("");
  const [weekStart,setWeekStart]=useState(()=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;});
  const [lessons,setLessons]=useState<Lesson[]>([]);
  const [ignoredWithoutClass,setIgnoredWithoutClass]=useState(0);
  const [codes,setCodes]=useState<Record<string,string>>({});
  const [periods,setPeriods]=useState<Record<string,{start:string;end:string}>>({});
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const codesNeeded=useMemo(()=>({
    class:[...new Set(lessons.map(x=>x.class_code).filter(Boolean))],
    teacher:[...new Set(lessons.map(x=>x.teacher_code).filter(Boolean))],
    subject:[...new Set(lessons.map(x=>x.subject_code).filter(Boolean))],
    room:[...new Set(lessons.map(x=>x.room_code).filter(Boolean))],
    period:[...new Set(lessons.map(x=>x.period_code).filter(Boolean))],
  }),[lessons]);
  async function prepare() {
    setError("");setMessage("");setBusy(true);
    try {
      const missing=FILES.filter(n=>!files[n]);
      if(missing.length) throw new Error("Seleciona os cinco ficheiros: "+missing.join(", "));
      const response=await fetch("/api/untis-import/catalogs");
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Falha ao carregar catálogos.");
      const loaded:Catalog=data;setCatalog(loaded);setYear(loaded.academicYears?.[0]?.id??"");
      const [classTxt,teacherTxt,subjectTxt,roomTxt,scheduleTxt]=await Promise.all(FILES.map(n=>readFile(files[n])));
      const raw=parse(scheduleTxt);
      const allParsed=raw.map((r,i)=>({line:i+1,class_code:r[1]??"",teacher_code:r[2]??"",subject_code:r[3]??"",room_code:r[4]??"",day_code:r[5]??"",period_code:r[6]??""}));
      const parsed=allParsed.filter(x=>x.class_code);
      setIgnoredWithoutClass(allParsed.length-parsed.length);
      if(!parsed.length) throw new Error("O ficheiro Horarios.TXT não contém aulas com turma.");
      setLessons(parsed);
      const initial:Record<string,string>={};
      for(const row of parse(classTxt)) {
        const found=loaded.classes.find(item=>norm(item.nome)===norm(row[0]??""));
        if(found&&row[0]) initial["class:"+row[0]]=found.id;
      }
      for(const row of parse(teacherTxt)) {
        const found=loaded.teachers.find(item=>norm(item.numero)===norm(row[0]??""));
        if(found&&row[0]) initial["teacher:"+row[0]]=found.id;
      }
      for(const row of parse(subjectTxt)) {
        const found=loaded.disciplines.find(item=>norm(item.codigo??"")===norm(row[0]??"")||norm(item.nome)===norm(row[1]??""));
        if(found&&row[0]) initial["subject:"+row[0]]=found.id;
      }
      for(const row of parse(roomTxt)) {
        const found=loaded.rooms.find(item=>norm(item.nome)===norm(row[1]??""));
        if(found&&row[0]) initial["room:"+row[0]]=found.id;
      }
      setCodes(initial);
      setPeriods(Object.fromEntries([...new Set(parsed.map(x=>x.period_code))].map(p=>[p,UNTIS_PERIODS[p]??{start:"",end:""}])));
      const manualPeriods=[...new Set(parsed.map(x=>x.period_code).filter(p=>!UNTIS_PERIODS[p]))];
      setMessage(parsed.length+" aulas lidas. Os períodos 1–10 foram preenchidos automaticamente. Confirma os mapeamentos."+ (manualPeriods.length ? " Períodos adicionais ("+manualPeriods.join(", ")+") precisam de confirmação manual." : ""));
    } catch(e) {setError(e instanceof Error?e.message:"Erro ao preparar ficheiros.");}
    finally {setBusy(false);}
  }
  function mappingOptions(kind:"class"|"teacher"|"subject"|"room") {
    if(!catalog) return [];
    if(kind==="class") return catalog.classes.filter(x=>x.ano_letivo_id===year).map(x=>({id:x.id,label:x.nome}));
    if(kind==="teacher") return catalog.teachers.map(x=>({id:x.id,label:`${x.numero} · ${x.nome}`}));
    if(kind==="subject") return catalog.disciplines.map(x=>({id:x.id,label:(x.codigo||"")+" · "+x.nome}));
    return catalog.rooms.map(x=>({id:x.id,label:x.nome}));
  }
  function setMap(kind:string,code:string,value:string) {setCodes(prev=>({...prev,[kind+":"+code]:value}));}
  async function commit() {
    if(!catalog) return;
    setError("");setMessage("");setBusy(true);
    try {
      const invalid=lessons.find(x=>!codes["class:"+x.class_code]||!codes["teacher:"+x.teacher_code]||!codes["subject:"+x.subject_code]||(x.room_code&&!codes["room:"+x.room_code])||!periods[x.period_code]?.start||!periods[x.period_code]?.end);
      if(invalid) throw new Error("Falta mapear turma, professor, disciplina, sala ou hora do período (linha "+invalid.line+").");
      const rows=lessons.map(x=>{
        const turma_id=codes["class:"+x.class_code], professor_id=codes["teacher:"+x.teacher_code];
        const subject_id=codes["subject:"+x.subject_code], room_id=x.room_code?codes["room:"+x.room_code]:null;
        const link=catalog.classDisciplineLinks.find(l=>l.turma_id===turma_id&&l.disciplina_id===subject_id);
        if(!link) throw new Error("A disciplina "+x.subject_code+" não está associada à turma "+x.class_code+".");
        if(!catalog.teacherDisciplineClassLinks.some(a=>a.professor_id===professor_id&&a.disciplina_turma_id===link.id)) throw new Error("O professor "+x.teacher_code+" não está atribuído à disciplina/turma "+x.class_code+".");
        const day=Number(x.day_code);
        if(!Number.isInteger(day)||!UNTIS_DAYS[day]) throw new Error("Código de dia inválido na linha "+x.line+".");
        const slot=periods[x.period_code];
        return {turma_id,professor_id,disciplina_turma_id:link.id,sala_id:room_id,dia_semana:day,hora_inicio:slot.start,hora_fim:slot.end};
      });
      const response=await fetch("/api/untis-import/commit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({academic_year_id:year,semana_inicio:weekStart,rows})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"A importação foi recusada.");
      setMessage("Importação concluída com sucesso! "+result.inserted+" horários novos; "+result.duplicates+" duplicados. A regressar ao módulo de horários…");
      window.setTimeout(()=>{window.location.assign("/horarios");},2200);
    } catch(e) {setError(e instanceof Error?e.message:"Erro na importação.");}
    finally {setBusy(false);}
  }
  return <main className="untis-page">
    <div className="untis-shell">
      <a className="untis-back" href="/horarios">← Voltar aos horários</a>
      <header className="untis-heading">
        <div>
          <span className="untis-eyebrow">GESTÃO DE HORÁRIOS</span>
          <h1>Importar horários do Untis</h1>
          <p>Importa os cinco ficheiros exportados pelo Untis e valida os dados antes de os guardar no Smart Campus.</p>
        </div>
        <span className="untis-heading-mark" aria-hidden="true">↥</span>
      </header>

      <section className="untis-info">
        <span className="untis-info-icon" aria-hidden="true">i</span>
        <p><strong>Importação segura.</strong> Nenhum horário é gravado nesta etapa. Primeiro vamos ler os ficheiros, associar os códigos e verificar os conflitos.</p>
      </section>

      <section className="untis-card">
        <div className="untis-card-heading">
          <div>
            <span className="untis-step">PASSO 1</span>
            <h2>Selecionar ficheiros</h2>
            <p>Escolhe os cinco ficheiros TXT exportados do Untis.</p>
          </div>
          <span className="untis-file-count">{Object.keys(files).length}/5 ficheiros</span>
        </div>
        <div className="untis-file-grid">
          {FILES.map((name,index)=><label key={name} className={`untis-file-field ${files[name]?"is-selected":""}`}>
            <span className="untis-file-number">{String(index+1).padStart(2,"0")}</span>
            <span className="untis-file-copy">
              <strong>{name}</strong>
              <small>{files[name] ? files[name].name : "Ficheiro TXT por selecionar"}</small>
            </span>
            <span className="untis-file-action">{files[name] ? "Selecionado ✓" : "Escolher ficheiro"}</span>
            <input type="file" accept=".txt,text/plain" onChange={e=>{const f=e.target.files?.[0];if(f)setFiles(p=>({...p,[name]:f}));}}/>
          </label>)}
        </div>
        <div className="untis-card-footer">
          <span>{Object.keys(files).length===5 ? "Todos os ficheiros estão selecionados." : `Faltam selecionar ${5-Object.keys(files).length} ficheiro(s).`}</span>
          <button className="untis-primary" disabled={busy||Object.keys(files).length!==5} onClick={prepare}>{busy?"A preparar…":"Ler ficheiros e preparar importação"} <span aria-hidden="true">→</span></button>
        </div>
      </section>

      {error&&<div className="untis-alert is-error" role="alert"><strong>Não foi possível continuar</strong><span>{error}</span></div>}
      {message&&<div className="untis-alert is-success" role="status"><strong>Preparação dos ficheiros</strong><span>{message}</span></div>}

      {catalog&&lessons.length>0&&<>
        <section className="untis-card">
          <div className="untis-card-heading">
            <div><span className="untis-step">PASSO 2</span><h2>Confirmar ano letivo e códigos</h2><p>Confirma as correspondências entre os códigos do Untis e os registos do Smart Campus.</p></div>
          </div>
          <label className="untis-year-field"><strong>Ano letivo de destino</strong><select value={year} onChange={e=>setYear(e.target.value)}>{catalog.academicYears.map(y=><option key={y.id} value={y.id}>{y.nome}</option>)}</select></label>
          <label className="untis-year-field"><strong>Segunda-feira da semana</strong><input type="date" value={weekStart} onChange={e=>setWeekStart(e.target.value)} required /></label>
          <h3 className="untis-section-title">Mapeamento dos códigos</h3>
          {(["class","teacher","subject","room"] as const).map(kind=><section key={kind} className="untis-map-group"><h4>{({class:"Turmas",teacher:"Professores",subject:"Disciplinas",room:"Salas"})[kind]}</h4>
            <div className="untis-map-list">{codesNeeded[kind].map(code=><label key={code} className="untis-map-row"><span>{code}</span><select value={codes[kind+":"+code]??""} onChange={e=>setMap(kind,code,e.target.value)}><option value="">— Selecionar correspondência —</option>{mappingOptions(kind).map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>)}</div>
          </section>)}
        </section>

        <section className="untis-card">
          <div className="untis-card-heading"><div><span className="untis-step">PASSO 3</span><h2>Períodos horários</h2><p>O dia (campo 6) e o período (campo 7) são independentes. Os dez períodos estão configurados, incluindo o período 10 (17:50–18:50).</p></div></div>
          <div className="untis-day-list">{Object.entries(UNTIS_DAYS).map(([code,name])=><span key={code}><strong>{code}</strong>{name}</span>)}</div>
          <div className="untis-period-grid">{Object.entries(UNTIS_PERIODS).map(([code,slot])=><div key={code} className="untis-period"><span>Período {code}</span><strong>{slot.start}–{slot.end}</strong></div>)}</div>
          {codesNeeded.period.filter(code=>!UNTIS_PERIODS[code]).length>0&&<div className="untis-extra-period">
            <strong>Períodos adicionais detetados</strong>
            <p>Define os horários adicionais antes de importar. Os códigos adicionais não reconhecidos devem ser confirmados antes de importar.</p>
            {codesNeeded.period.filter(code=>!UNTIS_PERIODS[code]).map(code=><div key={code} className="untis-extra-row"><strong>Período {code}</strong><input aria-label={"Início período "+code} type="time" value={periods[code]?.start??""} onChange={e=>setPeriods(p=>({...p,[code]:{...p[code],start:e.target.value}}))}/><input aria-label={"Fim período "+code} type="time" value={periods[code]?.end??""} onChange={e=>setPeriods(p=>({...p,[code]:{...p[code],end:e.target.value}}))}/></div>)}
          </div>}
          <div className="untis-summary"><strong>{lessons.length} aulas preparadas</strong><span>{ignoredWithoutClass} linhas sem turma ficam contabilizadas e fora da importação.</span></div>
          <div className="untis-card-footer"><span>Os dados só serão gravados após confirmação.</span><button className="untis-primary" disabled={busy||!year} onClick={commit}>{busy?"A importar…":"Confirmar e importar horários"} <span aria-hidden="true">→</span></button></div>
        </section>
      </>}
    </div>
  </main>;
}
