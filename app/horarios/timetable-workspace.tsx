"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { deleteSupabaseRecord, saveSupabaseRecord } from "../lib/supabase-data";

type Role = "Aluno" | "Professor" | "Funcionário" | "Administrador Adjunto" | "Administrador";
type Item = Record<string, string>;
type Lesson = Item & {
  id: string; dia_semana: string; hora_inicio: string; hora_fim: string;
  turma: string; disciplina: string; professor: string; sala: string;
};
type Assignment = Item & { professor_id: string; disciplina_turma_id: string; turma_id: string; turma: string; disciplina: string; professor: string };
const days = [
  { id: "1", label: "Segunda-feira" }, { id: "2", label: "Terça-feira" },
  { id: "3", label: "Quarta-feira" }, { id: "4", label: "Quinta-feira" },
  { id: "5", label: "Sexta-feira" },
];
const dayName = (value: string) => days.find(day => day.id === value)?.label ?? "Dia por definir";
const time = (value: string) => value?.slice(0, 5) ?? "";

async function readResource(resource: string): Promise<Item[]> {
  const response = await fetch("/api/campus-data?resource=" + encodeURIComponent(resource), { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Não foi possível carregar " + resource + ".");
  return Array.isArray(result.records) ? result.records as Item[] : [];
}

export default function TimetableWorkspace({ role }: { role: Role }) {
  const isAdmin = role === "Administrador" || role === "Administrador Adjunto";
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [classes, setClasses] = useState<Item[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [rooms, setRooms] = useState<Item[]>([]);
  const [classFilter, setClassFilter] = useState("Todas");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [turmaId, setTurmaId] = useState("");
  const [relationId, setRelationId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [day, setDay] = useState("1");
  const [start, setStart] = useState("08:15");
  const [end, setEnd] = useState("09:05");
  const [observations, setObservations] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const scheduleRows = await readResource("/horarios");
      setLessons(scheduleRows as Lesson[]);
      if (isAdmin) {
        const [classRows, assignmentRows, roomRows] = await Promise.all([
          readResource("/turmas"), readResource("/atribuicoes"), readResource("/salas"),
        ]);
        setClasses(classRows.filter(item => item.estado === "Ativa"));
        setAssignments(assignmentRows as Assignment[]);
        setRooms(roomRows.filter(item => item.estado === "Ativa"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os horários.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { void load(); }, [load]);

  const selectedClass = classes.find(item => item.id === turmaId);
  const availableAssignments = useMemo(
    () => assignments.filter(item => item.turma_id === turmaId),
    [assignments, selectedClass],
  );
  const availableTeachers = useMemo(
    () => availableAssignments.filter(item => item.disciplina_turma_id === relationId),
    [availableAssignments, relationId],
  );
  const filteredLessons = useMemo(
    () => classFilter === "Todas" ? lessons : lessons.filter(item => item.turma_id === classFilter),
    [lessons, classFilter],
  );
  const lessonsByDay = useMemo(() => new Map(days.map(dayItem => [
    dayItem.id,
    filteredLessons.filter(item => item.dia_semana === dayItem.id).sort((a, b) => time(a.hora_inicio).localeCompare(time(b.hora_inicio))),
  ])), [filteredLessons]);

  function resetForm() {
    setEditingId(""); setTurmaId(""); setRelationId(""); setTeacherId(""); setRoomId("");
    setDay("1"); setStart("08:15"); setEnd("09:05"); setObservations("");
  }

  function openCreate() {
    resetForm();
    setShowForm(true);
  }

  function openEdit(item: Lesson) {
    setEditingId(item.id);
    setTurmaId(item.turma_id);
    setRelationId(item.disciplina_turma_id);
    setTeacherId(item.professor_id);
    setRoomId(item.sala_id);
    setDay(item.dia_semana);
    setStart(time(item.hora_inicio));
    setEnd(time(item.hora_fim));
    setObservations(item.observações ?? "");
    setShowForm(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    const result = await saveSupabaseRecord("/horarios", {
      turma_id: turmaId, disciplina_turma_id: relationId, professor_id: teacherId,
      sala_id: roomId, dia_semana: day, hora_inicio: start, hora_fim: end,
      observacoes: observations,
    }, editingId || undefined);
    setBusy(false);
    if (!result.ok) { setError(result.error || "Não foi possível guardar o horário."); return; }
    setShowForm(false); resetForm();
    setNotice(editingId ? "Horário atualizado." : "Horário criado.");
    await load();
  }

  async function remove(item: Lesson) {
    if (!window.confirm("Eliminar a aula de " + item.disciplina + " da turma " + item.turma + "?")) return;
    setBusy(true); setError(""); setNotice("");
    const result = await deleteSupabaseRecord("/horarios", item.id);
    setBusy(false);
    if (!result.ok) { setError(result.error || "Não foi possível eliminar o horário."); return; }
    setNotice("Horário eliminado.");
    await load();
  }

  return <main className="page-content">
    <div className="page-heading">
      <div><div className="eyebrow">ORGANIZAÇÃO PEDAGÓGICA</div><h1>Horário semanal</h1><p>Gere e consulta as aulas por turma, professor, disciplina e sala.</p></div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button className="button button-secondary" type="button" onClick={() => void load()} disabled={loading}>↻ Atualizar</button>
        {isAdmin && <button className="button button-primary" type="button" onClick={openCreate}>+ Nova aula</button>}
      </div>
    </div>
    {notice && <div className="notice" role="status">{notice}</div>}
    {error && <div className="notice notice-error" role="alert">{error}</div>}
    <section className="stat-grid stat-grid-three">
      <article className="stat-card"><div className="stat-icon violet">▦</div><div className="stat-meta">Aulas apresentadas</div><strong>{filteredLessons.length}</strong><small>Na seleção atual</small></article>
      <article className="stat-card"><div className="stat-icon blue">▤</div><div className="stat-meta">Turmas com aulas</div><strong>{new Set(filteredLessons.map(item => item.turma_id)).size}</strong><small>Turmas com horário definido</small></article>
      <article className="stat-card"><div className="stat-icon green">◷</div><div className="stat-meta">Bloco letivo</div><strong>50 min</strong><small>Segunda a sexta · 08:15–17:45</small></article>
    </section>
    <section className="surface" style={{ marginBottom: 16 }}>
      <div className="surface-heading"><div><h2>Vista semanal</h2><p>Seleciona uma turma para consultar o respetivo horário.</p></div>
        <label className="attendance-filter">Turma <select value={classFilter} onChange={event => setClassFilter(event.target.value)}><option value="Todas">Todas as turmas</option>{[...new Map(lessons.map(item => [item.turma_id, item.turma])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      </div>
      {loading ? <div className="empty-state">A carregar horários…</div> : filteredLessons.length === 0 ? <div className="empty-state"><strong>Ainda não existem aulas neste horário</strong><p>{isAdmin ? "Cria primeiro uma atribuição professor–disciplina–turma e depois adiciona as aulas." : "O horário ficará disponível quando a Direção configurar as aulas."}</p>{isAdmin && <Link className="text-link" href="/atribuicoes">Abrir atribuições docentes ↗</Link>}</div> : (
        <div style={{ overflowX: "auto" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5,minmax(170px,1fr))", gap: 12, minWidth: 900, paddingTop: 12 }}>
            {days.map(dayItem => <section key={dayItem.id} style={{ background: "#f8f9fc", border: "1px solid #e6e9f0", borderRadius: 12, padding: 12, minHeight: 220 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 14 }}>{dayItem.label}</h3>
              {(lessonsByDay.get(dayItem.id) ?? []).length === 0 ? <p className="muted" style={{ fontSize: 13 }}>Sem aulas</p> : (lessonsByDay.get(dayItem.id) ?? []).map(item => <article key={item.id} style={{ background: "white", border: "1px solid #dfe4ee", borderLeft: "4px solid #5947c7", borderRadius: 9, padding: 10, marginBottom: 9 }}>
                <strong style={{ display: "block", fontSize: 13 }}>{time(item.hora_inicio)}–{time(item.hora_fim)}</strong>
                <span style={{ display: "block", fontWeight: 650, marginTop: 5, fontSize: 13 }}>{item.disciplina}</span>
                <small style={{ display: "block", color: "#667085", marginTop: 4 }}>{item.turma} · {item.sala}</small>
                <small style={{ display: "block", color: "#667085" }}>{item.professor}</small>
                {isAdmin && <div style={{ display: "flex", gap: 8, marginTop: 9 }}>
                  <button type="button" className="button button-secondary" onClick={() => openEdit(item)}>Editar</button>
                  <button type="button" className="button button-secondary" onClick={() => void remove(item)} disabled={busy}>Eliminar</button>
                </div>}
              </article>)}
            </section>)}
          </div>
        </div>
      )}
    </section>
    <p className="muted" style={{ fontSize: 13 }}>As alterações são validadas no servidor: professor atribuído, turma/disciplina/sala ativas, blocos de 50 minutos e conflitos de professor, turma ou sala.</p>

    {showForm && <div className="attendance-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setShowForm(false); }}>
      <section className="attendance-modal" role="dialog" aria-modal="true" aria-labelledby="timetable-form-title">
        <div className="surface-heading"><div><h2 id="timetable-form-title">{editingId ? "Editar aula" : "Adicionar aula"}</h2><p>Os campos são verificados novamente pelo servidor.</p></div><button type="button" className="icon-button" onClick={() => setShowForm(false)}>×</button></div>
        <form onSubmit={submit}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <label className="attendance-field">Turma
              <select required value={turmaId} onChange={event => { setTurmaId(event.target.value); setRelationId(""); setTeacherId(""); }}><option value="">Selecionar turma</option>{classes.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}</select>
            </label>
            <label className="attendance-field">Disciplina da turma
              <select required value={relationId} onChange={event => { setRelationId(event.target.value); setTeacherId(""); }} disabled={!turmaId}><option value="">Selecionar disciplina</option>{availableAssignments.map(item => <option key={item.disciplina_turma_id} value={item.disciplina_turma_id}>{item.disciplina}</option>)}</select>
            </label>
            <label className="attendance-field">Professor atribuído
              <select required value={teacherId} onChange={event => setTeacherId(event.target.value)} disabled={!relationId}><option value="">Selecionar professor</option>{availableTeachers.map(item => <option key={item.professor_id} value={item.professor_id}>{item.professor}</option>)}</select>
            </label>
            <label className="attendance-field">Sala
              <select required value={roomId} onChange={event => setRoomId(event.target.value)}><option value="">Selecionar sala</option>{rooms.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}</select>
            </label>
            <label className="attendance-field">Dia da semana
              <select required value={day} onChange={event => setDay(event.target.value)}>{days.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
            </label>
            <label className="attendance-field">Hora de início
              <input type="time" required value={start} onChange={event => { setStart(event.target.value); const [h,m] = event.target.value.split(":").map(Number); const total = h * 60 + m + 50; setEnd(String(Math.floor(total / 60)).padStart(2,"0") + ":" + String(total % 60).padStart(2,"0")); }} />
            </label>
            <label className="attendance-field">Hora de fim
              <input type="time" required value={end} onChange={event => setEnd(event.target.value)} />
            </label>
          </div>
          <label className="attendance-field" style={{ marginTop: 12 }}>Observações (opcional)
            <textarea rows={2} maxLength={1000} value={observations} onChange={event => setObservations(event.target.value)} />
          </label>
          {availableAssignments.length === 0 && turmaId && <p className="notice notice-error">Esta turma ainda não tem professores atribuídos às disciplinas. <Link className="text-link" href="/atribuicoes">Criar atribuição docente ↗</Link></p>}
          <div className="attendance-modal-actions"><button type="button" className="button button-secondary" onClick={() => setShowForm(false)} disabled={busy}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy || !availableTeachers.length || !rooms.length}>{busy ? "A guardar…" : editingId ? "Guardar alterações" : "Criar aula"}</button></div>
        </form>
      </section>
    </div>}
  </main>;
}
