"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import CampusShell from "../campus-shell";
import { campusNavigation } from "../lib/campus-navigation";

type Justification = {
  id: string; motivo: string; estado: "Pendente" | "Aceite" | "Rejeitada";
  decisao_motivo?: string | null; anexo_url?: string; anexo_path?: string;
  historico?: Array<{ estado_anterior: string | null; estado_novo: string; motivo_decisao?: string | null; created_at: string }>;
};
type Attendance = {
  id: string; aluno_id: string; aluno_nome: string; turma_nome: string; disciplina_nome: string;
  data: string; estado: string; hora_inicio: string; hora_fim: string; coordenador_id: string;
  justificacao: Justification | null;
};
type Role = "Aluno" | "Professor" | "Funcionário" | "Administrador Adjunto" | "Administrador";
type TeachingSchedule = { id: string; turma_id: string; turma_nome: string; disciplina_nome: string; hora_inicio: string; hora_fim: string; dia_semana: number; alunos: Array<{ id: string; name: string }> };

const dateLabel = (value: string) => value ? new Date(value + "T12:00:00").toLocaleDateString("pt-PT") : "—";
const stateLabel = (value: string) => value === "Falta" ? "Falta" : value === "Falta justificada" ? "Falta justificada" : value === "Atraso" ? "Atraso" : value;
const weekdayForDate = (value: string) => {
  const date = new Date(value + "T12:00:00");
  return date.getDay() === 0 ? 7 : date.getDay();
};
const shiftDate = (value: string, days: number) => {
  const date = new Date(value + "T12:00:00");
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};



export default function AttendanceWorkspace() {
  const supabase = useMemo(() => createClient(), []);
  const [role, setRole] = useState<Role | "">("");
  const [userId, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [month, setMonth] = useState("");
  const [studentFilter, setStudentFilter] = useState("Todos");
  const [subjectFilter, setSubjectFilter] = useState("Todas");
  const [selected, setSelected] = useState<Attendance | null>(null);
  const [selectedAction, setSelectedAction] = useState<"justify" | "review" | "edit">("justify");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  const [lessons, setLessons] = useState<Array<{id:string;turma_id:string;turma_nome:string;disciplina_nome:string;hora_inicio:string;hora_fim:string;alunos:Array<{id:string;nome:string}>}>>([]);
  const [lessonId, setLessonId] = useState("");
  const [registerStudentId, setRegisterStudentId] = useState("");
  const [registerDate, setRegisterDate] = useState(new Date().toISOString().slice(0,10));
  const [registerState, setRegisterState] = useState("Presente");
  const [registerObservations, setRegisterObservations] = useState("");
  const [teachingSchedules, setTeachingSchedules] = useState<TeachingSchedule[]>([]);
  const [scheduleId, setScheduleId] = useState("");
  const [attendanceStudentId, setAttendanceStudentId] = useState("");
  const [attendanceMarks, setAttendanceMarks] = useState<Record<string, "Presente" | "Falta" | "Atraso">>({});
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Lisbon" }));
  const [attendanceState, setAttendanceState] = useState<"Presente" | "Falta" | "Atraso">("Presente");
  const [attendanceNotes, setAttendanceNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Inicia sessão para consultar as presenças.");
      setUserId(user.id);
      const { data: profile, error: profileError } = await supabase.from("users").select("role,status,name,email").eq("id", user.id).maybeSingle();
      if (profileError || !profile || profile.status !== "Ativo") throw new Error("Não foi possível validar o teu perfil.");
      setRole(profile.role as Role);
      setUserName(profile.name ?? "");
      setUserEmail(profile.email ?? user.email ?? "");
      if (profile.role === "Professor") {
        const scheduleResponse = await fetch("/api/attendance/records", { cache: "no-store" });
        const scheduleResult = await scheduleResponse.json();
        if (!scheduleResponse.ok) throw new Error(scheduleResult.error || "Não foi possível carregar as aulas.");
        setTeachingSchedules(Array.isArray(scheduleResult.schedules) ? scheduleResult.schedules as TeachingSchedule[] : []);
      } else {
        setTeachingSchedules([]);
      }
      const response = await fetch("/api/attendance/justifications", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os registos.");
      setRecords(Array.isArray(result.records) ? result.records as Attendance[] : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ocorreu um erro ao carregar os dados.");
    } finally { setLoading(false); }
  }, [supabase]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const students = useMemo(() => [...new Set(records.map(item => item.aluno_nome))].sort((a,b)=>a.localeCompare(b,"pt-PT")), [records]);
  const subjects = useMemo(() => [...new Set(records.map(item => item.disciplina_nome))].sort((a,b)=>a.localeCompare(b,"pt-PT")), [records]);
  const filtered = useMemo(() => records.filter(item =>
    (!month || item.data.startsWith(month)) &&
    (studentFilter === "Todos" || item.aluno_nome === studentFilter) &&
    (subjectFilter === "Todas" || item.disciplina_nome === subjectFilter)
  ), [records, month, studentFilter, subjectFilter]);

  const totals = useMemo(() => ({
    present: filtered.filter(item => item.estado === "Presente").length,
    absent: filtered.filter(item => item.estado === "Falta" || item.estado === "Falta justificada").length,
    late: filtered.filter(item => item.estado === "Atraso").length,
    justified: filtered.filter(item => item.estado === "Falta justificada").length,
    pending: filtered.filter(item => item.justificacao?.estado === "Pendente").length,
  }), [filtered]);

  const canDecide = role === "Administrador" || role === "Administrador Adjunto" ||
    (role === "Professor" && selected?.coordenador_id === userId);

  const selectedSchedule = teachingSchedules.find(item => item.id === scheduleId) ?? null;
  const schedulesForDate = useMemo(
    () => teachingSchedules.filter(item => item.dia_semana === weekdayForDate(attendanceDate))
      .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio)),
    [teachingSchedules, attendanceDate]
  );
  const todayLisbon = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Lisbon" });
  const attendanceDateLabel = new Date(attendanceDate + "T12:00:00").toLocaleDateString("pt-PT", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });

  async function submitAttendance(event: FormEvent) {
    event.preventDefault();
    if (!scheduleId || !attendanceDate || !selectedSchedule?.alunos.length) {
      setError("Seleciona a aula e a data. A turma tem de ter alunos ativos."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/attendance/records", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ horario_id: scheduleId, data: attendanceDate, registos: selectedSchedule.alunos.map(student => ({ aluno_id: student.id, estado: attendanceMarks[student.id] ?? "Presente", observacoes: attendanceNotes })) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível registar a presença.");
      setNotice(`${result.inserted ?? 0} presenças guardadas${result.skipped ? ` · ${result.skipped} já existiam e foram preservadas` : ""}.`);
      setAttendanceNotes("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível guardar o registo.");
    } finally { setBusy(false); }
  }

  async function submitAttendanceUpdate(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/attendance/records", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selected.id, estado: attendanceState, observacoes: attendanceNotes }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível alterar a presença.");
      setNotice("Registo de presença atualizado.");
      setSelected(null); setAttendanceNotes("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível alterar a presença.");
    } finally { setBusy(false); }
  }

  async function submitJustification(event: FormEvent) {
    event.preventDefault();
    if (!selected || reason.trim().length < 10) return;
    setBusy(true); setError(""); setNotice("");
    let uploadedPath = "";
    try {
      if (file) {
        const allowed = ["application/pdf", "image/jpeg", "image/png"];
        if (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error("O anexo deve ser PDF, JPG ou PNG e não pode exceder 10 MB.");
        uploadedPath = selected.id + "/" + crypto.randomUUID() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const { error: uploadError } = await supabase.storage.from("justificacoes-faltas").upload(uploadedPath, file, { contentType: file.type, upsert: false });
        if (uploadError) throw new Error("Não foi possível carregar o comprovativo: " + uploadError.message);
      }
      const response = await fetch("/api/attendance/justifications", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presenca_id: selected.id, motivo: reason.trim(), anexo_path: uploadedPath }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível submeter a justificação.");
      setNotice("Justificação submetida. Estado: Pendente.");
      setSelected(null); setReason(""); setFile(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível submeter a justificação.");
      if (uploadedPath) await supabase.storage.from("justificacoes-faltas").remove([uploadedPath]);
    } finally { setBusy(false); }
  }

  async function decide(item: Attendance, state: "Aceite" | "Rejeitada") {
    if (!item.justificacao) return;
    if (state === "Rejeitada" && decisionReason.trim().length < 5) {
      setError("Indica o motivo da rejeição (mínimo 5 caracteres)."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/attendance/justifications", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.justificacao.id, estado: state, decisao_motivo: decisionReason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível registar a decisão.");
      setNotice(state === "Aceite" ? "Justificação aceite. A falta passou a Falta justificada." : "Justificação rejeitada. A falta original foi preservada.");
      setDecisionReason("");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Erro ao decidir."); }
    finally { setBusy(false); }
  }

  return <CampusShell
    title="Presenças"
    pathname="/presencas"
    role={(role || "Aluno") as Role}
    userName={userName}
    userEmail={userEmail}
    navigationItems={campusNavigation.filter(item => item.roles.includes(role || "Aluno"))}
    searchValue={searchValue}
    onSearchChange={setSearchValue}
    showCampusInfo={false}
    onToggleCampusInfo={() => undefined}
    activeAcademicYear={null}
    showNotifications={showNotifications}
    notifications={[]}
    notificationsLoading={false}
    notificationsError=""
    onToggleNotifications={() => setShowNotifications(value => !value)}
    onCloseNotifications={() => setShowNotifications(false)}
    onLoadNotifications={() => undefined}
    onMarkNotificationRead={() => undefined}
    onSignOut={async () => { await supabase.auth.signOut(); window.location.assign("/login"); }}
  >
  <main className="page-content">
    <div className="page-heading">
      <div><div className="eyebrow">GESTÃO ESCOLAR</div><h1>Presenças e faltas</h1><p>Registos por aula, justificações e histórico de decisões.</p></div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        {role !== "Aluno" && <a className="button button-primary" href="/presencas/chamada">▦ Iniciar chamada QR</a>}
        <button className="button button-secondary" onClick={() => void load()} disabled={loading}>↻ Atualizar</button>
      </div>
    </div>
    {notice && <div className="notice"><span>✓</span>{notice}<button onClick={()=>setNotice("")}>×</button></div>}
    {error && <div className="notice" style={{background:"#fff3f3",borderColor:"#f1caca",color:"#a53c45"}}>{error}<button onClick={()=>setError("")}>×</button></div>}
    {role !== "Aluno" && <section className="surface" style={{ marginBottom: 16 }}>
      <div className="surface-heading"><div><h2>Registar presença por aula</h2><p>Seleciona uma das tuas aulas e regista o estado de cada aluno.</p></div></div>
      {teachingSchedules.length === 0 ? <div className="empty-state"><strong>Não tens aulas atribuídas</strong><p>Não existem aulas associadas ao teu perfil de professor. Confirma com a Direção Pedagógica as tuas atribuições e horários.</p></div> : <form onSubmit={submitAttendance}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 14, padding: 14, borderRadius: 12, background: "var(--surface-muted, #f5f7fb)" }}>
          <div><strong style={{ textTransform: "capitalize" }}>{attendanceDate === todayLisbon ? "Hoje, " : ""}{attendanceDateLabel}</strong><p style={{ margin: "4px 0 0", color: "var(--muted, #64748b)" }}>Data automática · apenas as tuas aulas neste dia</p></div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="button button-secondary" aria-label="Dia anterior" onClick={() => { setAttendanceDate(value => shiftDate(value, -1)); setScheduleId(""); setAttendanceMarks({}); }}>‹</button>
            <button type="button" className="button button-secondary" onClick={() => { setAttendanceDate(todayLisbon); setScheduleId(""); setAttendanceMarks({}); }}>Hoje</button>
            <button type="button" className="button button-secondary" aria-label="Dia seguinte" onClick={() => { setAttendanceDate(value => shiftDate(value, 1)); setScheduleId(""); setAttendanceMarks({}); }}>›</button>
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          <div className="surface-heading"><div><h3>As minhas aulas</h3><p>Apenas as aulas que lecionas nesta data, por ordem de início.</p></div></div>
          {schedulesForDate.length === 0 ? <div className="empty-state"><strong>Não tens aulas atribuídas neste dia</strong><p>Escolhe outro dia para consultar as tuas aulas.</p></div> : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 10 }}>
            {schedulesForDate.map(item => <button key={item.id} type="button" className={scheduleId === item.id ? "button button-primary" : "button button-secondary"} style={{ display: "grid", textAlign: "left", justifyContent: "stretch", padding: 14, minHeight: 82 }} onClick={() => { setScheduleId(item.id); setAttendanceMarks({}); setAttendanceNotes(""); }}>
              <strong>{item.hora_inicio.slice(0,5)}–{item.hora_fim.slice(0,5)}</strong><span>{item.disciplina_nome}</span><small>{item.turma_nome}</small>
            </button>)}
          </div>}
        </div>
        {selectedSchedule && <div style={{ marginTop: 16 }}>
          <div className="surface-heading"><div><h3>{selectedSchedule.disciplina_nome} · {selectedSchedule.turma_nome}</h3><p>{selectedSchedule.hora_inicio.slice(0,5)}–{selectedSchedule.hora_fim.slice(0,5)} · Lista de alunos. Os registos existentes serão preservados.</p></div></div>
          <div style={{ display: "grid", gap: 8 }}>
            {selectedSchedule.alunos.map(student => <div key={student.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 160px", alignItems: "center", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--border, #e5e7eb)" }}>
              <span>{student.name}</span>
              <select aria-label={"Estado de " + student.name} value={attendanceMarks[student.id] ?? "Presente"} onChange={e => setAttendanceMarks(current => ({ ...current, [student.id]: e.target.value as "Presente" | "Falta" | "Atraso" }))}>
                <option value="Presente">Presente</option><option value="Falta">Falta</option><option value="Atraso">Atraso</option>
              </select>
            </div>)}
          </div>
        </div>}
        <label className="attendance-field" style={{ marginTop: 10 }}>Observações (opcional)
          <textarea rows={2} maxLength={1000} value={attendanceNotes} onChange={e => setAttendanceNotes(e.target.value)} placeholder="Observações sobre este registo…" />
        </label>
        <div className="attendance-modal-actions"><button type="submit" className="button button-primary" disabled={busy || !selectedSchedule?.alunos.length}>{busy ? "A guardar…" : "Guardar presenças da turma"}</button></div>
      </form>}
    </section>}
    <section className="stat-grid">
      <article className="stat-card"><div className="stat-icon green">✓</div><div className="stat-meta">Presenças</div><strong>{totals.present}</strong><small>Registos presentes</small></article>
      <article className="stat-card"><div className="stat-icon amber">!</div><div className="stat-meta">Faltas</div><strong>{totals.absent}</strong><small>Inclui faltas justificadas</small></article>
      <article className="stat-card"><div className="stat-icon blue">◷</div><div className="stat-meta">Atrasos</div><strong>{totals.late}</strong><small>Registos de atraso</small></article>
      <article className="stat-card"><div className="stat-icon violet">▤</div><div className="stat-meta">Justificações pendentes</div><strong>{totals.pending}</strong><small>{totals.justified} faltas justificadas</small></article>
    </section>
    <section className="surface" style={{marginBottom:16}}>
      <div className="surface-heading"><div><h2>Filtrar registos</h2><p>Filtra por mês, aluno e disciplina.</p></div></div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:14}}>
        <label className="attendance-filter">Mês <input type="month" value={month} onChange={e=>setMonth(e.target.value)} /></label>
        {role !== "Aluno" && <label className="attendance-filter">Aluno <select value={studentFilter} onChange={e=>setStudentFilter(e.target.value)}><option>Todos</option>{students.map(name=><option key={name}>{name}</option>)}</select></label>}
        <label className="attendance-filter">Disciplina <select value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}><option>Todas</option>{subjects.map(name=><option key={name}>{name}</option>)}</select></label>
      </div>
    </section>
    <section className="surface table-surface">
      <div className="table-wrap"><table className="data-table">
        <thead><tr><th>Data</th>{role!=="Aluno"&&<th>Aluno</th>}<th>Turma</th><th>Disciplina</th><th>Aula</th><th>Estado</th><th>Justificação</th><th>Comprovativo</th><th>Ações</th></tr></thead>
        <tbody>{filtered.map(item=><tr key={item.id}>
          <td>{dateLabel(item.data)}</td>{role!=="Aluno"&&<td>{item.aluno_nome}</td>}<td>{item.turma_nome||"—"}</td><td>{item.disciplina_nome}</td>
          <td>{item.hora_inicio.slice(0,5)}–{item.hora_fim.slice(0,5)}</td>
          <td><span className={`pill ${item.estado==="Presente"?"pill-green":item.estado==="Atraso"?"pill-amber":item.estado==="Falta justificada"?"pill-blue":"pill-red"}`}>{stateLabel(item.estado)}</span></td>
          <td>{item.justificacao ? <span className={`pill ${item.justificacao.estado==="Pendente"?"pill-amber":item.justificacao.estado==="Aceite"?"pill-green":"pill-red"}`}>{item.justificacao.estado}</span> : "—"}</td>
          <td>{item.justificacao?.anexo_url ? <a className="text-link" href={item.justificacao.anexo_url} target="_blank" rel="noreferrer">Abrir ficheiro ↗</a> : "—"}</td>
          <td><div className="row-actions">
            {role==="Aluno" && item.estado==="Falta" && !item.justificacao && <button className="button button-secondary" onClick={()=>{setSelected(item);setSelectedAction("justify");setReason("");setFile(null);}}>Justificar</button>}
            {role!=="Aluno" && <button className="button button-secondary" onClick={()=>{setSelected(item);setSelectedAction("edit");setAttendanceState(item.estado === "Falta justificada" ? "Falta" : item.estado as "Presente" | "Falta" | "Atraso");setAttendanceNotes("");}}>Alterar</button>}
            {["Administrador", "Administrador Adjunto", "Funcionário"].includes(role) && (item.estado==="Falta" || item.estado==="Atraso") && !item.justificacao && <button className="button button-secondary" onClick={()=>{setSelected(item);setSelectedAction("justify");setReason("");setFile(null);}}>Justificar</button>}
            {role==="Professor" && item.coordenador_id===userId && item.justificacao?.estado==="Pendente" && <button className="button button-secondary" onClick={()=>{setSelected(item);setSelectedAction("review");setDecisionReason("");}}>Analisar</button>}
          </div></td>
        </tr>)}</tbody>
      </table>
      {!loading && filtered.length===0 && <div className="empty-state"><span>⌕</span><strong>{role === "Aluno" ? "Ainda não tens faltas ou presenças registadas" : "Sem registos para apresentar"}</strong><p>{role === "Aluno" ? "Quando o professor registar uma falta, aparecerá aqui a opção para submeter a justificação." : "Não existem presenças que correspondam aos filtros selecionados."}</p></div>}
      {loading && <div className="empty-state">A carregar presenças e faltas…</div>}
      </div>
    </section>

    {selected && selectedAction === "edit" && <div className="attendance-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <section className="attendance-modal" role="dialog" aria-modal="true" aria-labelledby="attendance-edit-title">
        <div className="surface-heading"><div><h2 id="attendance-edit-title">Alterar registo de presença</h2><p>{selected.aluno_nome} · {selected.disciplina_nome} · {dateLabel(selected.data)}</p></div><button className="icon-button" onClick={()=>setSelected(null)}>×</button></div>
        <form onSubmit={submitAttendanceUpdate}>
          <label className="attendance-field">Estado
            <select value={attendanceState} onChange={e=>setAttendanceState(e.target.value as "Presente" | "Falta" | "Atraso")}>
              <option value="Presente">Presente</option><option value="Falta">Falta</option><option value="Atraso">Atraso</option>
            </select>
          </label>
          <label className="attendance-field">Observações
            <textarea rows={3} maxLength={1000} value={attendanceNotes} onChange={e=>setAttendanceNotes(e.target.value)} />
          </label>
          <div className="attendance-modal-actions"><button type="button" className="button button-secondary" onClick={()=>setSelected(null)}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? "A guardar…" : "Guardar alterações"}</button></div>
        </form>
      </section>
    </div>}
    
    {selected && selectedAction === "justify" && <div className="attendance-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <section className="attendance-modal" role="dialog" aria-modal="true" aria-labelledby="attendance-dialog-title">
        <div className="surface-heading"><div><h2 id="attendance-dialog-title">Justificar falta</h2><p>{selected.disciplina_nome} · {dateLabel(selected.data)} · {selected.turma_nome}</p></div><button className="icon-button" onClick={()=>setSelected(null)}>×</button></div>
        <form onSubmit={submitJustification}>
          <label className="attendance-field">Motivo da falta<textarea required minLength={10} maxLength={3000} rows={5} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explica o motivo da ausência…"/></label>
          <label className="attendance-field">Comprovativo (opcional)<input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e:ChangeEvent<HTMLInputElement>)=>setFile(e.target.files?.[0]??null)}/><small>PDF, JPG ou PNG · máximo 10 MB</small></label>
          <div className="attendance-modal-actions"><button type="button" className="button button-secondary" onClick={()=>setSelected(null)}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy}>{busy?"A submeter…":"Submeter justificação"}</button></div>
        </form>
      </section>
    </div>}

    {selected && selectedAction === "review" && <div className="attendance-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <section className="attendance-modal" role="dialog" aria-modal="true" aria-labelledby="attendance-review-title">
        <div className="surface-heading"><div><h2 id="attendance-review-title">Analisar justificação</h2><p>{selected.aluno_nome} · {selected.disciplina_nome} · {dateLabel(selected.data)}</p></div><button className="icon-button" onClick={()=>setSelected(null)}>×</button></div>
        <div className="attendance-reason"><strong>Motivo apresentado</strong><p>{selected.justificacao?.motivo}</p></div>
        {selected.justificacao?.historico?.length ? <div className="attendance-history"><strong>Histórico</strong>{selected.justificacao.historico.map((entry,i)=><p key={i}>{entry.estado_novo} · {new Date(entry.created_at).toLocaleString("pt-PT")}</p>)}</div>:null}
        <label className="attendance-field">Motivo da rejeição (obrigatório se rejeitar)<textarea rows={3} value={decisionReason} onChange={e=>setDecisionReason(e.target.value)} placeholder="Indica o motivo da decisão…"/></label>
        {error && <div role="alert" className="notice" style={{background:"#fff3f3",borderColor:"#f1caca",color:"#a53c45",marginTop:12}}>{error}<button type="button" onClick={()=>setError("")}>×</button></div>}
        {notice && <div role="status" className="notice" style={{marginTop:12}}>{notice}</div>}
        <div className="attendance-modal-actions"><button className="button button-secondary" onClick={()=>setSelected(null)}>Fechar</button><button className="button button-secondary" disabled={busy||!canDecide} onClick={()=>void decide(selected,"Rejeitada")}>{busy ? "A guardar…" : "Rejeitar"}</button><button className="button button-primary" disabled={busy||!canDecide} onClick={()=>void decide(selected,"Aceite")}>{busy ? "A guardar…" : "Aceitar justificação"}</button></div>
      </section>
    </div>}
  </main>
  </CampusShell>;
}
