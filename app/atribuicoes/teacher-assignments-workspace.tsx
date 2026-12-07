"use client";

import { useEffect, useMemo, useState } from "react";
import { deleteSupabaseRecord, readLookupRecords, readSupabaseRecordsWithStatus, saveSupabaseRecord } from "../lib/supabase-data";

type Item = Record<string, string>;
type LoadState = { years: Item[]; classes: Item[]; relations: Item[]; assignments: Item[]; qualifications: Item[]; teachers: Item[] };

export default function TeacherAssignmentsWorkspace() {
  const [data, setData] = useState<LoadState>({ years: [], classes: [], relations: [], assignments: [], qualifications: [], teachers: [] });
  const [yearId, setYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [bulkSubjectId, setBulkSubjectId] = useState("");
  const [bulkTeacherId, setBulkTeacherId] = useState("");
  const [bulkClasses, setBulkClasses] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const [years, classes, relations, assignments, qualifications, teachers] = await Promise.all([
      readSupabaseRecordsWithStatus("/anos-letivos"),
      readSupabaseRecordsWithStatus("/turmas"),
      readLookupRecords("disciplinas_turmas"),
      readSupabaseRecordsWithStatus("/atribuicoes"),
      readSupabaseRecordsWithStatus("/habilitacoes-docentes"),
      readLookupRecords("professores"),
    ]);
    setData({
      years: years.records,
      classes: classes.records,
      relations,
      assignments: assignments.records,
      qualifications: qualifications.records,
      teachers,
    });
    setYearId((current) => current || years.records.find((item) => item.ativo === "true")?.id || years.records[0]?.id || "");
    setLoading(false);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const yearClasses = useMemo(() => data.classes.filter((item) => item.ano_letivo_id === yearId), [data.classes, yearId]);
  const classRelations = useMemo(() => data.relations.filter((item) => item.turma_id === classId), [data.relations, classId]);
  const activeRelationIds = new Set(data.relations.filter((item) => item.ano_letivo_id === yearId).map((item) => item.id));
  const assignedCount = data.assignments.filter((item) => activeRelationIds.has(item.disciplina_turma_id)).length;
  const totalCount = activeRelationIds.size;
  const pendingCount = Math.max(0, totalCount - assignedCount);
  const completion = totalCount ? Math.round((assignedCount / totalCount) * 100) : 0;

  function qualifiedTeachers(disciplineId: string) {
    const allowed = new Set(data.qualifications.filter((item) => item.disciplina_id === disciplineId && item.estado === "Ativo").map((item) => item.professor_id));
    return data.teachers.filter((teacher) => allowed.has(teacher.id) && !teacher.label.includes("(inativo)"));
  }

  async function saveOne(relation: Item, teacherId: string) {
    setNotice("");
    if (!teacherId) { setNotice("Seleciona um docente."); return; }
    const existing = data.assignments.find((item) => item.disciplina_turma_id === relation.id);
    setBusy(true);
    const result = await saveSupabaseRecord("/atribuicoes", { professor_id: teacherId, disciplina_turma_id: relation.id }, existing?.id);
    setBusy(false);
    if (!result.ok) { setNotice(result.error || "Não foi possível guardar a atribuição."); return; }
    setNotice("Atribuição guardada.");
    await load();
  }

  async function removeAssignment(assignmentId: string) {
    if (!window.confirm("Queres remover esta atribuição? A disciplina ficará pendente.")) return;
    setBusy(true);
    const result = await deleteSupabaseRecord("/atribuicoes", assignmentId);
    setBusy(false);
    if (!result.ok) { setNotice(result.error || "Não foi possível remover a atribuição."); return; }
    setNotice("Atribuição removida. A disciplina ficou pendente.");
    await load();
  }

  async function saveBulk() {
    if (!bulkSubjectId || !bulkTeacherId || !bulkClasses.length) {
      setNotice("Seleciona a disciplina, o docente e pelo menos uma turma.");
      return;
    }
    const allowed = qualifiedTeachers(bulkSubjectId).some((item) => item.id === bulkTeacherId);
    if (!allowed) { setNotice("O docente selecionado não tem habilitação ativa para esta disciplina."); return; }
    const targets = data.relations.filter((item) => item.disciplina_id === bulkSubjectId && bulkClasses.includes(item.turma_id) && item.ano_letivo_id === yearId);
    if (!targets.length) { setNotice("Não foram encontradas disciplinas correspondentes nas turmas selecionadas."); return; }
    setBusy(true);
    for (const relation of targets) {
      const existing = data.assignments.find((item) => item.disciplina_turma_id === relation.id);
      const result = await saveSupabaseRecord("/atribuicoes", { professor_id: bulkTeacherId, disciplina_turma_id: relation.id }, existing?.id);
      if (!result.ok) {
        setNotice("Atribuição em massa parcialmente executada. Algumas turmas podem já ter sido atualizadas. Erro: " + (result.error || "não foi possível guardar uma das turmas."));
        setBusy(false);
        await load();
        return;
      }
    }
    setBusy(false);
    setNotice("Atribuição em massa concluída para " + targets.length + " turma(s).");
    setBulkClasses([]);
    await load();
  }

  const teacherName = (id: string) => data.teachers.find((item) => item.id === id)?.label.replace(" (inativo)", "") || "Docente";
  const className = (id: string) => data.classes.find((item) => item.id === id)?.nome || "Turma";

  return <div className="teacher-assignment-workspace">
    <div className="page-heading"><div><div className="eyebrow">GESTÃO PEDAGÓGICA</div><h1>Atribuições docentes</h1><p>Começa pela turma, consulta as disciplinas e seleciona apenas docentes habilitados.</p></div><button className="button button-secondary" onClick={() => void load()} disabled={loading || busy}>↻ Atualizar</button></div>
    {notice && <div className="notice" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Fechar">×</button></div>}
    <section className="stat-grid">
      <article className="stat-card"><div className="stat-meta">Disciplinas atribuídas</div><strong>{assignedCount}</strong><small>No ano letivo selecionado</small></article>
      <article className="stat-card"><div className="stat-meta">Disciplinas pendentes</div><strong>{pendingCount}</strong><small>Sem docente responsável</small></article>
      <article className="stat-card"><div className="stat-meta">Conclusão</div><strong>{completion}%</strong><small>{totalCount} disciplinas em turmas</small></article>
    </section>
    <section className="surface" style={{ padding: 22, marginBottom: 20 }}>
      <div className="surface-heading"><div><h2>Consultar por turma</h2><p>Seleciona o ano letivo e a turma que pretendes gerir.</p></div></div>
      <div className="form-grid">
        <label>Ano letivo<select className="field-control" value={yearId} onChange={(event) => { setYearId(event.target.value); setClassId(""); }}><option value="">Selecionar ano letivo</option>{data.years.map((item) => <option key={item.id} value={item.id}>{item.nome}{item.ativo === "true" ? " · Ativo" : ""}</option>)}</select></label>
        <label>Turma<select className="field-control" value={classId} onChange={(event) => setClassId(event.target.value)}><option value="">Selecionar turma</option>{yearClasses.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select></label>
      </div>
      {classId && <div style={{ marginTop: 22 }}>
        <div className="surface-heading"><div><h2>{className(classId)}</h2><p>Uma atribuição por disciplina.</p></div></div>
        {classRelations.length ? <div style={{ display: "grid", gap: 12 }}>
          {classRelations.map((relation) => {
            const assignment = data.assignments.find((item) => item.disciplina_turma_id === relation.id);
            const teachers = qualifiedTeachers(relation.disciplina_id);
            return <div key={relation.id} className="surface" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(160px,1fr) minmax(220px,1.4fr) auto", gap: 14, alignItems: "center" }}>
              <div><strong>{relation.disciplina}</strong><div className="muted" style={{ fontSize: 12 }}>{assignment ? "Docente: " + teacherName(assignment.professor_id) : "Ainda sem docente"}</div></div>
              <select className="field-control" defaultValue={assignment?.professor_id || ""} id={"teacher-" + relation.id}>
                <option value="">Selecionar docente habilitado</option>
                {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.label}</option>)}
              </select>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="button button-primary" disabled={busy || teachers.length === 0} onClick={() => {
                  const select = document.getElementById("teacher-" + relation.id) as HTMLSelectElement | null;
                  if (select) void saveOne(relation, select.value);
                }}>Guardar</button>
                {assignment && <button className="button button-secondary" disabled={busy} onClick={() => void removeAssignment(assignment.id)}>Remover</button>}
              </div>
              {!teachers.length && <small style={{ gridColumn: "1 / -1" }}>Não existem docentes com habilitação ativa para esta disciplina.</small>}
            </div>;
          })}
        </div> : <p className="muted">Esta turma não tem disciplinas ativas associadas.</p>}
      </div>}
      {!classId && <p className="muted" style={{ marginTop: 16 }}>Seleciona uma turma para consultar as disciplinas e respetivos docentes.</p>}
    </section>
    <section className="surface" style={{ padding: 22 }}>
      <div className="surface-heading"><div><h2>Atribuição em massa</h2><p>Atribui o mesmo docente à mesma disciplina em várias turmas do ano selecionado.</p></div></div>
      <div className="form-grid">
        <label>Disciplina<select className="field-control" value={bulkSubjectId} onChange={(event) => { setBulkSubjectId(event.target.value); setBulkTeacherId(""); }}><option value="">Selecionar disciplina</option>{Array.from(new Map(data.relations.filter((item) => item.ano_letivo_id === yearId).map((item) => [item.disciplina_id, item.disciplina])).entries()).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Docente habilitado<select className="field-control" value={bulkTeacherId} onChange={(event) => setBulkTeacherId(event.target.value)}><option value="">Selecionar docente</option>{qualifiedTeachers(bulkSubjectId).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      </div>
      <div style={{ marginTop: 16 }}><strong>Turmas</strong><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginTop: 10 }}>
        {yearClasses.filter((cls) => data.relations.some((relation) => relation.turma_id === cls.id && relation.disciplina_id === bulkSubjectId)).map((cls) => <label key={cls.id} style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={bulkClasses.includes(cls.id)} onChange={(event) => setBulkClasses((current) => event.target.checked ? [...current, cls.id] : current.filter((id) => id !== cls.id))} />{cls.nome}</label>)}
      </div></div>
      <div style={{ marginTop: 20 }}><button className="button button-primary" onClick={() => void saveBulk()} disabled={busy || loading}>{busy ? "A guardar..." : "Atribuir às turmas selecionadas"}</button></div>
    </section>
    {loading && <p className="muted">A carregar dados pedagógicos…</p>}
  </div>;
}
