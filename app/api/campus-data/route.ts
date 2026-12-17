import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Role = "Aluno" | "Professor" | "Funcionário" | "Administrador Adjunto" | "Administrador";
type Row = Record<string, unknown>;
type RecordItem = Record<string, string>;

const allRoles: Role[] = ["Aluno", "Professor", "Funcionário", "Administrador Adjunto", "Administrador"];
const adminRoles: Role[] = ["Administrador", "Administrador Adjunto"];

const readableRoles: Record<string, Role[]> = {
  // Funcionário tem leitura transversal (todos_leitura), sem capacidade de escrita.
  // Todos os perfis podem consultar o calendário letivo; só Admin/Adjunto o gerem.
  "/anos-letivos": ["Administrador", "Administrador Adjunto", "Funcionário", "Professor", "Aluno"],
  "/alunos": ["Administrador", "Administrador Adjunto", "Professor", "Aluno", "Funcionário"],
  "/professor": ["Administrador", "Administrador Adjunto", "Professor", "Funcionário"],
  "/turmas": ["Administrador", "Administrador Adjunto", "Professor", "Aluno", "Funcionário"],
  "/atribuicoes": ["Administrador", "Administrador Adjunto"],
  "/habilitacoes-docentes": ["Administrador", "Administrador Adjunto"],
  "/cursos": ["Administrador", "Administrador Adjunto", "Funcionário"],
  "/disciplinas": ["Administrador", "Administrador Adjunto", "Professor", "Aluno", "Funcionário"],
  "/presencas": ["Administrador", "Administrador Adjunto", "Professor", "Aluno", "Funcionário"],
  "/horarios": ["Administrador", "Administrador Adjunto", "Professor", "Aluno", "Funcionário"],
  "/salas": ["Administrador", "Administrador Adjunto", "Professor", "Funcionário"],
  "/computadores": ["Administrador", "Administrador Adjunto", "Professor", "Funcionário"],
  "/equipamentos": ["Administrador", "Administrador Adjunto", "Professor", "Funcionário"],
  "/qr-code": ["Administrador", "Administrador Adjunto", "Professor", "Funcionário"],
  "/logs": ["Administrador", "Administrador Adjunto"],
};

function text(row: Row | undefined, key: string, fallback = ""): string {
  const value = row?.[key];
  return value === null || value === undefined ? fallback : String(value);
}

function asRows(data: unknown): Row[] {
  return Array.isArray(data) ? (data as Row[]) : [];
}

function unique(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function academicYearWriteError(error: { code?: string; message?: string }, method: string): string {
  if (error.code === "23505") {
    return "Já existe um ano letivo com esse nome ou houve um conflito ao ativar. Atualiza a página e tenta novamente.";
  }
  if (error.code === "23514") {
    return "Os dados do ano letivo não são válidos. Confirma o nome e as datas.";
  }
  if (error.code === "23503" && method === "DELETE") {
    return "Não é possível eliminar este ano letivo porque existem registos, como turmas, associados. Desativa-o em vez de o eliminar.";
  }
  return error.message || "Não foi possível guardar o ano letivo.";
}

function disciplineWriteError(error: { code?: string; message?: string }, method: string): string {
  const message = error.message || "";
  if (error.code === "23505") {
    if (message.includes("codigo_normalizado") || message.includes("disciplinas_codigo_key")) {
      return "Já existe uma disciplina com este código. Escolhe outro código.";
    }
    return "Já existe uma disciplina com este nome. Verifica se não está registada.";
  }
  if (error.code === "23514") {
    return "O nome da disciplina é obrigatório e o código, quando preenchido, não pode conter apenas espaços.";
  }
  if (error.code === "23503" && method === "DELETE") {
    return message.includes("Esta disciplina está associada")
      ? message
      : "Não é possível eliminar esta disciplina porque está associada a turmas. Marca-a como Inativa para preservar o histórico.";
  }
  return message || "Não foi possível guardar a disciplina.";
}

function classWriteError(error: { code?: string; message?: string }, method: string): string {
  const message = error.message || "";
  if (error.code === "23505") {
    return "Já existe uma turma com o mesmo nome, curso, ano escolar e ano letivo.";
  }
  if (error.code === "23514") {
    return "Confirma o nome, o ano escolar, o curso, a capacidade e o estado da turma.";
  }
  if (error.code === "23503" && method === "DELETE") {
    return message.includes("Esta turma já tem alunos")
      ? message
      : "Não é possível eliminar esta turma porque existem registos associados. Marca-a como Inativa para preservar o histórico.";
  }
  if (error.code === "23503") {
    return "O ano letivo, curso ou professor coordenador selecionado já não existe. Atualiza a página e tenta novamente.";
  }
  return message || "Não foi possível guardar a turma.";
}

function courseWriteError(error: { code?: string; message?: string }, method: string): string {
  const message = error.message || "";
  if (error.code === "23505") return "Já existe um curso com esse nome.";
  if (error.code === "23514") return "O nome do curso é obrigatório e o estado tem de ser válido.";
  if (error.code === "23503" && method === "DELETE") return "Este curso tem turmas associadas. Marca-o como Inativo em vez de o eliminar.";
  return message || "Não foi possível guardar o curso.";
}

function equipmentWriteError(error: { code?: string; message?: string }, method: string): string {
  if (error.code === "23505") return "Já existe um equipamento com esse número de inventário.";
  if (error.code === "23514") return "Confirma o nome, o tipo e o estado do equipamento.";
  if (error.code === "23503" && method === "DELETE") return "Não foi possível eliminar o equipamento porque existem registos associados.";
  if (error.code === "23503") return "A sala selecionada já não existe. Atualiza a página e escolhe uma sala válida.";
  return error.message || "Não foi possível guardar o equipamento.";
}

function isAdmin(role: Role) {
  return adminRoles.includes(role);
}

async function readTable(admin: ReturnType<typeof createAdminClient>, table: string, role?: Role): Promise<Row[]> {
  // Projeções mínimas para impedir que o service role carregue dados pessoais
  // que não são usados nos DTOs do campus.
  const safeColumns: Record<string, string> = {
    users: role === "Funcionário" ? "id, name, status" : "id, name, email, status",
    alunos: isAdmin(role as Role)
      ? "id, student_number, school_year, course, enrollment_date, guardian_name, guardian_relationship, guardian_phone"
      : role === "Funcionário"
        ? "id, school_year, course"
        : "id, student_number, school_year, course, enrollment_date",
    professores: role === "Funcionário"
      ? "id, department, professional_status"
      : "id, professional_number, department, hiring_date, contract_type, professional_status",
    funcionarios: "id, employee_number, department, employee_position, hiring_date, contract_type, professional_status",
    anos_letivos: "id, nome, data_inicio, data_fim, ativo, created_at",
    cursos: "id, nome, codigo, descricao, estado, created_at",
    turmas: "id, nome, ano_letivo_id, ano_escolar, curso_id, curso, capacidade, estado, professor_coordenador_id, created_at",
    disciplinas: "id, nome, codigo, descricao, estado, created_at",
    disciplinas_turmas: "id, turma_id, disciplina_id, ativa",
    professores_turmas: "id, professor_id, turma_id, data_fim",
    alunos_turmas: "id, aluno_id, turma_id, data_fim",
    professores_disciplinas_turmas: "id, professor_id, disciplina_turma_id",
    professores_disciplinas: "id, professor_id, disciplina_id, estado, created_by, created_at, updated_at",
    horarios: "id, turma_id, disciplina_turma_id, professor_id, sala_id, semana_inicio, dia_semana, hora_inicio, hora_fim, observacoes",
    salas: "id, nome, edificio, piso, capacidade, tipo, estado, observacoes",
    computadores: "id, sala_id, nome, numero_inventario, marca, modelo, numero_serie, estado, observacoes, created_at, qr_public_id",
    equipamentos: "id, sala_id, tipo, nome, numero_inventario, marca, modelo, numero_serie, estado, observacoes, created_at, updated_at",
    presencas: role === "Funcionário" ? "id, aluno_id, horario_id, data, estado" : "id, aluno_id, horario_id, data, estado, observacoes",
    logs: "id, user_id, acao, entidade, descricao, created_at",
  };
  const columns = safeColumns[table];
  if (!columns) throw new Error("Tabela sem projeção segura configurada: " + table);
  const { data, error } = await admin.from(table).select(columns);
  if (error) throw new Error("Não foi possível ler a tabela " + table + ".");
  const rows = asRows(data);
  if (table === "users") {
    const hidden = await hiddenUserIds(admin);
    return rows.filter((row) => !hidden.has(text(row, "id")));
  }
  return rows;
}

async function classIdsForUser(
  admin: ReturnType<typeof createAdminClient>,
  role: Role,
  userId: string
): Promise<string[]> {
  if (role === "Professor") {
    const { data, error } = await admin
      .from("professores_turmas")
      .select("turma_id")
      .eq("professor_id", userId)
      .is("data_fim", null);
    if (error) throw new Error("Não foi possível consultar as turmas atribuídas.");
    const ids = unique(asRows(data).map((row) => text(row, "turma_id")));
    const hidden = await hiddenClassIds(admin);
    return ids.filter((id) => !hidden.has(id));
  }

  if (role === "Aluno") {
    const { data, error } = await admin
      .from("alunos_turmas")
      .select("turma_id")
      .eq("aluno_id", userId)
      .is("data_fim", null);
    if (error) throw new Error("Não foi possível consultar as turmas do aluno.");
    const ids = unique(asRows(data).map((row) => text(row, "turma_id")));
    const hidden = await hiddenClassIds(admin);
    return ids.filter((id) => !hidden.has(id));
  }

  return [];
}

async function timetableIdsForTeacher(
  admin: ReturnType<typeof createAdminClient>,
  userId: string
): Promise<string[]> {
  const { data, error } = await admin.from("horarios").select("id").eq("professor_id", userId);
  if (error) throw new Error("Não foi possível consultar os horários do professor.");
  return unique(asRows(data).map((row) => text(row, "id")));
}

async function subjectIdsForUser(
  admin: ReturnType<typeof createAdminClient>,
  role: Role,
  userId: string,
  classIds: string[]
): Promise<string[]> {
  let relationRows: Row[] = [];

  if (role === "Professor") {
    const { data, error } = await admin
      .from("professores_disciplinas_turmas")
      .select("disciplina_turma_id")
      .eq("professor_id", userId);
    if (error) throw new Error("Não foi possível consultar as disciplinas do professor.");
    relationRows = asRows(data);
  } else if (role === "Aluno" && classIds.length) {
    const { data, error } = await admin
      .from("disciplinas_turmas")
      .select("id")
      .in("turma_id", classIds);
    if (error) throw new Error("Não foi possível consultar as disciplinas da turma.");
    relationRows = asRows(data).map((row) => ({ disciplina_turma_id: row.id }));
  }

  const disciplineClassIds = unique(relationRows.map((row) => text(row, "disciplina_turma_id")));
  if (!disciplineClassIds.length) return [];

  const { data, error } = await admin
    .from("disciplinas_turmas")
    .select("disciplina_id")
    .in("id", disciplineClassIds);
  if (error) throw new Error("Não foi possível consultar as disciplinas associadas.");
  return unique(asRows(data).map((row) => text(row, "disciplina_id")));
}

async function enrich(
  resource: string,
  rows: Row[],
  admin: ReturnType<typeof createAdminClient>,
  role: Role,
  userId: string
): Promise<RecordItem[]> {
  if (!rows.length) return [];

  if (resource === "/anos-letivos") {
    return [...rows]
      .sort((a, b) => text(b, "data_inicio").localeCompare(text(a, "data_inicio")))
      .map((row) => ({
        id: text(row, "id"),
        nome: text(row, "nome"),
        data_inicio: text(row, "data_inicio"),
        data_fim: text(row, "data_fim"),
        ativo: text(row, "ativo").toLowerCase() === "true" ? "true" : "false",
      }));
  }

  const users = await readTable(admin, "users", role);
  const userById = new Map(users.map((row) => [text(row, "id"), row]));

  if (resource === "/alunos") {
    const studentIds = unique(rows.map((row) => text(row, "id")));
    let memberships: Row[] = [];

    if (studentIds.length) {
      let allowedClassIds: string[] | null = null;
      if (role === "Professor") {
        allowedClassIds = await classIdsForUser(admin, role, userId);
      }

      if (allowedClassIds === null || allowedClassIds.length > 0) {
        let membershipQuery = admin
          .from("alunos_turmas")
          .select("aluno_id, turma_id")
          .in("aluno_id", studentIds)
          .is("data_fim", null);
        if (allowedClassIds !== null) {
          membershipQuery = membershipQuery.in("turma_id", allowedClassIds);
        }

        const { data: membershipRows, error: membershipError } = await membershipQuery;
        if (membershipError) {
          throw new Error("Não foi possível carregar as turmas atuais dos alunos.");
        }
        const hidden = await hiddenClassIds(admin);
        memberships = asRows(membershipRows).filter((membership) => !hidden.has(text(membership, "turma_id")));
      }
    }

    const classIds = unique(memberships.map((membership) => text(membership, "turma_id")));
    let classNames = new Map<string, string>();
    if (classIds.length) {
      const { data: classRows, error: classError } = await admin
        .from("turmas")
        .select("id, nome")
        .in("id", classIds);
      if (classError) {
        throw new Error("Não foi possível carregar os nomes das turmas dos alunos.");
      }
      classNames = new Map(asRows(classRows).map((item) => [text(item, "id"), text(item, "nome")]));
    }

    const classesByStudent = new Map<string, string[]>();
    for (const membership of memberships) {
      const studentId = text(membership, "aluno_id");
      const className = classNames.get(text(membership, "turma_id"));
      if (!studentId || !className) continue;
      const current = classesByStudent.get(studentId) ?? [];
      current.push(className);
      classesByStudent.set(studentId, current);
    }

    return rows.map((row) => {
      const studentId = text(row, "id");
      const user = userById.get(studentId);
      const currentClasses = [...new Set(classesByStudent.get(studentId) ?? [])].sort((a, b) => a.localeCompare(b, "pt-PT"));
      return {
        id: studentId,
        nome: text(user, "name", "Aluno"),
        // Funcionário tem leitura global da informação escolar necessária,
        // mas não recebe contactos, identificadores de aluno ou datas de inscrição.
        ...(role === "Funcionário" ? {} : {
          email: text(user, "email"),
          número: text(row, "student_number"),
          "data de inscrição": text(row, "enrollment_date"),
        }),
        estado: text(user, "status", "Ativo"),
        "ano escolar": text(row, "school_year"),
        curso: text(row, "course"),
        turma: currentClasses.join(", ") || "Sem turma ativa",
        ...(isAdmin(role)
          ? {
              "encarregado de educação": text(row, "guardian_name"),
              "relação com encarregado": text(row, "guardian_relationship"),
              "contacto do encarregado": text(row, "guardian_phone"),
            }
          : {}),
      };
    });
  }

  if (resource === "/professor") {
    return rows.map((row) => {
      const user = userById.get(text(row, "id"));
      return {
        id: text(row, "id"),
        nome: text(user, "name", "Professor"),
        ...(role === "Funcionário" ? {} : {
          email: text(user, "email"),
          número: text(row, "professional_number"),
        }),
        departamento: text(row, "department"),
        ...(role === "Funcionário" ? {} : {
          "data de contratação": text(row, "hiring_date"),
          "tipo de contrato": text(row, "contract_type"),
        }),
        estado: text(row, "professional_status", "Ativo"),
        estado_conta: text(user, "status", "Inativo"),
      };
    });
  }

  if (resource === "/cursos") {
    return [...rows]
      .sort((a, b) => text(a, "nome").localeCompare(text(b, "nome"), "pt-PT"))
      .map((row) => ({ id: text(row, "id"), codigo: text(row, "codigo"), nome: text(row, "nome"), descricao: text(row, "descricao"), estado: text(row, "estado", "Ativo") }));
  }

  if (resource === "/turmas") {
    const [years, courses, teachers, links, disciplines] = await Promise.all([
      readTable(admin, "anos_letivos"),
      readTable(admin, "cursos"),
      readTable(admin, "professores"),
      readTable(admin, "disciplinas_turmas"),
      readTable(admin, "disciplinas"),
    ]);
    const yearById = new Map(years.map((row) => [text(row, "id"), row]));
    const courseById = new Map(courses.map((row) => [text(row, "id"), row]));
    const teacherById = new Map(teachers.filter((row) => userById.has(text(row, "id"))).map((row) => [text(row, "id"), row]));
    const disciplineById = new Map(disciplines.map((row) => [text(row, "id"), row]));
    const linksByClass = new Map<string, Row[]>();
    for (const link of links.filter((item) => item.ativa === true)) {
      const classId = text(link, "turma_id");
      linksByClass.set(classId, [...(linksByClass.get(classId) ?? []), link]);
    }
    return [...rows]
      .sort((a, b) =>
        text(yearById.get(text(b, "ano_letivo_id")), "nome").localeCompare(
          text(yearById.get(text(a, "ano_letivo_id")), "nome"), "pt-PT"
        ) ||
        text(a, "curso").localeCompare(text(b, "curso"), "pt-PT") ||
        text(a, "ano_escolar").localeCompare(text(b, "ano_escolar"), "pt-PT") ||
        text(a, "nome").localeCompare(text(b, "nome"), "pt-PT")
      )
      .map((row) => {
        const coordinator = teacherById.get(text(row, "professor_coordenador_id"));
        const coordinatorUser = userById.get(text(coordinator, "id"));
        const classLinks = linksByClass.get(text(row, "id")) ?? [];
        const classDisciplines = classLinks.map((link) => disciplineById.get(text(link, "disciplina_id"))).filter((item): item is Row => Boolean(item));
        return {
          id: text(row, "id"),
          nome: text(row, "nome"),
          turma: text(row, "nome"),
          "ano letivo": text(yearById.get(text(row, "ano_letivo_id")), "nome"),
          "ano escolar": text(row, "ano_escolar"),
          curso: text(courseById.get(text(row, "curso_id")), "nome", text(row, "curso")),
          curso_id: text(row, "curso_id"),
          disciplinas: classDisciplines.map((item) => text(item, "nome")).join(", "),
          disciplina_ids: classLinks.map((link) => text(link, "disciplina_id")).join(","),
          capacidade: text(row, "capacidade"),
          "professor coordenador": text(coordinatorUser, "name") || "—",
          estado: text(row, "estado", "Ativa"),
          ano_letivo_id: text(row, "ano_letivo_id"),
          ano_escolar: text(row, "ano_escolar"),
          professor_coordenador_id: text(row, "professor_coordenador_id"),
        };
      });
  }

  if (resource === "/disciplinas") {
    return [...rows]
      .sort((a, b) => text(a, "nome").localeCompare(text(b, "nome"), "pt-PT"))
      .map((row) => ({
        id: text(row, "id"),
        nome: text(row, "nome"),
        codigo: text(row, "codigo"),
        descricao: text(row, "descricao"),
        estado: text(row, "estado", "Ativa"),
      }));
  }

  if (resource === "/salas") {
    const [computers, equipment] = await Promise.all([
      readTable(admin, "computadores"),
      readTable(admin, "equipamentos"),
    ]);

    const computerCountByRoom = new Map<string, number>();
    for (const computer of computers) {
      const roomId = text(computer, "sala_id");
      if (roomId) computerCountByRoom.set(roomId, (computerCountByRoom.get(roomId) ?? 0) + 1);
    }

    const equipmentTypesByRoom = new Map<string, Map<string, number>>();
    for (const item of equipment) {
      const roomId = text(item, "sala_id");
      if (!roomId) continue;
      const type = text(item, "tipo", "Outro");
      const counts = equipmentTypesByRoom.get(roomId) ?? new Map<string, number>();
      counts.set(type, (counts.get(type) ?? 0) + 1);
      equipmentTypesByRoom.set(roomId, counts);
    }

    return rows.map((row) => {
      const roomId = text(row, "id");
      const equipmentSummary = [...(equipmentTypesByRoom.get(roomId) ?? new Map<string, number>()).entries()]
        .sort(([a], [b]) => a.localeCompare(b, "pt-PT"))
        .map(([type, count]) => type + ": " + count)
        .join(" · ");

      const roomName = text(row, "nome");
      const building = text(row, "edificio");
      const observations = text(row, "observacoes");

      return {
        id: roomId,
        // Campos canónicos usados pelo formulário de criação/edição.
        nome: roomName,
        edificio: building,
        observacoes: observations,
        // Rótulos de apresentação usados pela planta e pela tabela.
        sala: roomName,
        edifício: building,
        piso: text(row, "piso"),
        capacidade: text(row, "capacidade"),
        tipo: text(row, "tipo"),
        "N.º de computadores": String(computerCountByRoom.get(roomId) ?? 0),
        "Equipamentos por tipo": equipmentSummary || "Nenhum",
        estado: text(row, "estado", "Ativa"),
        observações: observations,
      };
    });
  }

  if (resource === "/computadores") {
    const rooms = await readTable(admin, "salas");
    const roomById = new Map(rooms.map((row) => [text(row, "id"), row]));
    return rows.map((row) => {
      const state = text(row, "estado", "Operacional");
      return {
        id: text(row, "id"),
        nome: text(row, "nome"),
        sala: text(roomById.get(text(row, "sala_id")), "nome"),
        numero_inventario: text(row, "numero_inventario"),
        marca: text(row, "marca"),
        modelo: text(row, "modelo"),
        numero_serie: text(row, "numero_serie"),
        estado: state === "Operacional" ? "Livre" : state === "Em manutenção" ? "Manutenção" : state,
        __estado_db: state,
        sala_id: text(row, "sala_id"),
        observacoes: text(row, "observacoes"),
      };
    });
  }

  if (resource === "/equipamentos") {
    const rooms = await readTable(admin, "salas");
    const roomById = new Map(rooms.map((row) => [text(row, "id"), row]));
    return rows.map((row) => ({
      id: text(row, "id"),
      nome: text(row, "nome"),
      sala: text(roomById.get(text(row, "sala_id")), "nome"),
      tipo: text(row, "tipo"),
      numero_inventario: text(row, "numero_inventario"),
      marca: text(row, "marca"),
      modelo: text(row, "modelo"),
      numero_serie: text(row, "numero_serie"),
      estado: text(row, "estado", "Operacional"),
      sala_id: text(row, "sala_id"),
      observacoes: text(row, "observacoes"),
    }));
  }

  if (resource === "/horarios") {
    const [classes, subjects, teachers, rooms] = await Promise.all([
      readTable(admin, "turmas"),
      readTable(admin, "disciplinas_turmas"),
      readTable(admin, "professores"),
      readTable(admin, "salas"),
    ]);
    const disciplines = await readTable(admin, "disciplinas");
    const classMap = new Map(classes.map((row) => [text(row, "id"), row]));
    const relationMap = new Map(subjects.map((row) => [text(row, "id"), row]));
    const disciplineMap = new Map(disciplines.map((row) => [text(row, "id"), row]));
    const teacherMap = new Map(teachers.map((row) => [text(row, "id"), row]));
    const roomMap = new Map(rooms.map((row) => [text(row, "id"), row]));
    const dayNames = ["", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];

    return rows.map((row) => {
      const relation = relationMap.get(text(row, "disciplina_turma_id"));
      const teacher = teacherMap.get(text(row, "professor_id"));
      const teacherUser = userById.get(text(teacher, "id"));
      return {
        id: text(row, "id"),
        dia: dayNames[Number(text(row, "dia_semana"))] || text(row, "dia_semana"),
        hora: text(row, "hora_inicio") + " – " + text(row, "hora_fim"),
        turma: text(classMap.get(text(row, "turma_id")), "nome"),
        disciplina: text(disciplineMap.get(text(relation, "disciplina_id")), "nome"),
        professor: text(teacherUser, "name"),
        sala: text(roomMap.get(text(row, "sala_id")), "nome"),
        turma_id: text(row, "turma_id"),
        disciplina_turma_id: text(row, "disciplina_turma_id"),
        professor_id: text(row, "professor_id"),
        sala_id: text(row, "sala_id"),
        semana_inicio: text(row, "semana_inicio"),
        dia_semana: text(row, "dia_semana"),
        hora_inicio: text(row, "hora_inicio"),
        hora_fim: text(row, "hora_fim"),
        observacoes: text(row, "observacoes"),
        observações: text(row, "observacoes"),
      };
    });
  }

  if (resource === "/presencas") {
    const [students, schedules, classes, rooms, disciplineRelations, disciplines] = await Promise.all([
      readTable(admin, "alunos", role),
      readTable(admin, "horarios"),
      readTable(admin, "turmas"),
      readTable(admin, "salas"),
      readTable(admin, "disciplinas_turmas"),
      readTable(admin, "disciplinas"),
    ]);
    const studentMap = new Map(students.map((row) => [text(row, "id"), row]));
    const scheduleMap = new Map(schedules.map((row) => [text(row, "id"), row]));
    const classMap = new Map(classes.map((row) => [text(row, "id"), row]));
    const roomMap = new Map(rooms.map((row) => [text(row, "id"), row]));
    const relationMap = new Map(disciplineRelations.map((row) => [text(row, "id"), row]));
    const disciplineMap = new Map(disciplines.map((row) => [text(row, "id"), row]));
    return rows.map((row) => {
      const student = studentMap.get(text(row, "aluno_id"));
      const user = userById.get(text(student, "id"));
      const schedule = scheduleMap.get(text(row, "horario_id"));
      const relation = relationMap.get(text(schedule, "disciplina_turma_id"));
      const state = text(row, "estado", "Presente");
      return {
        id: text(row, "id"),
        aluno: text(user, "name", "Aluno"),
        turma: text(classMap.get(text(schedule, "turma_id")), "nome"),
        disciplina: text(disciplineMap.get(text(relation, "disciplina_id")), "nome"),
        sala: text(roomMap.get(text(schedule, "sala_id")), "nome"),
        data: text(row, "data"),
        hora: text(schedule, "hora_inicio"),
        estado: state === "Falta" ? "Ausente" : state === "Atraso" ? "Atrasado" : state,
        ...(role === "Funcionário" ? {} : {
          aluno_id: text(row, "aluno_id"),
          horario_id: text(row, "horario_id"),
          observações: text(row, "observacoes"),
        }),
      };
    });
  }

  if (resource === "/habilitacoes-docentes") {
    const [teachers, disciplines, users] = await Promise.all([readTable(admin, "professores"), readTable(admin, "disciplinas"), readTable(admin, "users")]);
    const teacherMap = new Map(teachers.map((item) => [text(item, "id"), item]));
    const disciplineMap = new Map(disciplines.map((item) => [text(item, "id"), item]));
    const userMap = new Map(users.map((item) => [text(item, "id"), item]));
    return rows.map((item) => ({ id: text(item, "id"), professor_id: text(item, "professor_id"), professor: text(userMap.get(text(item, "professor_id")), "name", "Professor"), disciplina_id: text(item, "disciplina_id"), disciplina: text(disciplineMap.get(text(item, "disciplina_id")), "nome", "Disciplina"), estado: text(item, "estado", "Ativo"), created_at: text(item, "created_at") }));
  }

  if (resource === "/atribuicoes") {
    const [relations, assignments, teachers, users, classes, disciplines] = await Promise.all([
      readTable(admin, "disciplinas_turmas"),
      readTable(admin, "professores_disciplinas_turmas"),
      readTable(admin, "professores"),
      readTable(admin, "users"),
      readTable(admin, "turmas"),
      readTable(admin, "disciplinas"),
    ]);
    const relationById = new Map(relations.map((item) => [text(item, "id"), item]));
    const teacherById = new Map(teachers.map((item) => [text(item, "id"), item]));
    const userById = new Map(users.map((item) => [text(item, "id"), item]));
    const classById = new Map(classes.map((item) => [text(item, "id"), item]));
    const disciplineById = new Map(disciplines.map((item) => [text(item, "id"), item]));
    return rows.map((item) => {
      const relation = relationById.get(text(item, "disciplina_turma_id"));
      const teacherId = text(item, "professor_id");
      return {
        id: text(item, "id"),
        professor_id: teacherId,
        professor: text(userById.get(teacherId), "name", "Professor"),
        disciplina_turma_id: text(item, "disciplina_turma_id"),
        turma_id: text(relation, "turma_id"),
        disciplina_id: text(relation, "disciplina_id"),
        ano_letivo_id: text(classById.get(text(relation, "turma_id")), "ano_letivo_id"),
        disciplina: text(disciplineById.get(text(relation, "disciplina_id")), "nome", "Disciplina"),
        turma: text(classById.get(text(relation, "turma_id")), "nome", "Turma"),
      };
    });
  }

  if (resource === "/logs") {
    return rows.map((row) => ({
      id: text(row, "id"),
      atividade: text(row, "acao"),
      utilizador: text(userById.get(text(row, "user_id")), "name"),
      utilizadorId: text(row, "user_id"),
      modulo: activityModuleLabel(text(row, "entidade")),
      destino: text(row, "entidade"),
      descricao: text(row, "descricao"),
      data: text(row, "created_at"),
    }));
  }

  return rows.map((row) => Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, value === null || value === undefined ? "" : String(value)])
  ) as RecordItem);
}

function activityModuleLabel(entity: string): string {
  const normalized = entity.trim().toLocaleLowerCase("pt-PT").replaceAll("-", "_");
  const labels: Record<string, string> = {
    users: "Utilizadores", user: "Utilizadores", utilizadores: "Utilizadores",
    alunos: "Alunos", students: "Alunos", professores: "Professores", teachers: "Professores",
    funcionarios: "Funcionários", turmas: "Turmas", classes: "Turmas", cursos: "Cursos",
    disciplines: "Disciplinas", disciplinas: "Disciplinas", presencas: "Presenças", attendance: "Presenças",
    horarios: "Horários", schedule: "Horários", salas: "Salas", rooms: "Salas",
    computadores: "Computadores", computers: "Computadores", equipamentos: "Equipamentos",
    activity_logs: "Registos de atividade", logs: "Registos de atividade", auth: "Autenticação",
  };
  return labels[normalized] ?? (entity ? entity.replaceAll("_", " ").replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase("pt-PT")) : "Sistema");
}


async function hiddenClassIds(admin: ReturnType<typeof createAdminClient>): Promise<Set<string>> {
  const { data, error } = await admin.from("entidades_ocultas").select("entity_id").eq("entity_type", "turmas");
  if (error) {
    console.error("Não foi possível consultar entidades ocultas:", error.message);
    throw new Error("Não foi possível validar a visibilidade das turmas.");
  }
  return new Set(asRows(data).map((row) => text(row, "entity_id")).filter(Boolean));
}

async function hiddenUserIds(admin: ReturnType<typeof createAdminClient>): Promise<Set<string>> {
  const { data, error } = await admin.from("entidades_ocultas").select("entity_id").eq("entity_type", "users");
  if (error) {
    console.error("Não foi possível consultar utilizadores ocultos:", error.message);
    throw new Error("Não foi possível validar a visibilidade dos utilizadores.");
  }
  return new Set(asRows(data).map((row) => text(row, "entity_id")).filter(Boolean));
}

async function lookupRecords(resource: string, admin: ReturnType<typeof createAdminClient>): Promise<RecordItem[]> {
  if (resource === "lookup:cursos") {
    const rows = await readTable(admin, "cursos");
    return [...rows]
      .sort((a, b) => text(a, "nome").localeCompare(text(b, "nome"), "pt-PT"))
      .map((row) => ({ id: text(row, "id"), label: text(row, "nome") + (text(row, "estado") === "Ativo" ? "" : " (inativo)") }));
  }
  if (resource === "lookup:disciplinas") {
    const rows = await readTable(admin, "disciplinas");
    return [...rows]
      .sort((a, b) => text(a, "nome").localeCompare(text(b, "nome"), "pt-PT"))
      .map((row) => ({ id: text(row, "id"), label: text(row, "nome") + " · " + text(row, "codigo") + (text(row, "estado") === "Ativa" ? "" : " (inativa)") }));
  }
  if (resource === "lookup:anos_letivos") {
    const rows = await readTable(admin, "anos_letivos");
    return rows.map((row) => ({ id: text(row, "id"), label: text(row, "nome") + (row.ativo === true ? " (ativo)" : "") }));
  }
  if (resource === "lookup:salas") {
    const rows = await readTable(admin, "salas");
    return rows.filter((row) => text(row, "estado") === "Ativa").map((row) => ({ id: text(row, "id"), label: text(row, "nome") }));
  }
  if (resource === "lookup:professores") {
    const [rows, users] = await Promise.all([readTable(admin, "professores"), readTable(admin, "users")]);
    const usersById = new Map(users.map((row) => [text(row, "id"), row]));
    return rows.filter((row) => usersById.has(text(row, "id"))).map((row) => {
      const account = usersById.get(text(row, "id"));
      const name = text(account, "name", text(row, "professional_number"));
      const active = text(account, "status") === "Ativo" && text(row, "professional_status") === "Ativo";
      return {
        id: text(row, "id"),
        label: name + (active ? "" : " (inativo)"),
      };
    });
  }
  if (resource === "lookup:turmas") {
    const [rows, hidden] = await Promise.all([readTable(admin, "turmas"), hiddenClassIds(admin)]);
    return rows.filter((row) => text(row, "estado") === "Ativa" && !hidden.has(text(row, "id"))).map((row) => ({ id: text(row, "id"), nome: text(row, "nome"), ano_letivo_id: text(row, "ano_letivo_id"), label: text(row, "nome") + " · " + text(row, "curso") }));
  }
  if (resource === "lookup:disciplinas_turmas") {
    const [relations, classes, disciplines] = await Promise.all([
      readTable(admin, "disciplinas_turmas"),
      readTable(admin, "turmas"),
      readTable(admin, "disciplinas"),
    ]);
    const hidden = await hiddenClassIds(admin);
    const classMap = new Map(classes.map((row) => [text(row, "id"), row]));
    const disciplineMap = new Map(disciplines.map((row) => [text(row, "id"), row]));
    return relations.filter((row) => row.ativa === true && !hidden.has(text(row, "turma_id")) && text(classMap.get(text(row, "turma_id")), "estado") === "Ativa" && text(disciplineMap.get(text(row, "disciplina_id")), "estado") === "Ativa").map((row) => {
      const classRow = classMap.get(text(row, "turma_id"));
      const disciplineRow = disciplineMap.get(text(row, "disciplina_id"));
      return {
        id: text(row, "id"),
        turma_id: text(row, "turma_id"),
        disciplina_id: text(row, "disciplina_id"),
        ano_letivo_id: text(classRow, "ano_letivo_id"),
        turma: text(classRow, "nome"),
        disciplina: text(disciplineRow, "nome"),
        label: text(disciplineRow, "nome") + " · " + text(classRow, "nome"),
      };
    });
  }
  if (resource === "lookup:alunos") {
    const [students, users] = await Promise.all([readTable(admin, "alunos"), readTable(admin, "users")]);
    const usersById = new Map(users.map((row) => [text(row, "id"), row]));
    return students.filter((row) => usersById.has(text(row, "id"))).map((row) => ({
      id: text(row, "id"),
      label: text(usersById.get(text(row, "id")), "name") + " · " + text(row, "student_number"),
    }));
  }
  if (resource === "lookup:horarios") {
    const [schedules, classes, hidden] = await Promise.all([
      readTable(admin, "horarios"),
      readTable(admin, "turmas"),
      hiddenClassIds(admin),
    ]);
    const classMap = new Map(classes.map((row) => [text(row, "id"), row]));
    return schedules.filter((row) => !hidden.has(text(row, "turma_id"))).map((row) => ({
      id: text(row, "id"),
      label: text(classMap.get(text(row, "turma_id")), "nome") + " · " + text(row, "hora_inicio") + "–" + text(row, "hora_fim"),
    }));
  }
  return [];
}

function payloadToRow(resource: string, input: Row): Row | null {
  if (resource === "/anos-letivos") {
    return {
      nome: text(input, "nome").trim(),
      data_inicio: text(input, "data_inicio").trim(),
      data_fim: text(input, "data_fim").trim(),
      ativo: text(input, "ativo").toLowerCase() === "true",
    };
  }
  if (resource === "/disciplinas") {
    // The database trigger generates codigo on INSERT and keeps it unchanged on PATCH.
    return {
      nome: text(input, "nome", text(input, "disciplina")).trim().replace(/\s+/g, " "),
      descricao: text(input, "descricao", text(input, "descrição")).trim() || null,
      estado: text(input, "estado", "Ativa"),
    };
  }
  if (resource === "/salas") {
    return {
      nome: text(input, "nome", text(input, "sala")).trim(),
      edificio: text(input, "edificio", text(input, "edifício")).trim() || null,
      piso: text(input, "piso").trim() || null,
      capacidade: Number(text(input, "capacidade", "30")),
      tipo: text(input, "tipo", "Sala de aula"),
      estado: text(input, "estado", "Ativa"),
      observacoes: text(input, "observacoes", text(input, "observações")).trim() || null,
    };
  }
  if (resource === "/cursos") {
    return {
      nome: text(input, "nome").trim().replace(/\s+/g, " "),
      descricao: text(input, "descricao", text(input, "descrição")).trim() || null,
      estado: text(input, "estado", "Ativo"),
    };
  }
  if (resource === "/turmas") {
    const rawDisciplineIds = input.disciplina_ids;
    const disciplineIds = Array.isArray(rawDisciplineIds)
      ? rawDisciplineIds.map(String).filter(Boolean)
      : text(input, "disciplina_ids").split(",").map((id) => id.trim()).filter(Boolean);
    return {
      nome: text(input, "nome", text(input, "turma")).trim().replace(/\s+/g, " "),
      ano_letivo_id: text(input, "ano_letivo_id").trim(),
      ano_escolar: text(input, "ano_escolar", text(input, "ano escolar")).trim().replace(/\s+/g, " "),
      curso_id: text(input, "curso_id").trim(),
      capacidade: Number(text(input, "capacidade", "30")),
      estado: text(input, "estado", "Ativa"),
      professor_coordenador_id: text(input, "professor_coordenador_id").trim() || null,
      disciplina_ids: disciplineIds.join(","),
      reutilizar: text(input, "reutilizar") === "true" ? "true" : "false",
      reutilizar_origem_id: text(input, "reutilizar_origem_id").trim(),
    };
  }
  if (resource === "/habilitacoes-docentes") {
    return { professor_id: text(input, "professor_id").trim(), disciplina_id: text(input, "disciplina_id").trim(), estado: text(input, "estado", "Ativo").trim() };
  }
  if (resource === "/atribuicoes") {
    return {
      professor_id: text(input, "professor_id").trim(),
      disciplina_turma_id: text(input, "disciplina_turma_id").trim(),
    };
  }
  if (resource === "/horarios") {
    return {
      turma_id: text(input, "turma_id").trim(),
      disciplina_turma_id: text(input, "disciplina_turma_id").trim(),
      professor_id: text(input, "professor_id").trim(),
      sala_id: text(input, "sala_id").trim(),
      semana_inicio: text(input, "semana_inicio").trim(),
      dia_semana: Number(text(input, "dia_semana")),
      hora_inicio: text(input, "hora_inicio").trim(),
      hora_fim: text(input, "hora_fim").trim(),
      observacoes: text(input, "observacoes", text(input, "observações")).trim() || null,
    };
  }
  if (resource === "/presencas") {
    const status = text(input, "estado", "Presente");
    return {
      aluno_id: text(input, "aluno_id").trim(),
      horario_id: text(input, "horario_id").trim(),
      data: text(input, "data").trim(),
      estado: status === "Atrasado" ? "Atraso" : status === "Ausente" ? "Falta" : status,
      observacoes: text(input, "observacoes", text(input, "observações")).trim() || null,
    };
  }
  if (resource === "/computadores") {
    const state = text(input, "estado", "Livre");
    return {
      sala_id: text(input, "sala_id").trim(),
      nome: text(input, "nome", text(input, "computador")).trim(),
      numero_inventario: text(input, "numero_inventario", text(input, "número de inventário")).trim() || null,
      marca: text(input, "marca").trim() || null,
      modelo: text(input, "modelo").trim() || null,
      numero_serie: text(input, "numero_serie", text(input, "número de série")).trim() || null,
      estado: state === "Livre" ? "Operacional" : state === "Manutenção" ? "Em manutenção" : state,
      observacoes: text(input, "observacoes", text(input, "observações")).trim() || null,
    };
  }
  if (resource === "/equipamentos") {
    return {
      sala_id: text(input, "sala_id").trim(),
      tipo: text(input, "tipo").trim(),
      nome: text(input, "nome", text(input, "equipamento")).trim(),
      numero_inventario: text(input, "numero_inventario", text(input, "número de inventário")).trim() || null,
      marca: text(input, "marca").trim() || null,
      modelo: text(input, "modelo").trim() || null,
      numero_serie: text(input, "numero_serie", text(input, "número de série")).trim() || null,
      estado: text(input, "estado", "Operacional"),
      observacoes: text(input, "observacoes", text(input, "observações")).trim() || null,
    };
  }
  return null;
}

async function authorizeWrite(
  admin: ReturnType<typeof createAdminClient>,
  resource: string,
  method: string,
  userId: string,
  role: Role,
  recordId?: string
) {
  if (resource === "/atribuicoes" || resource === "/habilitacoes-docentes") return isAdmin(role);
  if (resource === "/anos-letivos" || resource === "/disciplinas" || resource === "/cursos" || resource === "/salas" || resource === "/turmas" ||
      resource === "/horarios" || resource === "/computadores" || resource === "/equipamentos") {
    return isAdmin(role);
  }

  if (resource === "/presencas") {
    if (isAdmin(role)) return true;
    if (role !== "Professor") return false;

    if (method === "POST") {
      return true; // O handler valida abaixo que o horário pertence ao professor e o aluno à turma.
    }

    if (!recordId) return false;
    const { data: attendance, error } = await admin.from("presencas").select("aluno_id, horario_id").eq("id", recordId).maybeSingle();
    if (error || !attendance) return false;
    const { data: schedule, error: scheduleError } = await admin.from("horarios").select("professor_id, turma_id").eq("id", attendance.horario_id).maybeSingle();
    if (scheduleError || !schedule || text(schedule as Row, "professor_id") !== userId) return false;
    const { data: membership, error: membershipError } = await admin.from("alunos_turmas").select("id").eq("aluno_id", attendance.aluno_id).eq("turma_id", schedule.turma_id).is("data_fim", null).maybeSingle();
    return !membershipError && Boolean(membership);
  }
  return false;
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

    const { data: profile, error: profileError } = await supabase.from("users").select("role, status").eq("id", user.id).maybeSingle();
    if (profileError || !profile || profile.status !== "Ativo" || !allRoles.includes(profile.role as Role)) {
      return NextResponse.json({ error: "Conta inativa ou perfil inválido." }, { status: 403 });
    }

    const resource = new URL(request.url).searchParams.get("resource") ?? "";
    const role = profile.role as Role;
    const admin = createAdminClient();

    if (resource === "/cursos" && !isAdmin(role) && role !== "Funcionário") {
      return NextResponse.json({ error: "Não tens permissão para gerir cursos." }, { status: 403 });
    }

    if (resource.startsWith("lookup:")) {
      if (isAdmin(role)) {
        return NextResponse.json({ records: await lookupRecords(resource, admin) });
      }

      if (role === "Professor" && resource === "lookup:alunos") {
        const classIds = await classIdsForUser(admin, role, user.id);
        if (!classIds.length) return NextResponse.json({ records: [] });

        const { data: memberships, error: membershipError } = await admin
          .from("alunos_turmas")
          .select("aluno_id")
          .in("turma_id", classIds)
          .is("data_fim", null);
        if (membershipError) {
          return NextResponse.json({ error: "Não foi possível carregar os alunos das tuas turmas." }, { status: 500 });
        }

        const ids = unique(asRows(memberships).map((row) => text(row, "aluno_id")));
        if (!ids.length) return NextResponse.json({ records: [] });

        const [students, users] = await Promise.all([
          admin.from("alunos").select("id, student_number").in("id", ids),
          admin.from("users").select("id, name"),
        ]);
        if (students.error || users.error) {
          return NextResponse.json({ error: "Não foi possível carregar os alunos das tuas turmas." }, { status: 500 });
        }

        const usersById = new Map(asRows(users.data).map((row) => [text(row, "id"), row]));
        const records = asRows(students.data).map((row) => ({
          id: text(row, "id"),
          label: text(usersById.get(text(row, "id")), "name") + " · " + text(row, "student_number"),
        }));
        return NextResponse.json({ records });
      }

      if (role === "Professor" && resource === "lookup:horarios") {
        const { data: schedules, error } = await admin
          .from("horarios")
          .select("id, turma_id, hora_inicio, hora_fim")
          .eq("professor_id", user.id);
        if (error) {
          return NextResponse.json({ error: "Não foi possível carregar os teus horários." }, { status: 500 });
        }
        const classes = await readTable(admin, "turmas");
        const classMap = new Map(classes.map((row) => [text(row, "id"), row]));
        const records = asRows(schedules).map((row) => ({
          id: text(row, "id"),
          label: text(classMap.get(text(row, "turma_id")), "nome") + " · " + text(row, "hora_inicio") + "–" + text(row, "hora_fim"),
        }));
        return NextResponse.json({ records });
      }

      return NextResponse.json({ error: "Sem permissões para carregar estas opções." }, { status: 403 });
    }

    const permitted = readableRoles[resource];
    if (!permitted || !permitted.includes(role)) {
      return NextResponse.json({ error: "Não tens permissão para consultar esta área." }, { status: 403 });
    }

    if (resource === "/qr-code") {
      // O aluno só precisa da interface de leitura para a chamada.
      // Nunca devolver inventário nem a lista de QR de salas/equipamentos/computadores.
      if (role === "Aluno") {
        return NextResponse.json({ records: [] }, {
          headers: { "Cache-Control": "no-store, private" },
        });
      }

      const [rooms, computers, equipment] = await Promise.all([
        readTable(admin, "salas"),
        readTable(admin, "computadores"),
        readTable(admin, "equipamentos"),
      ]);
      const roomNames = new Map(rooms.map((row) => [text(row, "id"), text(row, "nome")]));
      let assignedRoomIds: Set<string> | null = null;
      if (role === "Professor") {
        const { data: schedules, error: scheduleError } = await admin
          .from("horarios")
          .select("sala_id")
          .eq("professor_id", user.id);
        if (scheduleError) {
          console.error("Erro ao consultar as salas atribuídas ao professor:", scheduleError);
          return NextResponse.json({ error: "Não foi possível consultar as salas das tuas aulas." }, { status: 500 });
        }
        assignedRoomIds = new Set(asRows(schedules).map((row) => text(row, "sala_id")).filter(Boolean));
      }
      const visibleRooms = rooms.filter((row) =>
        text(row, "estado") === "Ativa" &&
        (assignedRoomIds === null || assignedRoomIds.has(text(row, "id")))
      );
      const records: RecordItem[] = [
        ...visibleRooms.map((row) => ({
          id: text(row, "id"),
          código: "SALA-" + text(row, "id"),
          tipo: "Sala",
          destino: text(row, "nome"),
          sala_id: text(row, "id"),
          sala: text(row, "nome"),
          criado: text(row, "created_at"),
          estado: "Ativo",
        })),
        ...(role === "Professor" ? [] : computers.filter((row) => text(row, "estado") !== "Inativo" && Boolean(text(row, "qr_public_id"))).map((row) => ({
          id: text(row, "id"),
          código: "COMPUTADOR-" + text(row, "nome"),
          __qr_value: new URL("/pc/" + text(row, "qr_public_id"), request.url).toString(),
          tipo: "Computador",
          destino: text(row, "nome"),
          sala_id: text(row, "sala_id"),
          sala: roomNames.get(text(row, "sala_id")) || "Sala não atribuída",
          criado: text(row, "created_at"),
          estado: "Ativo",
        }))),
        ...(role === "Professor" ? [] : equipment.filter((row) => text(row, "estado") !== "Inativo").map((row) => ({
          id: text(row, "id"),
          código: "EQUIPAMENTO-" + text(row, "id"),
          tipo: text(row, "tipo"),
          destino: text(row, "nome"),
          sala_id: text(row, "sala_id"),
          sala: roomNames.get(text(row, "sala_id")) || "Sala não atribuída",
          criado: text(row, "created_at"),
          estado: "Ativo",
        }))),
      ];
      return NextResponse.json({ records }, {
        headers: { "Cache-Control": "no-store, private" },
      });
    }

    const tableMap: Record<string, string> = {
      "/cursos": "cursos",
      "/anos-letivos": "anos_letivos",
      "/alunos": "alunos",
      "/professor": "professores",
      "/turmas": "turmas",
      "/atribuicoes": "professores_disciplinas_turmas",
      "/habilitacoes-docentes": "professores_disciplinas",
      "/disciplinas": "disciplinas",
      "/presencas": "presencas",
      "/horarios": "horarios",
      "/salas": "salas",
      "/computadores": "computadores",
      "/equipamentos": "equipamentos",
      "/logs": "logs",
    };
    const table = tableMap[resource];
    let rows = await readTable(admin, table, role);
    const hiddenUsers = await hiddenUserIds(admin);
    if (resource === "/alunos" || resource === "/professor") {
      rows = rows.filter((row) => !hiddenUsers.has(text(row, "id")));
    } else if (resource === "/horarios" || resource === "/atribuicoes" || resource === "/habilitacoes-docentes") {
      rows = rows.filter((row) => !hiddenUsers.has(text(row, "professor_id")));
    } else if (resource === "/presencas") {
      rows = rows.filter((row) => !hiddenUsers.has(text(row, "aluno_id")));
    }

    // A ocultação é global nas áreas relacionadas: mantém os registos na BD,
    // mas impede que turmas ocultas apareçam em horários, presenças e atribuições.
    // Na lista de professores, ocultar apenas quem esteja associado exclusivamente a turmas ocultas.
    // Professores sem turma atribuída continuam disponíveis para futuras atribuições.
    if (resource === "/professor") {
      const hidden = await hiddenClassIds(admin);
      if (hidden.size) {
        const [classLinksResult, assignmentLinksResult, disciplineClassResult, classesResult] = await Promise.all([
          admin.from("professores_turmas").select("professor_id, turma_id").is("data_fim", null),
          admin.from("professores_disciplinas_turmas").select("professor_id, disciplina_turma_id"),
          admin.from("disciplinas_turmas").select("id, turma_id"),
          admin.from("turmas").select("id, professor_coordenador_id"),
        ]);
        if (classLinksResult.error || assignmentLinksResult.error || disciplineClassResult.error || classesResult.error) {
          throw new Error("Não foi possível validar as turmas associadas aos professores.");
        }
        const disciplineClassById = new Map(asRows(disciplineClassResult.data).map((item) => [text(item, "id"), text(item, "turma_id")]));
        const hiddenLinkedTeachers = new Set<string>();
        const visibleLinkedTeachers = new Set<string>();
        const registerTeacherClass = (teacherId: string, classId: string) => {
          if (!teacherId || !classId) return;
          (hidden.has(classId) ? hiddenLinkedTeachers : visibleLinkedTeachers).add(teacherId);
        };
        for (const link of asRows(classLinksResult.data)) {
          registerTeacherClass(text(link, "professor_id"), text(link, "turma_id"));
        }
        for (const link of asRows(assignmentLinksResult.data)) {
          registerTeacherClass(text(link, "professor_id"), disciplineClassById.get(text(link, "disciplina_turma_id")) ?? "");
        }
        for (const classRow of asRows(classesResult.data)) {
          registerTeacherClass(text(classRow, "professor_coordenador_id"), text(classRow, "id"));
        }
        rows = rows.filter((teacher) => {
          const teacherId = text(teacher, "id");
          return !hiddenLinkedTeachers.has(teacherId) || visibleLinkedTeachers.has(teacherId);
        });
      }
    }

    if (resource === "/horarios") {
      const hidden = await hiddenClassIds(admin);
      rows = rows.filter((row) => !hidden.has(text(row, "turma_id")));
    } else if (resource === "/presencas") {
      const hidden = await hiddenClassIds(admin);
      const schedules = await readTable(admin, "horarios");
      const visibleScheduleIds = new Set(
        schedules.filter((schedule) => !hidden.has(text(schedule, "turma_id"))).map((schedule) => text(schedule, "id"))
      );
      rows = rows.filter((row) => visibleScheduleIds.has(text(row, "horario_id")));
    } else if (resource === "/atribuicoes") {
      const hidden = await hiddenClassIds(admin);
      const relations = await readTable(admin, "disciplinas_turmas");
      const visibleRelationIds = new Set(
        relations.filter((relation) => !hidden.has(text(relation, "turma_id"))).map((relation) => text(relation, "id"))
      );
      rows = rows.filter((row) => visibleRelationIds.has(text(row, "disciplina_turma_id")));
    }

    // Professor e Aluno consultam apenas o ano ativo; escrita continua exclusiva dos administradores.
    if (resource === "/anos-letivos" && (role === "Professor" || role === "Aluno")) {
      rows = rows.filter((row) => row.ativo === true || text(row, "ativo").toLowerCase() === "true");
    }

    // The dashboard and activity page should show the newest events first.
    if (resource === "/logs") {
      rows = [...rows].sort((a, b) => {
        const aTime = Date.parse(text(a, "created_at"));
        const bTime = Date.parse(text(b, "created_at"));
        return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
      });
    }

    if (resource === "/alunos") {
      if (role === "Aluno") rows = rows.filter((row) => text(row, "id") === user.id);
      if (role === "Professor") {
        const classIds = await classIdsForUser(admin, role, user.id);
        const { data: memberships, error } = classIds.length
          ? await admin.from("alunos_turmas").select("aluno_id").in("turma_id", classIds).is("data_fim", null)
          : { data: [], error: null };
        if (error) throw new Error("Não foi possível consultar os alunos das turmas.");
        const studentIds = new Set(unique(asRows(memberships).map((row) => text(row, "aluno_id"))));
        rows = rows.filter((row) => studentIds.has(text(row, "id")));
      }
    }

    if (resource === "/professor" && role === "Professor") {
      rows = rows.filter((row) => text(row, "id") === user.id);
    }

    if (resource === "/turmas" && !isAdmin(role)) {
      if (role === "Funcionário") {
        const hidden = await hiddenClassIds(admin);
        rows = rows.filter((row) => !hidden.has(text(row, "id")));
      } else {
        const classIds = await classIdsForUser(admin, role, user.id);
        const allowedIds = new Set(classIds);
        rows = rows.filter((row) => allowedIds.has(text(row, "id")));
      }
    }

    if (resource === "/disciplinas" && !isAdmin(role) && role !== "Funcionário") {
      const classIds = role === "Aluno" || role === "Professor" ? await classIdsForUser(admin, role, user.id) : [];
      const disciplineIds = await subjectIdsForUser(admin, role, user.id, classIds);
      const allowedIds = new Set(disciplineIds);
      rows = rows.filter((row) => allowedIds.has(text(row, "id")));
    }

    if (resource === "/presencas") {
      if (role === "Aluno") rows = rows.filter((row) => text(row, "aluno_id") === user.id);
      if (role === "Professor") {
        const scheduleIds = new Set(await timetableIdsForTeacher(admin, user.id));
        rows = rows.filter((row) => scheduleIds.has(text(row, "horario_id")));
      }
    }

    if (resource === "/horarios") {
      if (role === "Professor") rows = rows.filter((row) => text(row, "professor_id") === user.id);
      if (role === "Aluno") {
        const classIds = new Set(await classIdsForUser(admin, role, user.id));
        rows = rows.filter((row) => classIds.has(text(row, "turma_id")));
      }
    }

    if (resource === "/salas" && !isAdmin(role)) rows = rows.filter((row) => text(row, "estado") === "Ativa");
    if ((resource === "/computadores" || resource === "/equipamentos") && !isAdmin(role)) rows = rows.filter((row) => text(row, "estado") !== "Inativo");

    const records = await enrich(resource, rows, admin, role, user.id);
    if (resource === "/alunos") {
      records.sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-PT"));
    }
    return NextResponse.json({ records });
  } catch (error) {
    console.error("Erro ao consultar dados do campus:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível consultar os dados." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return mutateRecord(request, "POST");
}

export async function PATCH(request: Request) {
  return mutateRecord(request, "PATCH");
}

export async function DELETE(request: Request) {
  return mutateRecord(request, "DELETE");
}

async function mutateRecord(request: Request, method: "POST" | "PATCH" | "DELETE") {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

    const { data: profile, error: profileError } = await supabase.from("users").select("role, status").eq("id", user.id).maybeSingle();
    if (profileError || !profile || profile.status !== "Ativo" || !allRoles.includes(profile.role as Role)) {
      return NextResponse.json({ error: "Conta inativa ou perfil inválido." }, { status: 403 });
    }

    const body = await request.json() as Row;
    const resource = text(body, "resource");
    const recordId = text(body, "id");
    const role = profile.role as Role;
    const admin = createAdminClient();

    const row = payloadToRow(resource, (body.record && typeof body.record === "object" ? body.record : body) as Row);
    if (!row && method !== "DELETE") {
      return NextResponse.json({ error: "Esta área não permite alterações através deste formulário." }, { status: 400 });
    }

    const allowed = await authorizeWrite(admin, resource, method, user.id, role, recordId);
    if (!allowed) return NextResponse.json({ error: "Não tens permissão para executar esta operação." }, { status: 403 });

    if (resource === "/habilitacoes-docentes" && method !== "DELETE" && row) {
      const teacherId = text(row, "professor_id");
      const disciplineId = text(row, "disciplina_id");
      if (!teacherId || !disciplineId) return NextResponse.json({ error: "Seleciona o professor e a disciplina." }, { status: 400 });
      if (!["Ativo", "Inativo"].includes(text(row, "estado", "Ativo"))) return NextResponse.json({ error: "Estado de habilitação inválido." }, { status: 400 });
      const [{ data: teacher, error: teacherError }, { data: discipline, error: disciplineError }] = await Promise.all([
        admin.from("professores").select("id, professional_status").eq("id", teacherId).maybeSingle(),
        admin.from("disciplinas").select("id, estado").eq("id", disciplineId).maybeSingle(),
      ]);
      if (teacherError || !teacher || text(teacher as Row, "professional_status") !== "Ativo") return NextResponse.json({ error: "Seleciona um professor com situação profissional ativa." }, { status: 400 });
      if (disciplineError || !discipline || text(discipline as Row, "estado") !== "Ativa") return NextResponse.json({ error: "Seleciona uma disciplina ativa." }, { status: 400 });
      const { data: account, error: accountError } = await admin.from("users").select("status").eq("id", teacherId).maybeSingle();
      if (accountError || !account || text(account as Row, "status") !== "Ativo") return NextResponse.json({ error: "A conta do professor não está ativa." }, { status: 400 });
      if (method === "POST") {
        row.created_by = user.id;
        const { data: existing, error: existingError } = await admin.from("professores_disciplinas").select("id").eq("professor_id", teacherId).eq("disciplina_id", disciplineId).maybeSingle();
        if (existingError) return NextResponse.json({ error: "Não foi possível verificar habilitações existentes." }, { status: 500 });
        if (existing) return NextResponse.json({ error: "Este professor já tem esta habilitação registada." }, { status: 409 });
      }
    }

    if (resource === "/atribuicoes" && method !== "DELETE" && row) {
      const teacherId = text(row, "professor_id");
      const relationId = text(row, "disciplina_turma_id");
      const { data: relationSubject, error: relationSubjectError } = await admin.from("disciplinas_turmas").select("disciplina_id, turma_id, ativa").eq("id", relationId).maybeSingle();
      if (relationSubjectError || !relationSubject || relationSubject.ativa !== true) return NextResponse.json({ error: "A disciplina selecionada não está ativa nesta turma." }, { status: 400 });
      const [{ data: teacher, error: teacherError }, { data: account, error: accountError }] = await Promise.all([
        admin.from("professores").select("id, professional_status").eq("id", teacherId).maybeSingle(),
        admin.from("users").select("id, status").eq("id", teacherId).maybeSingle(),
      ]);
      if (teacherError || accountError || !teacher || !account || text(teacher as Row, "professional_status") !== "Ativo" || text(account as Row, "status") !== "Ativo") {
        return NextResponse.json({ error: "Só podes atribuir docentes com conta e situação profissional ativas." }, { status: 400 });
      }
      const { data: qualification, error: qualificationError } = await admin.from("professores_disciplinas").select("id").eq("professor_id", teacherId).eq("disciplina_id", text(relationSubject as Row, "disciplina_id")).eq("estado", "Ativo").maybeSingle();
      if (qualificationError) return NextResponse.json({ error: "Não foi possível validar a habilitação do professor." }, { status: 500 });
      if (!qualification) return NextResponse.json({ error: "O professor não está habilitado para lecionar esta disciplina. Regista primeiro a habilitação." }, { status: 400 });
    }

    if (resource === "/atribuicoes" && (method === "PATCH" || method === "DELETE") && recordId) {
      const { data: currentAssignment, error: currentAssignmentError } = await admin
        .from("professores_disciplinas_turmas")
        .select("professor_id, disciplina_turma_id")
        .eq("id", recordId)
        .maybeSingle();
      if (currentAssignmentError || !currentAssignment) {
        return NextResponse.json({ error: "A atribuição selecionada já não existe. Atualiza a página." }, { status: 404 });
      }
      const replacingTeacher = method === "DELETE" || text(currentAssignment as Row, "professor_id") !== text(row ?? undefined, "professor_id");
      if (replacingTeacher) {
        const { data: dependentSchedules, error: scheduleError } = await admin
          .from("horarios")
          .select("id")
          .eq("disciplina_turma_id", text(currentAssignment as Row, "disciplina_turma_id"))
          .limit(1);
        if (scheduleError) return NextResponse.json({ error: "Não foi possível verificar os horários associados." }, { status: 500 });
        if (dependentSchedules?.length) {
          return NextResponse.json({ error: "Esta atribuição já está associada a horários. Atualiza primeiro os horários antes de substituir ou remover o docente." }, { status: 409 });
        }
      }
    }

    if (resource === "/equipamentos" && method !== "DELETE" && row) {
      const roomId = text(row, "sala_id").trim();
      const name = text(row, "nome").trim().replace(/\s+/g, " ");
      const type = text(row, "tipo").trim();
      const state = text(row, "estado", "Operacional").trim();
      const inventoryNumber = text(row, "numero_inventario").trim();

      const validTypes = ["Projetor", "Monitor", "Impressora", "Quadro interativo", "Outro"];
      const validStates = ["Operacional", "Em manutenção", "Avariado", "Inativo"];

      if (!name) return NextResponse.json({ error: "Introduz o nome do equipamento." }, { status: 400 });
      if (name.length > 120) return NextResponse.json({ error: "O nome do equipamento deve ter no máximo 120 caracteres." }, { status: 400 });
      if (!validTypes.includes(type)) return NextResponse.json({ error: "Seleciona um tipo de equipamento válido." }, { status: 400 });
      if (!validStates.includes(state)) return NextResponse.json({ error: "Seleciona um estado válido para o equipamento." }, { status: 400 });
      if (!roomId) return NextResponse.json({ error: "Seleciona a sala onde o equipamento está instalado." }, { status: 400 });

      const { data: room, error: roomError } = await admin.from("salas").select("id, estado").eq("id", roomId).maybeSingle();
      if (roomError || !room || text(room as Row, "estado") !== "Ativa") {
        return NextResponse.json({ error: "Seleciona uma sala existente e ativa." }, { status: 400 });
      }

      if (inventoryNumber) {
        let duplicateQuery = admin.from("equipamentos").select("id").eq("numero_inventario", inventoryNumber);
        if (recordId) duplicateQuery = duplicateQuery.neq("id", recordId);
        const { data: duplicate, error: duplicateError } = await duplicateQuery.maybeSingle();
        if (duplicateError) return NextResponse.json({ error: "Não foi possível verificar o número de inventário." }, { status: 500 });
        if (duplicate) return NextResponse.json({ error: "Já existe um equipamento com este número de inventário." }, { status: 409 });
      }

      row.nome = name;
    }

    if (resource === "/atribuicoes" && method !== "DELETE" && row) {
      const teacherId = text(row, "professor_id");
      const relationId = text(row, "disciplina_turma_id");
      if (!teacherId || !relationId) return NextResponse.json({ error: "Seleciona o professor e a disciplina da turma." }, { status: 400 });
      const [{ data: teacher, error: teacherError }, { data: relation, error: relationError }] = await Promise.all([
        admin.from("professores").select("id, professional_status").eq("id", teacherId).maybeSingle(),
        admin.from("disciplinas_turmas").select("id, ativa").eq("id", relationId).maybeSingle(),
      ]);
      if (teacherError || !teacher || text(teacher as Row, "professional_status") !== "Ativo") return NextResponse.json({ error: "Seleciona um professor com situação profissional ativa." }, { status: 400 });
      const { data: account, error: accountError } = await admin.from("users").select("status").eq("id", teacherId).maybeSingle();
      if (accountError || !account || text(account as Row, "status") !== "Ativo") return NextResponse.json({ error: "A conta do professor selecionado não está ativa." }, { status: 400 });
      if (relationError || !relation || relation.ativa !== true) return NextResponse.json({ error: "Seleciona uma disciplina associada a uma turma ativa." }, { status: 400 });
      const { data: duplicate, error: duplicateError } = await admin.from("professores_disciplinas_turmas").select("id").eq("professor_id", teacherId).eq("disciplina_turma_id", relationId).maybeSingle();
      if (duplicateError) return NextResponse.json({ error: "Não foi possível verificar atribuições existentes." }, { status: 500 });
      if (duplicate && text(duplicate as Row, "id") !== recordId) return NextResponse.json({ error: "Este professor já está atribuído a esta disciplina e turma." }, { status: 409 });
    }

    if (resource === "/horarios" && method !== "DELETE" && row) {
      if (method === "PATCH" && recordId) {
        const { data: currentSchedule, error: currentScheduleError } = await admin
          .from("horarios").select("semana_inicio").eq("id", recordId).maybeSingle();
        if (currentScheduleError || !currentSchedule) {
          return NextResponse.json({ error: "O horário selecionado já não existe. Atualiza a página e tenta novamente." }, { status: 404 });
        }
        row.semana_inicio = text(currentSchedule as Row, "semana_inicio");
      } else if (method === "POST" && !text(row, "semana_inicio")) {
        const monday = new Date();
        monday.setUTCHours(0, 0, 0, 0);
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
        row.semana_inicio = monday.toISOString().slice(0, 10);
      }
      const classId = text(row, "turma_id");
      const disciplineClassId = text(row, "disciplina_turma_id");
      const teacherId = text(row, "professor_id");
      const roomId = text(row, "sala_id");
      const day = Number(row.dia_semana);
      const weekStart = text(row, "semana_inicio");
      const parsedWeekStart = /^\d{4}-\d{2}-\d{2}$/.test(weekStart) ? new Date(weekStart + "T00:00:00.000Z") : null;
      if (!parsedWeekStart || Number.isNaN(parsedWeekStart.getTime()) || parsedWeekStart.toISOString().slice(0, 10) !== weekStart || parsedWeekStart.getUTCDay() !== 1) {
        return NextResponse.json({ error: "Seleciona uma segunda-feira válida para a semana do horário." }, { status: 400 });
      }
      const start = text(row, "hora_inicio").slice(0, 5);
      const end = text(row, "hora_fim").slice(0, 5);
      const toMinutes = (value: string) => {
        const [hours, minutes] = value.split(":").map(Number);
        return hours * 60 + minutes;
      };
      const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

      if (!classId || !disciplineClassId || !teacherId || !roomId) {
        return NextResponse.json({ error: "Seleciona a turma, disciplina, professor e sala." }, { status: 400 });
      }
      if (!Number.isInteger(day) || day < 1 || day > 5) {
        return NextResponse.json({ error: "O horário só pode ser marcado de segunda a sexta-feira." }, { status: 400 });
      }
      if (!validTime(start) || !validTime(end) || toMinutes(end) <= toMinutes(start)) {
        return NextResponse.json({ error: "Indica um intervalo horário válido." }, { status: 400 });
      }
      if (toMinutes(start) < 8 * 60 + 15 || toMinutes(end) > 17 * 60 + 45) {
        return NextResponse.json({ error: "As aulas devem decorrer entre as 08:15 e as 17:45." }, { status: 400 });
      }
      const requestedDuration = toMinutes(end) - toMinutes(start);
      let existingDuration = 0;
      if (method === "PATCH" && recordId) {
        const { data: existingSchedule, error: existingScheduleError } = await admin
          .from("horarios")
          .select("hora_inicio, hora_fim")
          .eq("id", recordId)
          .maybeSingle();
        if (existingScheduleError || !existingSchedule) {
          return NextResponse.json({ error: "Não foi possível confirmar o horário que estás a editar. Atualiza a página." }, { status: 400 });
        }
        existingDuration = toMinutes(text(existingSchedule as Row, "hora_fim").slice(0, 5))
          - toMinutes(text(existingSchedule as Row, "hora_inicio").slice(0, 5));
      }
      // Os horários importados do Untis podem ter blocos de 60 minutos.
      // Ao editar, permite manter a duração original; novos blocos continuam a ter 50 minutos.
      if (requestedDuration !== 50 && requestedDuration !== existingDuration) {
        return NextResponse.json({ error: "Cada novo bloco letivo deve ter 50 minutos. Num horário importado, podes manter a duração original da aula." }, { status: 400 });
      }

      const [{ data: classRow, error: classError }, { data: relation, error: relationError },
        { data: teacher, error: teacherError }, { data: room, error: roomError }] = await Promise.all([
        admin.from("turmas").select("id, estado").eq("id", classId).maybeSingle(),
        admin.from("disciplinas_turmas").select("id, turma_id, ativa").eq("id", disciplineClassId).maybeSingle(),
        admin.from("professores").select("id, professional_status").eq("id", teacherId).maybeSingle(),
        admin.from("salas").select("id, estado").eq("id", roomId).maybeSingle(),
      ]);

      if (classError || !classRow || text(classRow as Row, "estado") !== "Ativa") {
        return NextResponse.json({ error: "A turma selecionada não existe ou está inativa." }, { status: 400 });
      }
      if (relationError || !relation || text(relation as Row, "turma_id") !== classId || relation.ativa !== true) {
        return NextResponse.json({ error: "A disciplina selecionada não pertence à turma ou está inativa." }, { status: 400 });
      }
      if (teacherError || !teacher || text(teacher as Row, "professional_status") !== "Ativo") {
        return NextResponse.json({ error: "Seleciona um professor com situação profissional ativa." }, { status: 400 });
      }
      if (roomError || !room || text(room as Row, "estado") !== "Ativa") {
        return NextResponse.json({ error: "Seleciona uma sala ativa." }, { status: 400 });
      }

      const { data: teacherAccount, error: teacherAccountError } = await admin
        .from("users").select("status").eq("id", teacherId).maybeSingle();
      if (teacherAccountError || !teacherAccount || text(teacherAccount as Row, "status") !== "Ativo") {
        return NextResponse.json({ error: "A conta do professor selecionado não está ativa." }, { status: 400 });
      }

      const { data: assignment, error: assignmentError } = await admin
        .from("professores_disciplinas_turmas")
        .select("id")
        .eq("professor_id", teacherId)
        .eq("disciplina_turma_id", disciplineClassId)
        .maybeSingle();
      if (assignmentError || !assignment) {
        return NextResponse.json({ error: "Este professor não está atribuído a esta disciplina e turma. Atribui primeiro o professor à disciplina." }, { status: 400 });
      }

      const conflictChecks = await Promise.all([
        admin.from("horarios").select("id").eq("semana_inicio", weekStart).eq("dia_semana", day).eq("professor_id", teacherId)
          .lt("hora_inicio", end).gt("hora_fim", start),
        admin.from("horarios").select("id").eq("semana_inicio", weekStart).eq("dia_semana", day).eq("turma_id", classId)
          .lt("hora_inicio", end).gt("hora_fim", start),
        admin.from("horarios").select("id").eq("semana_inicio", weekStart).eq("dia_semana", day).eq("sala_id", roomId)
          .lt("hora_inicio", end).gt("hora_fim", start),
      ]);
      const conflictLabels = ["O professor já tem uma aula neste intervalo.", "A turma já tem uma aula neste intervalo.", "A sala já está ocupada neste intervalo."];
      for (let index = 0; index < conflictChecks.length; index += 1) {
        const check = conflictChecks[index];
        if (check.error) {
          return NextResponse.json({ error: "Não foi possível verificar os conflitos do horário." }, { status: 500 });
        }
        if ((check.data ?? []).some((item) => text(item as Row, "id") !== recordId)) {
          return NextResponse.json({ error: conflictLabels[index] }, { status: 409 });
        }
      }
    }


    if (resource === "/anos-letivos" && method !== "DELETE" && row) {
      const name = text(row, "nome").trim();
      const startDate = text(row, "data_inicio").trim();
      const endDate = text(row, "data_fim").trim();

      if (!name) {
        return NextResponse.json({ error: "Introduz o nome do ano letivo." }, { status: 400 });
      }
      if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
        return NextResponse.json({ error: "Introduz datas válidas para o início e o fim do ano letivo." }, { status: 400 });
      }
      if (endDate <= startDate) {
        return NextResponse.json({ error: "A data de fim tem de ser posterior à data de início." }, { status: 400 });
      }
    }

    if (resource === "/cursos" && method !== "DELETE" && row) {
      const nome = text(row, "nome").trim();
      const descricao = text(row, "descricao").trim();
      const estado = text(row, "estado", "Ativo");
      if (!nome) {
        return NextResponse.json({ error: "Introduz o nome do curso." }, { status: 400 });
      }
      if (nome.length > 120) {
        return NextResponse.json({ error: "O nome do curso deve ter no máximo 120 caracteres." }, { status: 400 });
      }
      if (descricao.length > 2000) {
        return NextResponse.json({ error: "A descrição do curso deve ter no máximo 2000 caracteres." }, { status: 400 });
      }
      if (estado !== "Ativo" && estado !== "Inativo") {
        return NextResponse.json({ error: "O estado do curso deve ser Ativo ou Inativo." }, { status: 400 });
      }
    }

    if (resource === "/disciplinas" && method !== "DELETE" && row) {
      const name = text(row, "nome").trim();
      const state = text(row, "estado", "Ativa");

      if (!name) {
        return NextResponse.json({ error: "Introduz o nome da disciplina." }, { status: 400 });
      }
      if (state !== "Ativa" && state !== "Inativa") {
        return NextResponse.json({ error: "O estado da disciplina deve ser Ativa ou Inativa." }, { status: 400 });
      }
    }

    if (resource === "/turmas" && method !== "DELETE" && row) {
      const name = text(row, "nome").trim();
      const yearId = text(row, "ano_letivo_id").trim();
      const schoolYear = text(row, "ano_escolar").trim();
      const courseId = text(row, "curso_id").trim();
      const capacity = Number(row.capacidade);
      const state = text(row, "estado", "Ativa");
      const teacherId = text(row, "professor_coordenador_id").trim();
      const disciplineIds = text(row, "disciplina_ids").split(",").filter(Boolean);
      const isReuse = method === "POST" && text(row, "reutilizar") === "true";
      const reuseSourceId = text(row, "reutilizar_origem_id").trim();

      if (isReuse) {
        if (!reuseSourceId) {
          return NextResponse.json({ error: "Não foi possível identificar a turma original para reutilização." }, { status: 400 });
        }
        const { data: sourceClass, error: sourceError } = await admin
          .from("turmas").select("id, ano_letivo_id").eq("id", reuseSourceId).maybeSingle();
        if (sourceError || !sourceClass) {
          return NextResponse.json({ error: "A turma original já não existe. Atualiza a página e tenta novamente." }, { status: 400 });
        }
      }

      if (!name) return NextResponse.json({ error: "Introduz o nome da turma." }, { status: 400 });
      if (!yearId) return NextResponse.json({ error: "Seleciona o ano letivo." }, { status: 400 });
      if (!schoolYear) return NextResponse.json({ error: "Introduz o ano escolar (por exemplo, 10.º ano)." }, { status: 400 });
      if (!courseId) return NextResponse.json({ error: "Seleciona o curso da turma." }, { status: 400 });
      if (disciplineIds.length === 0) return NextResponse.json({ error: "Seleciona pelo menos uma disciplina para a turma." }, { status: 400 });
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
        return NextResponse.json({ error: "A capacidade deve ser um número inteiro entre 1 e 500." }, { status: 400 });
      }
      if (state !== "Ativa" && state !== "Inativa") {
        return NextResponse.json({ error: "O estado da turma deve ser Ativa ou Inativa." }, { status: 400 });
      }

      const { data: currentClass, error: currentClassError } = method === "PATCH" && recordId
        ? await admin.from("turmas").select("ano_letivo_id, professor_coordenador_id").eq("id", recordId).maybeSingle()
        : { data: null, error: null };
      if (currentClassError || (method === "PATCH" && recordId && !currentClass)) {
        return NextResponse.json({ error: "Não foi possível confirmar a turma a editar. Atualiza a página." }, { status: 400 });
      }

      const { data: academicYear, error: yearError } = await admin
        .from("anos_letivos").select("id, ativo").eq("id", yearId).maybeSingle();
      if (yearError || !academicYear) {
        return NextResponse.json({ error: "O ano letivo selecionado não existe. Atualiza a página." }, { status: 400 });
      }
      const keepsHistoricalYear = Boolean(currentClass && text(currentClass as Row, "ano_letivo_id") === yearId);
      if (academicYear.ativo !== true && !keepsHistoricalYear && !isReuse) {
        return NextResponse.json({ error: "Só podes criar turmas no ano letivo ativo. Usa «Reutilizar» para criar uma cópia noutro ano letivo." }, { status: 400 });
      }

      if (teacherId) {
        const { data: teacher, error: teacherError } = await admin
          .from("professores").select("id, professional_status").eq("id", teacherId).maybeSingle();
        if (teacherError || !teacher) {
          return NextResponse.json({ error: "O professor coordenador selecionado não existe." }, { status: 400 });
        }
        const keepsExistingTeacher = Boolean(currentClass && text(currentClass as Row, "professor_coordenador_id") === teacherId);
        if (!keepsExistingTeacher) {
          const { data: teacherAccount, error: teacherAccountError } = await admin
            .from("users").select("status").eq("id", teacherId).maybeSingle();
          if (teacherAccountError || !teacherAccount || text(teacherAccount as Row, "status") !== "Ativo" || text(teacher as Row, "professional_status") !== "Ativo") {
            return NextResponse.json({ error: "Seleciona um professor com conta e situação profissional ativas." }, { status: 400 });
          }
        }
      }
    }

    const tableMap: Record<string, string> = {
      "/cursos": "cursos",
      "/anos-letivos": "anos_letivos",
      "/turmas": "turmas",
      "/atribuicoes": "professores_disciplinas_turmas",
      "/habilitacoes-docentes": "professores_disciplinas",
      "/disciplinas": "disciplinas",
      "/salas": "salas",
      "/horarios": "horarios",
      "/presencas": "presencas",
      "/computadores": "computadores",
      "/equipamentos": "equipamentos",
    };
    const table = tableMap[resource];
    if (!table) return NextResponse.json({ error: "Área não suportada para escrita." }, { status: 400 });

    if (resource === "/presencas" && role === "Professor" && method !== "DELETE" && row) {
      // Validar tanto a criação como a alteração: o PATCH não pode redirecionar
      // uma presença para outro horário ou para um aluno de outra turma.
      const scheduleId = text(row, "horario_id");
      const { data: schedule, error } = await admin.from("horarios").select("professor_id, turma_id").eq("id", scheduleId).maybeSingle();
      if (error || !schedule || text(schedule as Row, "professor_id") !== user.id) {
        return NextResponse.json({ error: "Só podes registar ou alterar presenças nos teus próprios horários." }, { status: 403 });
      }
      const { data: membership, error: membershipError } = await admin.from("alunos_turmas").select("id").eq("aluno_id", text(row, "aluno_id")).eq("turma_id", text(schedule as Row, "turma_id")).is("data_fim", null).maybeSingle();
      if (membershipError || !membership) {
        return NextResponse.json({ error: "O aluno não pertence a esta turma." }, { status: 403 });
      }
    }

    if (resource === "/turmas" && method !== "DELETE" && row) {
      const disciplineIds = text(row, "disciplina_ids").split(",").map((id) => id.trim()).filter(Boolean);
      const { data, error } = await admin.rpc("save_class_with_disciplines", {
        p_class_id: method === "PATCH" ? recordId || null : null,
        p_nome: text(row, "nome"),
        p_ano_letivo_id: text(row, "ano_letivo_id"),
        p_ano_escolar: text(row, "ano_escolar"),
        p_curso_id: text(row, "curso_id"),
        p_capacidade: Number(row.capacidade),
        p_estado: text(row, "estado", "Ativa"),
        p_professor_coordenador_id: text(row, "professor_coordenador_id") || null,
        p_disciplina_ids: disciplineIds,
        p_reutilizar: method === "POST" && text(row, "reutilizar") === "true",
        p_turma_origem_id: method === "POST" && text(row, "reutilizar") === "true"
          ? text(row, "reutilizar_origem_id")
          : null,
      });
      if (error) {
        const message = error.code === "23505"
          ? "Já existe uma turma com o mesmo nome, curso, ano escolar e ano letivo."
          : error.code === "23503"
            ? "O ano letivo, curso ou professor selecionado já não é válido."
            : error.message || "Não foi possível guardar a turma.";
        return NextResponse.json({ error: message }, { status: 400 });
      }
      return NextResponse.json({ ok: true, record: data });
    }

    if (method === "POST") {
      if (!row) {
        return NextResponse.json(
          { error: "Os dados enviados não são válidos para esta área." },
          { status: 400 }
        );
      }
      const { data, error } = await admin.from(table).insert(row).select("*").single();
      if (error) {
        const message = resource === "/anos-letivos"
          ? academicYearWriteError(error, method)
          : resource === "/disciplinas"
            ? disciplineWriteError(error, method)
            : resource === "/cursos"
              ? courseWriteError(error, method)
              : resource === "/turmas"
                ? classWriteError(error, method)
                : resource === "/equipamentos"
                  ? equipmentWriteError(error, method)
                  : error.message;
        return NextResponse.json({ error: message }, { status: 400 });
      }
      return NextResponse.json({ ok: true, record: data });
    }

    if (!recordId) return NextResponse.json({ error: "Falta o identificador do registo." }, { status: 400 });

    if (method === "PATCH") {
      if (!row) {
        return NextResponse.json(
          { error: "Os dados enviados não são válidos para esta área." },
          { status: 400 }
        );
      }
      const { data, error } = await admin.from(table).update(row).eq("id", recordId).select("*").maybeSingle();
      if (error) {
        const message = resource === "/anos-letivos"
          ? academicYearWriteError(error, method)
          : resource === "/disciplinas"
            ? disciplineWriteError(error, method)
            : resource === "/cursos"
              ? courseWriteError(error, method)
              : resource === "/turmas"
                ? classWriteError(error, method)
                : resource === "/equipamentos"
                  ? equipmentWriteError(error, method)
                  : error.message;
        return NextResponse.json({ error: message }, { status: 400 });
      }
      if (!data) return NextResponse.json({ error: "Registo não encontrado." }, { status: 404 });
      return NextResponse.json({ ok: true, record: data });
    }

    if (resource === "/presencas" && role === "Professor") {
      return NextResponse.json({ error: "O professor não pode eliminar presenças." }, { status: 403 });
    }

    const { error } = await admin.from(table).delete().eq("id", recordId);
    if (error) {
      const message = resource === "/anos-letivos"
        ? academicYearWriteError(error, method)
        : resource === "/disciplinas"
          ? disciplineWriteError(error, method)
          : resource === "/cursos"
            ? courseWriteError(error, method)
            : resource === "/turmas"
              ? classWriteError(error, method)
              : resource === "/equipamentos"
                ? equipmentWriteError(error, method)
                : resource === "/salas" && error.code === "23503" && (error.message || "").includes("equipamentos_sala_id_fkey")
                  ? "Não é possível eliminar esta sala enquanto existirem equipamentos associados. Transfere-os primeiro para outra sala."
                  : error.message;
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erro ao guardar dados do campus:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível guardar o registo." }, { status: 500 });
  }
}
