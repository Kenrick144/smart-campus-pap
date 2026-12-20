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
  const [activeTab, setActiveTab] = useState<"registar" | "historico" | "justificacoes" | "relatorios">("registar");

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
    {role !== "Aluno" && <section style={{ marginBottom: 20 }}>
      <div role="tablist" aria-label="Secções de presenças" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18, padding: 8, borderRadius: 16, background: "#fff", border: "1px solid #e8ebf2" }}>
        {([{id:"registar",label:"✎  Registar presença"},{id:"historico",label:"◷  Histórico de presenças"},{id:"justificacoes",label:"▣  Justificações"},{id:"relatorios",label:"▤  Relatórios"}] as const).map(tab => <button key={tab.id} type="button" role="tab" aria-selected={activeTab===tab.id} onClick={() => setActiveTab(tab.id)} style={{ flex: "1 1 160px", padding: "12px 16px", border: 0, borderBottom: activeTab===tab.id ? "3px solid #1268e8" : "3px solid transparent", background: "transparent", color: activeTab===tab.id ? "#075edb" : "#475569", fontWeight: activeTab===tab.id ? 700 : 500, cursor: "pointer" }}>{tab.label}</button>)}
      </div>
      {activeTab === "registar" && <><div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", padding: "16px 22px", marginBottom: 18, background: "#fff", border: "1px solid #e8ebf2", borderRadius: 16 }}>
        <span style={{ fontSize: 28, color: "#1268e8" }}>▦</span>
        <div><strong style={{ textTransform: "capitalize", fontSize: 18 }}>{attendanceDate === todayLisbon ? "Hoje, " : ""}{attendanceDateLabel}</strong><div style={{ color: "#64748b", fontSize: 14 }}>{new Date(attendanceDate + "T12:00:00").toLocaleDateString("pt-PT")}</div></div>
        <span style={{ marginLeft: 12, padding: "8px 14px", borderRadius: 24, background: "#e7f8ee", color: "#14783c", fontWeight: 600, fontSize: 14 }}>↻ &nbsp;Data automática (dia em curso)</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button type="button" className="button button-secondary" aria-label="Dia anterior" onClick={() => { const next = shiftDate(attendanceDate, -1); setAttendanceDate(next); setScheduleId(""); setAttendanceMarks({}); }}>‹</button>
          <button type="button" className="button button-secondary" onClick={() => { setAttendanceDate(todayLisbon); setScheduleId(""); setAttendanceMarks({}); }}>Hoje</button>
          <button type="button" className="button button-secondary" aria-label="Dia seguinte" onClick={() => { const next = shiftDate(attendanceDate, 1); setAttendanceDate(next); setScheduleId(""); setAttendanceMarks({}); }}>›</button>
        </div>
      </div>
      {teachingSchedules.length === 0 ? <div className="surface empty-state"><strong>Não tens aulas atribuídas</strong><p>Não existem aulas associadas ao teu perfil de professor. Confirma as tuas atribuições e horários com a Direção Pedagógica.</p></div> : <form onSubmit={submitAttendance} style={{ display: "grid", gridTemplateColumns: "minmax(280px, 0.9fr) minmax(420px, 1.8fr)", gap: 14, alignItems: "stretch" }}>
        <section className="surface" style={{ padding: 20 }}>
          <h2 style={{ margin: "0 0 4px", fontSize: 22 }}>As minhas aulas {attendanceDate === todayLisbon ? "de hoje" : "deste dia"}</h2>
          <p style={{ margin: "0 0 16px", color: "#64748b" }}>Apenas as aulas que leciona.</p>
          {schedulesForDate.length === 0 ? <div className="empty-state"><strong>Não tens aulas atribuídas neste dia</strong><p>Escolhe outro dia para consultar as tuas aulas.</p></div> : <div style={{ display: "grid", gap: 9 }}>
            {schedulesForDate.map(item => <button key={item.id} type="button" aria-pressed={scheduleId === item.id} className="button button-secondary" style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "flex-start", textAlign: "left", padding: "12px 14px", minHeight: 72, border: scheduleId === item.id ? "2px solid #1268e8" : "1px solid #e4e7ec", background: scheduleId === item.id ? "#edf4ff" : "#fff", color: "#111827", borderRadius: 13 }} onClick={() => { setScheduleId(item.id); setAttendanceMarks({}); setAttendanceNotes(""); }}>
              <span style={{ fontSize: 22, color: "#53627b" }}>▱</span><span style={{ display: "grid", gap: 3, flex: 1 }}><strong style={{ fontSize: 17 }}>{item.hora_inicio.slice(0,5)} – {item.hora_fim.slice(0,5)}</strong><span style={{ color: "#53627b", fontSize: 15 }}>{item.turma_nome} · {item.disciplina_nome}</span></span>{scheduleId === item.id && <span style={{ color: "#1268e8", fontSize: 20 }}>●</span>}
            </button>)}
          </div>}
        </section>
        <section className="surface" style={{ padding: 20, minWidth: 0 }}>
          {selectedSchedule ? <>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", paddingBottom: 16, borderBottom: "1px solid #edf0f5" }}>
              <span style={{ width: 54, height: 54, display: "grid", placeItems: "center", borderRadius: 50, background: "#edf4ff", color: "#1268e8", fontSize: 25 }}>▱</span>
              <div style={{ flex: 1 }}><h2 style={{ margin: 0, fontSize: 23 }}>{selectedSchedule.turma_nome} · {selectedSchedule.disciplina_nome}</h2><p style={{ margin: "4px 0 0", color: "#64748b" }}>{attendanceDate === todayLisbon ? "Hoje" : attendanceDateLabel} · {selectedSchedule.hora_inicio.slice(0,5)} – {selectedSchedule.hora_fim.slice(0,5)} · {userName}</p></div>
              <span style={{ padding: "8px 12px", borderRadius: 10, background: "#e7f8ee", color: "#14783c", fontWeight: 650 }}>♙ &nbsp;{selectedSchedule.alunos.length} alunos</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "34px minmax(120px,1fr) minmax(250px,1.3fr)", gap: 8, padding: "12px 8px", marginTop: 16, background: "#f6f7fa", borderRadius: 8, fontWeight: 700 }}><span>N.º</span><span>Aluno</span><span>Presença</span></div>
            {selectedSchedule.alunos.map((student, index) => {
              const mark = attendanceMarks[student.id] ?? "Presente";
              const choices: Array<{ value: "Presente" | "Falta" | "Atraso"; label: string; color: string; bg: string; border: string; icon: string }> = [
                { value: "Presente", label: "Presente", color: "#14783c", bg: "#effaf3", border: "#a9ddbd", icon: "✓" },
                { value: "Falta", label: "Falta", color: "#c62835", bg: "#fff1f2", border: "#f1c4c8", icon: "×" },
                { value: "Atraso", label: "Atraso", color: "#bd7600", bg: "#fff8e8", border: "#f0d99c", icon: "◷" },
              ];
              return <div key={student.id} style={{ display: "grid", gridTemplateColumns: "34px minmax(120px,1fr) minmax(250px,1.3fr)", alignItems: "center", gap: 8, padding: "12px 8px", borderBottom: "1px solid #edf0f5" }}>
                <span>{index + 1}</span><span style={{ display: "flex", alignItems: "center", gap: 10 }}><span style={{ width: 36, height: 36, display: "grid", placeItems: "center", borderRadius: 50, background: "#eeeaff", color: "#6546c7", fontWeight: 700 }}>{student.name.split(/\s+/).map(part => part[0]).slice(0,2).join("").toUpperCase()}</span>{student.name}</span>
                <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>{choices.map(choice => <button key={choice.value} type="button" aria-pressed={mark === choice.value} onClick={() => setAttendanceMarks(current => ({ ...current, [student.id]: choice.value }))} style={{ flex: "1 1 86px", padding: "9px 8px", borderRadius: 10, border: `1px solid ${mark === choice.value ? choice.border : "#e5e7eb"}`, background: mark === choice.value ? choice.bg : "#fff", color: choice.color, fontWeight: 650, cursor: "pointer" }}>{choice.icon} &nbsp;{choice.label}</button>)}</div>
              </div>;
            })}
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 22 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 9, marginRight: "auto", cursor: "pointer" }}><input type="checkbox" checked={attendanceStudentId === "all"} onChange={event => { if (event.target.checked) { setAttendanceMarks(Object.fromEntries(selectedSchedule.alunos.map(student => [student.id, attendanceState]))); setAttendanceStudentId("all"); } else { setAttendanceStudentId(""); setAttendanceMarks({}); } }} />Aplicar a todos os alunos</label>
              <button type="button" className="button button-secondary" onClick={() => { setAttendanceMarks({}); setAttendanceStudentId(""); setAttendanceState("Presente"); }}>↻ &nbsp;Limpar</button>
              <button type="submit" className="button button-primary" disabled={busy || !selectedSchedule.alunos.length}>▣ &nbsp;{busy ? "A guardar…" : "Guardar chamada"}</button>
            </div>
            <label className="attendance-field" style={{ marginTop: 14 }}>Observações (opcional)<textarea rows={2} maxLength={1000} value={attendanceNotes} onChange={e => setAttendanceNotes(e.target.value)} placeholder="Observações sobre esta chamada…" /></label>
          </> : <div className="empty-state" style={{ minHeight: 260, display: "grid", placeContent: "center" }}><strong>Seleciona uma das tuas aulas</strong><p>A lista de alunos aparecerá aqui.</p></div>}
        </section>
      </form>}
    </section></>}
    </section>}
    {activeTab === "relatorios" && <section>
      <div className="stat-grid">
        <article className="stat-card"><div className="stat-icon green">✓</div><div className="stat-meta">Presenças</div><strong>{totals.present}</strong><small>Registos presentes</small></article>
        <article className="stat-card"><div className="stat-icon amber">!</div><div className="stat-meta">Faltas</div><strong>{totals.absent}</strong><small>Inclui faltas justificadas</small></article>
        <article className="stat-card"><div className="stat-icon blue">◷</div><div className="stat-meta">Atrasos</div><strong>{totals.late}</strong><small>Registos de atraso</small></article>
        <article className="stat-card"><div className="stat-icon violet">▤</div><div className="stat-meta">Justificações pendentes</div><strong>{totals.pending}</strong><small>{totals.justified} faltas justificadas</small></article>
      </div>
      <section className="surface" style={{marginTop:16}}>
        <div className="surface-heading"><div><h2>Relatório de presenças</h2><p>Resumo dos registos carregados, respeitando os filtros selecionados.</p></div><button type="button" className="button button-primary" onClick={() => {
          const rows = [["Data","Aluno","Turma","Disciplina","Início","Fim","Estado","Justificação"], ...filtered.map(item => [item.data,item.aluno_nome,item.turma_nome,item.disciplina_nome,item.hora_inicio,item.hora_fim,item.estado,item.justificacao?.estado ?? ""] )];
          const csv = "\\uFEFF" + rows.map(row => row.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(";")).join("\\r\\n");
          const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8;"}));
          const link = document.createElement("a"); link.href = url; link.download = "relatorio-presencas.csv"; link.click(); URL.revokeObjectURL(url);
        }}>↓ Exportar CSV</button></div>
        <div style={{display:"flex",gap:12,flexWrap:"wrap",padding:"12px 0",color:"#53627b"}}>
          <span><strong>{filtered.length}</strong> registos</span><span><strong>{totals.present}</strong> presenças</span><span><strong>{totals.absent}</strong> faltas</span><span><strong>{totals.late}</strong> atrasos</span>
        </div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Disciplina</th><th>Registos</th><th>Presenças</th><th>Faltas</th><th>Atrasos</th></tr></thead><tbody>{subjects.map(subject => { const items = filtered.filter(item => item.disciplina_nome === subject); return <tr key={subject}><td>{subject}</td><td>{items.length}</td><td>{items.filter(item=>item.estado==="Presente").length}</td><td>{items.filter(item=>item.estado==="Falta"||item.estado==="Falta justificada").length}</td><td>{items.filter(item=>item.estado==="Atraso").length}</td></tr>; })}</tbody></table>{!loading && filtered.length===0 && <div className="empty-state"><strong>Sem dados para o relatório</strong><p>Quando existirem registos de presença, o resumo será apresentado aqui.</p></div>}</div>
      </section>
    </section>}
    {activeTab === "historico" && <><section className="surface" style={{marginBottom:16}}> 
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
    </section></>}
    {activeTab === "justificacoes" && <section className="surface table-surface"><div className="surface-heading"><div><h2>Justificações</h2><p>Consulta e analisa os pedidos de justificação associados às presenças.</p></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Data</th><th>Aluno</th><th>Turma</th><th>Disciplina</th><th>Estado da justificação</th><th>Motivo</th><th>Ações</th></tr></thead><tbody>{filtered.filter(item => item.justificacao).map(item => <tr key={item.id}><td>{dateLabel(item.data)}</td><td>{item.aluno_nome}</td><td>{item.turma_nome}</td><td>{item.disciplina_nome}</td><td><span className={`pill ${item.justificacao?.estado === "Pendente" ? "pill-amber" : item.justificacao?.estado === "Aceite" ? "pill-green" : "pill-red"}`}>{item.justificacao?.estado}</span></td><td>{item.justificacao?.motivo}</td><td>{role === "Professor" && item.coordenador_id === userId && item.justificacao?.estado === "Pendente" ? <button className="button button-secondary" onClick={() => {setSelected(item);setSelectedAction("review");setDecisionReason("");}}>Analisar</button> : "—"}</td></tr>)}</tbody></table>{!loading && filtered.every(item => !item.justificacao) && <div className="empty-state"><strong>Não existem justificações</strong><p>Os pedidos de justificação aparecerão aqui.</p></div>}</div></section>}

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
