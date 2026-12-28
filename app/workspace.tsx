"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { downloadCsv } from "./lib/demo-data";
import { readSupabaseRecordsWithStatus, readLookupRecords, saveSupabaseRecord, deleteSupabaseRecord, updateSupabaseRecord, type SupabaseReadResult } from "./lib/supabase-data";
import { createClient } from "@/lib/supabase/client";
import { QrImage, QrScanner } from "./qr-tools";
import CampusShell from "./campus-shell";
import { campusNavigation } from "./lib/campus-navigation";
import RoomsFloorPlan from "./salas/rooms-floor-plan";
import PcEnrollmentPanel from "./computadores/pc-enrollment-panel";
import TeacherAssignmentsWorkspace from "./atribuicoes/teacher-assignments-workspace";

type Role = "Aluno" | "Professor" | "Funcionário" | "Administrador Adjunto" | "Administrador";
type RecordItem = Record<string, string>;
type InterfaceSettings = {
  theme: "system" | "light" | "dark";
  reduceMotion: boolean;
  largeTouchTargets: boolean;
};
const DEFAULT_INTERFACE_SETTINGS: InterfaceSettings = { theme: "light", reduceMotion: false, largeTouchTargets: false };
const INTERFACE_SETTINGS_KEY = "smart-campus-interface-settings";

type StudentClassOption = {
  id: string;
  nome: string;
  anoEscolar: string;
  curso: string;
  anoLetivo: string;
  capacidade: number;
  alunosAtivos: number;
  vagasDisponiveis: number;
  isCurrent: boolean;
};
type DashboardStatus = {
  loading: boolean;
  source: "supabase" | "partial" | "error";
  error: string;
  updatedAt: string | null;
};

type CampusNotification = {
  id: string;
  title: string;
  message: string;
  publishedAt: string;
  read: boolean;
};
type CampusData = {
  academicYears: RecordItem[];
  students: RecordItem[];
  teachers: RecordItem[];
  classes: RecordItem[];
  computers: RecordItem[];
  equipments: RecordItem[];
  attendance: RecordItem[];
  rooms: RecordItem[];
  timetable: RecordItem[];
  logs: RecordItem[];
};



const pageNames: Record<string, string> = {
  "/dashboard": "Painel principal",
  "/utilizadores": "Utilizadores",
  "/alunos": "Alunos",
  "/professor": "Professores",
  "/turmas": "Turmas",
  "/atribuicoes": "Atribuições docentes",
  "/habilitacoes-docentes": "Habilitações docentes",
  "/cursos": "Cursos",
  "/anos-letivos": "Anos letivos",
  "/disciplinas": "Disciplinas",
  "/presencas": "Presenças",
  "/horarios": "Horários",
  "/salas": "Salas",
  "/computadores": "Computadores",
  "/equipamentos": "Equipamentos",
  "/qr-code": "Códigos QR",
  "/relatorios": "Relatórios",
  "/logs": "Registos de atividade",
  "/configuracoes": "Configurações",
  "/ajuda": "Centro de Ajuda",
  "/perfil": "O meu perfil",
  "/aluno": "Área do aluno",
  "/funcionario": "Área do funcionário",
  "/pc": "Estação de trabalho",
};

const roleRoutes: Record<Role, string[]> = {
  Administrador: Object.keys(pageNames),
  "Administrador Adjunto": Object.keys(pageNames),
  Professor: ["/ajuda", "/dashboard", "/alunos", "/professor", "/turmas", "/disciplinas", "/presencas", "/horarios", "/salas", "/computadores", "/equipamentos", "/qr-code", "/relatorios", "/avaliacoes", "/notas", "/avisos", "/pc", "/perfil", "/configuracoes"],
  Aluno: ["/ajuda", "/aluno", "/horarios", "/presencas", "/notas", "/avaliacoes", "/avisos", "/pc", "/perfil", "/configuracoes"],
  "Funcionário": ["/ajuda", "/dashboard", "/funcionario", "/horarios", "/salas", "/computadores", "/equipamentos", "/avisos", "/pc", "/perfil", "/configuracoes"],
};

const roles: Role[] = ["Administrador", "Administrador Adjunto", "Professor", "Aluno", "Funcionário"];

const formFields: Record<string, string[]> = {
  "/anos-letivos": ["nome", "data_inicio", "data_fim", "ativo"],
  "/cursos": ["nome", "descricao", "estado"],
  "/turmas": ["nome", "ano_letivo_id", "ano_escolar", "curso_id", "capacidade", "professor_coordenador_id", "disciplina_ids", "estado"],
  "/atribuicoes": ["professor_id", "disciplina_turma_id"],
  "/habilitacoes-docentes": ["professor_id", "disciplina_id", "estado"],
  "/disciplinas": ["nome", "codigo", "descricao", "estado"],
  "/presencas": ["aluno_id", "horario_id", "data", "estado", "observacoes"],
  "/horarios": ["turma_id", "disciplina_turma_id", "professor_id", "sala_id", "dia_semana", "hora_inicio", "hora_fim", "observacoes"],
  "/salas": ["nome", "edificio", "piso", "capacidade", "tipo", "estado", "observacoes"],
  "/computadores": ["sala_id", "nome", "numero_inventario", "marca", "modelo", "numero_serie", "estado", "observacoes"],
  "/equipamentos": ["sala_id", "tipo", "nome", "numero_inventario", "marca", "modelo", "numero_serie", "estado", "observacoes"],
};

const primaryActions: Record<string, string> = {
  "/anos-letivos": "Criar ano letivo",
  "/cursos": "Criar curso",
  "/turmas": "Criar turma",
  "/atribuicoes": "Nova atribuição",
  "/habilitacoes-docentes": "Registar habilitação",
  "/disciplinas": "Nova disciplina",
  "/presencas": "Registar presença",
  "/horarios": "Novo horário",
  "/salas": "Adicionar sala",
  "/computadores": "Adicionar computador",
  "/equipamentos": "Adicionar equipamento",
};

const roleDestinations: Record<Role, string> = {
  Administrador: "/dashboard",
  "Administrador Adjunto": "/dashboard",
  Professor: "/dashboard",
  Aluno: "/aluno",
  "Funcionário": "/dashboard",
};

export default function Workspace() {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [role, setRole] = useState<Role>("Aluno");
  const [showCampusInfo, setShowCampusInfo] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profileDetails, setProfileDetails] = useState<RecordItem>({});
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<CampusNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState("");
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [recordsPath, setRecordsPath] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Todos os estados");
  const [showForm, setShowForm] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [formInitialOverride, setFormInitialOverride] = useState<RecordItem | null>(null);
  const [formTitleOverride, setFormTitleOverride] = useState("");
  const [notice, setNotice] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [pcRecords, setPcRecords] = useState<RecordItem[]>([]);
  const [period, setPeriod] = useState("Esta semana");
  const [interfaceSettings, setInterfaceSettings] = useState<InterfaceSettings>(DEFAULT_INTERFACE_SETTINGS);
  const [interfaceSettingsReady, setInterfaceSettingsReady] = useState(false);
  const [campusData, setCampusData] = useState<CampusData>({
    academicYears: [],
    students: [],
    teachers: [],
    classes: [],
    computers: [],
    equipments: [],
    attendance: [],
    rooms: [],
    timetable: [],
    logs: [],
  });

  const [dashboardStatus, setDashboardStatus] = useState<DashboardStatus>({ loading: false, source: "error", error: "", updatedAt: null });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(INTERFACE_SETTINGS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<InterfaceSettings>;
          setInterfaceSettings({
            theme: parsed.theme === "system" || parsed.theme === "light" || parsed.theme === "dark" ? parsed.theme : "light",
            reduceMotion: parsed.reduceMotion === true,
            largeTouchTargets: parsed.largeTouchTargets === true,
          });
        }
      } catch (error) {
        console.warn("Não foi possível carregar as preferências de interface.", error);
      } finally {
        setInterfaceSettingsReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!interfaceSettingsReady) return;
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      root.dataset.theme = interfaceSettings.theme === "system"
        ? media.matches ? "dark" : "light"
        : interfaceSettings.theme;
    };
    applyTheme();
    root.dataset.reduceMotion = interfaceSettings.reduceMotion ? "true" : "false";
    root.dataset.touchTargets = interfaceSettings.largeTouchTargets ? "large" : "normal";
    if (interfaceSettings.theme === "system") media.addEventListener("change", applyTheme);
    try {
      window.localStorage.setItem(INTERFACE_SETTINGS_KEY, JSON.stringify(interfaceSettings));
    } catch (error) {
      console.warn("Não foi possível guardar as preferências de interface.", error);
    }
    return () => media.removeEventListener("change", applyTheme);
  }, [interfaceSettings, interfaceSettingsReady]);

  const title = pageNames[pathname] ?? "Painel principal";
  const activeAcademicYear = campusData.academicYears.find((year) =>
    ["true", "ativo", "sim"].includes((year.ativo ?? "").toLocaleLowerCase("pt-PT"))
  );
  const dataRoutes = [
    "/alunos", "/professor", "/turmas", "/atribuicoes", "/habilitacoes-docentes", "/cursos", "/anos-letivos", "/disciplinas",
    "/presencas", "/horarios", "/salas", "/computadores", "/equipamentos", "/qr-code", "/logs",
  ];

  async function refreshWorkspaceData(currentRole: Role, route: string) {
    const pathsByRole: Record<Role, string[]> = {
      Administrador: dataRoutes,
      "Administrador Adjunto": dataRoutes,
      Professor: [
        "/anos-letivos", "/alunos", "/professor", "/turmas", "/disciplinas", "/presencas",
        "/horarios", "/salas", "/computadores", "/equipamentos", "/qr-code",
      ],
      Aluno: ["/anos-letivos", "/alunos", "/presencas", "/horarios", "/qr-code"],
      "Funcionário": ["/anos-letivos", "/horarios", "/salas", "/computadores", "/equipamentos"],
    };

    const allowed = new Set(pathsByRole[currentRole]);
    const pathsToLoad = [...new Set([...pathsByRole[currentRole], ...(dataRoutes.includes(route) ? [route] : [])])];

    if (route === "/dashboard") {
      setDashboardStatus((current) => ({ ...current, loading: true, error: "" }));
    }

    const results: [string, SupabaseReadResult][] = await Promise.all(
      pathsToLoad.map(async (path): Promise<[string, SupabaseReadResult]> => [
        path,
        allowed.has(path)
          ? await readSupabaseRecordsWithStatus(path)
          : { records: [], source: "supabase" },
      ])
    );
    const byPath = new Map<string, SupabaseReadResult>(results);
    const readableResults = results.filter(([path]) => allowed.has(path));
    const failed = readableResults.filter(([, result]) => result.source === "error");
    const successful = readableResults.some(([, result]) => result.source === "supabase");
    setDashboardStatus({
      loading: false,
      source: failed.length ? (successful ? "partial" : "error") : "supabase",
      error: failed.map(([path, result]) => `${path}: ${result.error ?? "erro de leitura"}`).join(" · "),
      updatedAt: new Date().toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }),
    });

    const snapshot: CampusData = {
      academicYears: byPath.get("/anos-letivos")?.records ?? [],
      students: byPath.get("/alunos")?.records ?? [],
      teachers: byPath.get("/professor")?.records ?? [],
      classes: byPath.get("/turmas")?.records ?? [],
      computers: byPath.get("/computadores")?.records ?? [],
      equipments: byPath.get("/equipamentos")?.records ?? [],
      attendance: byPath.get("/presencas")?.records ?? [],
      rooms: byPath.get("/salas")?.records ?? [],
      timetable: byPath.get("/horarios")?.records ?? [],
      logs: byPath.get("/logs")?.records ?? [],
    };

    setCampusData(snapshot);
    setPcRecords(snapshot.computers);
    setRecords(dataRoutes.includes(route) ? (byPath.get(route)?.records ?? []) : []);
    setRecordsPath(route);
  }

  useEffect(() => {
    let active = true;

    async function loadWorkspace() {
      setSessionReady(false);
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError || !authData.user) {
          router.replace("/login");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("users")
          .select("id, name, email, role, status, username, birth_date, phone, nif, document_type, document_number, niss, health_number, address, department, employee_position, hiring_date, contract_type, professional_status, created_at")
          .eq("id", authData.user.id)
          .maybeSingle();

        const knownRoles: Role[] = [
          "Aluno",
          "Professor",
          "Funcionário",
          "Administrador Adjunto",
          "Administrador",
        ];

        if (
          profileError ||
          !profile ||
          profile.status !== "Ativo" ||
          !knownRoles.includes(profile.role as Role)
        ) {
          await supabase.auth.signOut();
          router.replace("/login");
          return;
        }

        const currentRole = profile.role as Role;
        if (pathname !== "/pc" && !roleRoutes[currentRole].some(
          (route) => pathname === route || pathname.startsWith(route + "/")
        )) {
          router.replace(roleDestinations[currentRole]);
          return;
        }

        if (!active) return;
        setRole(currentRole);
        setProfileName(profile.name);
        setProfileEmail(profile.email);

        const roleDetails: Record<string, unknown> = {};
        if (currentRole === "Aluno") {
          const { data } = await supabase
            .from("alunos")
            .select("student_number, school_year, course, enrollment_date")
            .eq("id", profile.id)
            .maybeSingle();
          Object.assign(roleDetails, data ?? {});
        } else if (currentRole === "Professor") {
          const { data } = await supabase
            .from("professores")
            .select("professional_number, department, hiring_date, contract_type, professional_status")
            .eq("id", profile.id)
            .maybeSingle();
          Object.assign(roleDetails, data ?? {});
        } else if (currentRole === "Funcionário") {
          const { data } = await supabase
            .from("funcionarios")
            .select("employee_number, department, employee_position, hiring_date, contract_type, professional_status")
            .eq("id", profile.id)
            .maybeSingle();
          Object.assign(roleDetails, data ?? {});
        }

        const combinedProfile = { ...profile, ...roleDetails };
        setProfileDetails(Object.fromEntries(
          Object.entries(combinedProfile).map(([key, value]) => [key, value === null || value === undefined ? "" : String(value)])
        ) as RecordItem);

        if (pathname === "/configuracoes" || pathname === "/ajuda") {
          setRecords([]);
          setRecordsPath(pathname);
        } else {
          await refreshWorkspaceData(currentRole, pathname);
        }

        if (!active) return;
        setSearch("");
        setStatusFilter("Todos os estados");
        setShowForm(false);
        setEditingIndex(null);
        setSessionReady(true);
      } catch (error) {
        console.error("Erro ao carregar o espaço de trabalho:", error);
        if (active) {
          setNotice(error instanceof Error ? error.message : "Não foi possível carregar os dados do campus.");
          setSessionReady(true);
          setRecordsPath(pathname);
        }
      }
    }

    void loadWorkspace();
    return () => { active = false; };
  }, [pathname, router, supabase]);

  const visibleNavigation = campusNavigation.filter((item) => item.roles.includes(role));
  const filteredRecords = useMemo(() => {
    const query = search.toLocaleLowerCase("pt-PT").trim();
    return records.filter((record) =>
      (statusFilter === "Todos os estados" || record.estado === statusFilter) &&
      (!query || Object.entries(record).some(([key, value]) => key !== "id" && String(value).toLocaleLowerCase("pt-PT").includes(query))),
    );
  }, [records, search, statusFilter]);

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const item = Object.fromEntries(
      Array.from(form.entries()).map(([key, value]) => [key, String(value).trim()])
    ) as RecordItem;
    if (pathname === "/turmas") {
      item.disciplina_ids = form.getAll("disciplina_ids").map((value) => String(value).trim()).filter(Boolean).join(",");
    }

    const existing = editingIndex === null ? undefined : records[editingIndex];
    if (editingIndex !== null && !existing?.id) {
      setNotice("Não foi encontrado o identificador deste registo. Atualiza a página e tenta novamente.");
      return;
    }

    if (pathname === "/anos-letivos") {
      const startDate = item.data_inicio ?? "";
      const endDate = item.data_fim ?? "";
      const validDate = (value: string) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const parsed = new Date(value + "T00:00:00.000Z");
        return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
      };

      if (!item.nome?.trim()) {
        window.alert("Introduz o nome do ano letivo.");
        return;
      }
      if (!validDate(startDate) || !validDate(endDate)) {
        window.alert("Introduz datas válidas para o início e o fim do ano letivo.");
        return;
      }
      if (endDate <= startDate) {
        window.alert("A data de fim tem de ser posterior à data de início.");
        return;
      }
    }

    if (pathname === "/cursos") {
      item.nome = (item.nome ?? "").trim().replace(/\s+/g, " ");
      item.descricao = (item.descricao ?? "").trim();
      if (!item.nome) {
        window.alert("Introduz o nome do curso.");
        return;
      }
      if (item.nome.length > 120) {
        window.alert("O nome do curso deve ter no máximo 120 caracteres.");
        return;
      }
      if ((item.descricao ?? "").length > 2000) {
        window.alert("A descrição do curso deve ter no máximo 2000 caracteres.");
        return;
      }
      if (item.estado !== "Ativo" && item.estado !== "Inativo") {
        window.alert("Seleciona um estado válido para o curso.");
        return;
      }
    }

    if (pathname === "/disciplinas") {
      item.nome = (item.nome ?? "").trim();
      item.descricao = (item.descricao ?? "").trim();

      if (!item.nome) {
        window.alert("Introduz o nome da disciplina.");
        return;
      }
      if (item.estado !== "Ativa" && item.estado !== "Inativa") {
        window.alert("Seleciona um estado válido para a disciplina.");
        return;
      }
    }

    if (pathname === "/turmas") {
      item.nome = (item.nome ?? "").trim();
      item.ano_escolar = (item.ano_escolar ?? "").trim();
      item.curso_id = (item.curso_id ?? "").trim();
      item.disciplina_ids = (item.disciplina_ids ?? "").trim();

      if (!item.nome || !item.ano_letivo_id || !item.ano_escolar || !item.curso_id) {
        window.alert("Preenche o nome, o ano letivo, o ano escolar e o curso.");
        return;
      }
      if (!item.disciplina_ids) {
        window.alert("Seleciona pelo menos uma disciplina para a turma.");
        return;
      }
      const capacity = Number(item.capacidade);
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
        window.alert("A capacidade deve ser um número inteiro entre 1 e 500.");
        return;
      }
      if (item.estado !== "Ativa" && item.estado !== "Inativa") {
        window.alert("Seleciona um estado válido para a turma.");
        return;
      }
    }

    const result = await saveSupabaseRecord(pathname, item, existing?.id);
    if (!result.ok) {
      if (pathname === "/anos-letivos") window.alert(result.error ?? "Não foi possível guardar o ano letivo.");
      else setNotice(result.error ?? "Não foi possível guardar o registo.");
      return;
    }

    setShowForm(false);
    setEditingIndex(null);
    await refreshWorkspaceData(role, pathname);
    setNotice(existing ? "Registo atualizado com sucesso." : "Registo criado com sucesso.");
  }

  async function deleteRecord(index: number) {
    const item = records[index];
    if (!item?.id || !window.confirm("Pretende eliminar o registo \"" + (Object.values(item)[1] ?? Object.values(item)[0] ?? "registo") + "\"?")) return;

    const result = await deleteSupabaseRecord(pathname, item.id);
    if (!result.ok) {
      setNotice(result.error ?? "Não foi possível eliminar o registo.");
      return;
    }

    await refreshWorkspaceData(role, pathname);
    setNotice("Registo eliminado.");
  }

  async function updateAttendance(index: number, status: string) {
    const item = records[index];
    if (!item?.id) {
      setNotice("O registo de presença não tem um identificador válido.");
      return;
    }

    const result = await updateSupabaseRecord("/presencas", item.id, { ...item, estado: status });
    if (!result.ok) {
      setNotice(result.error ?? "Não foi possível atualizar a presença.");
      return;
    }

    await refreshWorkspaceData(role, pathname);
    setNotice("Presença atualizada.");
  }

  async function markPresence(scannedCode?: string) {
    const code = (scannedCode ?? qrCode).trim();
    if (!code) {
      setNotice("Introduza ou leia uma etiqueta QR.");
      return;
    }

    if (/^SALA-/i.test(code)) {
      try {
        const response = await fetch("/api/qr/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
        });
        const result = await response.json();
        if (!response.ok) {
          setNotice(result.error ?? "Não foi possível identificar a sala.");
          return;
        }
        const room = result.room;
        setQrCode("");
        setNotice(`Sala identificada: ${room.nome}${room.edificio ? ` · ${room.edificio}` : ""}${room.piso ? ` · Piso ${room.piso}` : ""} · ${room.estado}.`);
      } catch {
        setNotice("Não foi possível comunicar com o servidor para identificar a sala.");
      }
      return;
    }

    if (/^EQUIPAMENTO-/i.test(code)) {
      if (role === "Professor") {
        setNotice("Os QR de equipamentos são consultados pela gestão do campus.");
        return;
      }
      try {
        const response = await fetch("/api/qr/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
        });
        const result = await response.json();
        if (!response.ok) {
          setNotice(result.error ?? "Não foi possível identificar o equipamento.");
          return;
        }
        const item = result.equipment;
        setQrCode("");
        setNotice(`Equipamento identificado: ${item.nome} · ${item.tipo} · ${item.estado} · Sala: ${item.sala}.`);
      } catch {
        setNotice("Não foi possível comunicar com o servidor para identificar o equipamento.");
      }
      return;
    }

    // QR permanente de computador: encaminha para a página de autorização.
    // Nunca enviar este tipo de código para o endpoint de presenças.
    try {
      const scannedUrl = new URL(code, window.location.origin);
      const pcPath = scannedUrl.pathname.match(/^\/pc\/([0-9a-f-]{36})\/?$/i);
      if (pcPath && scannedUrl.origin === window.location.origin) {
        router.push(scannedUrl.pathname);
        return;
      }
    } catch {
      // Não é um URL de computador; continua a validação dos outros tipos de QR.
    }

    if (/^COMPUTADOR-/i.test(code)) {
      setNotice("Este é um QR antigo de computador. Usa o QR permanente atualizado no inventário.");
      return;
    }

    if (role !== "Aluno" && /^SC-ATTENDANCE\|/i.test(code)) {
      setNotice("Este QR temporário é para o aluno registar a presença durante a chamada. Para isso, o aluno deve lê-lo na sua área pessoal.");
      return;
    }

    try {
      const response = await fetch("/api/attendance/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const result = await response.json();
      if (!response.ok) {
        setNotice(result.error ?? "Não foi possível registar a presença.");
        return;
      }

      setQrCode("");
      await refreshWorkspaceData(role, pathname);
      setNotice(result.message ?? "Presença registada.");
    } catch {
      setNotice("Não foi possível comunicar com o servidor para registar a presença.");
    }
  }

  async function loadNotifications() {
    setNotificationsLoading(true);
    setNotificationsError("");
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar as notificações.");
      setNotifications((result.notifications ?? []) as CampusNotification[]);
    } catch (error) {
      setNotificationsError(error instanceof Error ? error.message : "Não foi possível carregar as notificações.");
    } finally {
      setNotificationsLoading(false);
    }
  }

  async function toggleNotifications() {
    const opening = !showNotifications;
    setShowNotifications(opening);
    if (opening) await loadNotifications();
  }

  async function markNotificationRead(id?: string) {
    setNotificationsError("");
    try {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar as notificações.");
      await loadNotifications();
    } catch (error) {
      setNotificationsError(error instanceof Error ? error.message : "Não foi possível atualizar as notificações.");
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (!sessionReady || recordsPath !== pathname) {
    return <main className="login-screen" aria-busy="true"><p>A carregar o espaço de trabalho...</p></main>;
  }

  return (
    <>
      <CampusShell
      title={title}
      pathname={pathname}
      role={role}
      userName={profileName}
      userEmail={profileEmail}
      navigationItems={visibleNavigation}
      extraNavigationItems={
        role === "Aluno"
          ? [{ label: "A minha área", icon: "◎", href: "/aluno" }]
          : role === "Funcionário"
            ? [{ label: "Área de serviço", icon: "⌂", href: "/funcionario" }]
            : []
      }
      searchValue={search}
      searchPlaceholder={pathname === "/logs" ? "Pesquisar atividade, utilizador ou detalhe..." : "Pesquisar..."}
      onSearchChange={setSearch}
      showCampusInfo={showCampusInfo}
      onToggleCampusInfo={() => setShowCampusInfo((open) => !open)}
      activeAcademicYear={activeAcademicYear ?? null}
      campusYearLoading={!sessionReady}
      showNotifications={showNotifications}
      notifications={notifications}
      notificationsLoading={notificationsLoading}
      notificationsError={notificationsError}
      onToggleNotifications={toggleNotifications}
      onCloseNotifications={() => setShowNotifications(false)}
      onLoadNotifications={loadNotifications}
      onMarkNotificationRead={markNotificationRead}
      onSignOut={signOut}
    >
      <div className="page-content">
          {notice && <div className={"notice " + (/não é possível|não foi possível|já tem .* associados|não pode ser eliminado/i.test(notice) ? "notice-error" : "notice-success")} role="alert"><span>{/não é possível|não foi possível|já tem .* associados|não pode ser eliminado/i.test(notice) ? "!" : "✓"}</span>{notice}<button onClick={() => setNotice("")} aria-label="Fechar">×</button></div>}
          {pathname === "/logs" ? (
            <ActivityLogsPage
              records={campusData.logs}
              academicYear={activeAcademicYear?.nome ?? ""}
              search={search}
              onClearSearch={() => setSearch("")}
              onExport={() => downloadCsv("registos-de-atividade.csv", campusData.logs)}
              onRefresh={() => refreshWorkspaceData(role, pathname)}
            />
          ) : pathname === "/dashboard" ? (
            <Dashboard role={role} profileName={profileName} period={period} setPeriod={setPeriod} campusData={campusData} status={dashboardStatus} onRefresh={() => refreshWorkspaceData(role, pathname)} />
          ) : pathname === "/perfil" ? (
            <ProfilePage profile={profileDetails} role={role} />
          ) : pathname === "/aluno" ? (
            <StudentPage name={profileName} qrCode={qrCode} setQrCode={setQrCode} onScan={markPresence} attendance={campusData.attendance} computers={campusData.computers} timetable={campusData.timetable} />
          ) : pathname === "/funcionario" ? (
            <StaffPage profileName={profileName} campusData={campusData} />
          ) : pathname === "/pc" ? (
            <PcPage />
          ) : pathname === "/relatorios" ? (
            <ReportsPage period={period} setPeriod={setPeriod} attendance={campusData.attendance} computers={pcRecords} logs={campusData.logs} academicYear={activeAcademicYear ?? null} />
          ) : pathname === "/atribuicoes" ? (
            <TeacherAssignmentsWorkspace />
          ) : pathname === "/configuracoes" ? (
            <SettingsPage settings={interfaceSettings} onChange={setInterfaceSettings} />
          ) : pathname === "/ajuda" ? (
            <HelpCenter role={role} />
          ) : (
            <>
            <DataPage
              pathname={pathname}
              title={title}
              role={role}
              activeAcademicYearName={activeAcademicYear?.nome ?? ""}
              records={filteredRecords}
              allRecords={records}
              search={search}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              onAdd={() => { setEditingIndex(null); setFormInitialOverride(null); setFormTitleOverride(""); setShowForm(true); }}
              onEdit={(index) => { setEditingIndex(index); setFormInitialOverride(null); setFormTitleOverride(""); setShowForm(true); }}
              onReuse={(record) => {
                setEditingIndex(null);
                setFormTitleOverride("Reutilizar turma noutro ano letivo");
                setFormInitialOverride({
                  ...record,
                  nome: (record.nome || record.turma || "Turma") + " (cópia)",
                  ano_letivo_id: activeAcademicYear?.id ?? "",
                  reutilizar: "true",
                  reutilizar_origem_id: record.id,
                });
                setShowForm(true);
              }}
              onDelete={deleteRecord}
              onStatus={updateAttendance}
              onScan={markPresence}
              qrCode={qrCode}
              setQrCode={setQrCode}
              onRefresh={() => refreshWorkspaceData(role, pathname)}
            />
            {pathname === "/computadores" && (role === "Administrador" || role === "Administrador Adjunto") && <PcEnrollmentPanel />}
            </>
          )}
        </div>
    </CampusShell>

      {showForm && <RecordModal
        resource={pathname}
        title={formTitleOverride || (editingIndex === null ? (primaryActions[pathname] ?? "Adicionar registo") : "Editar registo")}
        fields={(formFields[pathname] ?? ["nome", "descrição", "estado"]).filter((field) => editingIndex === null || field !== "palavra-passe")}
        initialValues={formInitialOverride ?? (editingIndex === null ? undefined : records[editingIndex])}
        onClose={() => { setShowForm(false); setEditingIndex(null); setFormInitialOverride(null); setFormTitleOverride(""); }}
        onSubmit={saveRecord}
      />}
    </>
  );
}


function HelpCenter({ role }: { role: Role }) {
  const roleGuides: Record<Role, { title: string; description: string }[]> = {
    Administrador: [
      { title: "Gestão académica", description: "Gere alunos, professores, turmas, cursos, disciplinas e anos letivos nos respetivos módulos." },
      { title: "Gestão e acompanhamento", description: "Consulta horários, presenças, salas, computadores, equipamentos, relatórios e registos de atividade." },
      { title: "Contas e permissões", description: "Usa Utilizadores para gerir contas e confirma sempre o perfil antes de alterar acessos." },
    ],
    "Administrador Adjunto": [
      { title: "Gestão académica", description: "Acompanha e gere os registos académicos disponibilizados no teu perfil." },
      { title: "Gestão pedagógica", description: "Consulta horários, presenças, atribuições docentes e informação das turmas." },
      { title: "Infraestruturas", description: "Acompanha salas, computadores e equipamentos de acordo com as permissões atribuídas." },
    ],
    Professor: [
      { title: "As minhas turmas e disciplinas", description: "Consulta as turmas e disciplinas atribuídas à tua conta." },
      { title: "Horários e presenças", description: "Consulta os horários e utiliza Presenças para registar e acompanhar as aulas." },
      { title: "Alunos", description: "Consulta a informação dos alunos das turmas a que tens acesso." },
    ],
    Aluno: [
      { title: "Área do aluno", description: "Consulta a informação académica e os avisos disponíveis na tua conta." },
      { title: "Horários", description: "Consulta os horários das tuas aulas." },
      { title: "Presenças e avaliações", description: "Acompanha as presenças, notas e avaliações disponibilizadas." },
    ],
    "Funcionário": [
      { title: "Informação do campus", description: "Consulta os módulos e registos disponibilizados pelo teu perfil." },
      { title: "Infraestruturas", description: "Acompanha salas, computadores e equipamentos." },
      { title: "Presenças e horários", description: "Consulta a informação operacional disponível no teu acesso." },
    ],
  };
  return (
    <div className="page-content help-center-page">
      <PageHeading eyebrow="APOIO E DOCUMENTAÇÃO" title="Centro de Ajuda" description="Encontra orientações rápidas para utilizar o Smart Campus." />
      <section className="surface lower-panel">
        <div className="surface-heading"><div><h2>Guia do teu perfil</h2><p>Orientações para {role.toLocaleLowerCase("pt-PT")}.</p></div></div>
        <div className="help-guide-grid">
          {roleGuides[role].map((item, index) => (
            <article className="help-guide-card" key={item.title}>
              <span className="help-guide-number">{String(index + 1).padStart(2, "0")}</span>
              <div><h3>{item.title}</h3><p>{item.description}</p></div>
            </article>
          ))}
        </div>
      </section>
      <section className="surface lower-panel">
        <div className="surface-heading"><div><h2>Perguntas frequentes</h2><p>Respostas para as dúvidas mais comuns.</p></div></div>
        <div className="help-faq-list">
          <details><summary>Não encontro uma opção no menu. O que devo fazer?</summary><p>As opções apresentadas dependem do teu perfil e das permissões atribuídas. Se consideras que te falta acesso, contacta o responsável da escola pela gestão do Smart Campus.</p></details>
          <details><summary>Como altero os meus dados ou a palavra-passe?</summary><p>Abre O meu perfil para consultar os dados da conta. Para alterar a palavra-passe, utiliza a opção de recuperação ou atualização de palavra-passe disponibilizada no acesso.</p></details>
          <details><summary>Os dados não aparecem ou parecem desatualizados. Como proceder?</summary><p>Atualiza a página e confirma se estás a consultar o ano letivo e a área corretos. Se o problema continuar, comunica-o ao responsável pelo suporte do campus.</p></details>
          <details><summary>Como termino a sessão em segurança?</summary><p>Seleciona Terminar sessão na área do teu perfil, no fundo do menu lateral.</p></details>
        </div>
      </section>
      <section className="surface lower-panel help-support-panel">
        <div><h2>Precisas de mais ajuda?</h2><p>Para problemas de acesso, permissões ou dados, contacta o responsável pelo Smart Campus na tua escola e indica o módulo e a operação em que encontraste dificuldade. Não partilhes a tua palavra-passe.</p></div>
      </section>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function activityDateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function formatActivityDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "Data indisponível";
  return new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

function ActivityLogsPage({ records, academicYear, search, onClearSearch, onExport, onRefresh }: {
  records: RecordItem[]; academicYear: string; search: string; onClearSearch: () => void; onExport: () => void; onRefresh: () => void;
}) {
  const [moduleFilter, setModuleFilter] = useState("Todos os módulos");
  const [activityFilter, setActivityFilter] = useState("Todas as atividades");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selected, setSelected] = useState<RecordItem | null>(null);
  const todayKey = activityDateKey(new Date().toISOString());
  const modules = [...new Set(records.map((record) => record.modulo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-PT"));
  const activities = [...new Set(records.map((record) => record.atividade).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-PT"));
  const todayCount = records.filter((record) => activityDateKey(record.data) === todayKey).length;
  const filtered = records.filter((record) => {
    const query = search.toLocaleLowerCase("pt-PT").trim();
    const dateKey = activityDateKey(record.data);
    const textMatches = !query || Object.values(record).some((value) => String(value).toLocaleLowerCase("pt-PT").includes(query));
    return textMatches && (moduleFilter === "Todos os módulos" || record.modulo === moduleFilter) &&
      (activityFilter === "Todas as atividades" || record.atividade === activityFilter) &&
      (!fromDate || (dateKey && dateKey >= fromDate)) && (!toDate || (dateKey && dateKey <= toDate));
  });

  useEffect(() => {
    if (!selected) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setSelected(null); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selected]);

  const details: [string, string][] = selected ? [
    ["Atividade", selected.atividade], ["Utilizador", selected.utilizador || "Sistema"],
    ["Módulo", selected.modulo], ["Destino / entidade", selected.destino],
    ["Descrição", selected.descricao], ["Data e hora (Lisboa)", formatActivityDate(selected.data)],
    ["ID do registo", selected.id], ["ID do utilizador", selected.utilizadorId],
  ].filter((item): item is [string, string] => Boolean(item[1])) : [];

  return <>
    <PageHeading eyebrow="AUDITORIA DO CAMPUS" title="Registos de atividade" description="Pesquise e consulte o histórico de ações registadas no sistema." action={<div className="page-heading-actions"><button type="button" className="button button-secondary" onClick={onRefresh}>↻ Atualizar</button><button type="button" className="button button-primary" onClick={onExport}>↓ Exportar CSV</button></div>} />
    <section className="stat-grid stat-grid-three activity-log-stats" aria-label="Resumo dos registos">
      <article className="stat-card"><div className="stat-icon violet">≡</div><div className="stat-meta">Total de registos</div><strong>{records.length}</strong><small>Histórico disponível</small></article>
      <article className="stat-card"><div className="stat-icon green">◷</div><div className="stat-meta">Atividades hoje</div><strong>{todayCount}</strong><small>Data local · Lisboa</small></article>
      <article className="stat-card"><div className="stat-icon amber">▣</div><div className="stat-meta">Ano letivo ativo</div><strong className="activity-year-value">{academicYear || "—"}</strong><small>{academicYear ? "Contexto do campus" : "Sem ano letivo ativo"}</small></article>
    </section>
    <section className="surface activity-log-filters" aria-label="Filtros dos registos">
      <label>Módulo<select className="select-control" value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)}><option>Todos os módulos</option>{modules.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Atividade<select className="select-control" value={activityFilter} onChange={(event) => setActivityFilter(event.target.value)}><option>Todas as atividades</option>{activities.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>De<input className="field-control" type="date" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} /></label>
      <label>Até<input className="field-control" type="date" value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} /></label>
      {(moduleFilter !== "Todos os módulos" || activityFilter !== "Todas as atividades" || fromDate || toDate || search) && <button type="button" className="button button-secondary activity-log-clear" onClick={() => { setModuleFilter("Todos os módulos"); setActivityFilter("Todas as atividades"); setFromDate(""); setToDate(""); onClearSearch(); }}>Limpar filtros</button>}
    </section>
    <section className="surface table-surface activity-log-table-surface">
      <div className="activity-log-table-heading"><div><h2>Histórico</h2><p>{filtered.length} de {records.length} registos</p></div><span className="activity-log-live"><i /> Mais recentes primeiro</span></div>
      <div className="table-wrap activity-log-table-wrap"><table className="data-table activity-log-table"><thead><tr><th>Atividade</th><th>Utilizador</th><th>Módulo</th><th>Data e hora</th><th><span className="sr-only">Detalhes</span></th></tr></thead><tbody>
        {filtered.map((record, index) => <tr key={record.id || `${record.data}-${index}`}>
          <td data-label="Atividade"><strong className="activity-log-action">{record.atividade || "Atividade sem nome"}</strong>{record.descricao && <span className="activity-log-description">{record.descricao}</span>}</td>
          <td data-label="Utilizador">{record.utilizador || <span className="muted">Sistema</span>}</td>
          <td data-label="Módulo"><span className="activity-log-module">{record.modulo || "Sistema"}</span></td>
          <td data-label="Data e hora"><time dateTime={record.data}>{formatActivityDate(record.data)}</time></td>
          <td data-label="Detalhes"><button type="button" className="activity-log-details-button" onClick={() => setSelected(record)} aria-label={`Ver detalhes: ${record.atividade || "atividade"}`}>Ver detalhes <span aria-hidden="true">↗</span></button></td>
        </tr>)}
      </tbody></table>
      {filtered.length === 0 && <div className="empty-state"><span>⌕</span><strong>{records.length ? "Não encontrámos resultados" : "Ainda não existem registos"}</strong><p>{records.length ? "Altere a pesquisa ou os filtros e tente novamente." : "Quando houver atividade registada, o histórico aparecerá aqui."}</p></div>}
      </div>
      {filtered.length > 0 && <div className="table-footer"><span>A mostrar <strong>{filtered.length}</strong> de <strong>{records.length}</strong> registos</span></div>}
    </section>
    {selected && <div className="modal-backdrop activity-log-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
      <section className="modal-card activity-log-modal" role="dialog" aria-modal="true" aria-labelledby="activity-log-modal-title">
        <div className="modal-heading"><div><div className="eyebrow">DETALHES DO REGISTO</div><h2 id="activity-log-modal-title">{selected.atividade || "Atividade"}</h2></div><button type="button" className="icon-button close-button" onClick={() => setSelected(null)} aria-label="Fechar detalhes">×</button></div>
        <dl className="activity-log-detail-list">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <div className="modal-footer"><button type="button" className="button button-primary" onClick={() => setSelected(null)}>Fechar</button></div>
      </section>
    </div>}
  </>;
}



function ProfilePage({ profile, role }: { profile: RecordItem; role: Role }) {
  const initials = (profile.name ?? "").split(" ").filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const personalFields: [string, string][] = [
    ["Email", "email"],
    ["Nome de utilizador", "username"],
    ["Estado da conta", "status"],
    ["Telefone", "phone"],
    ["Data de nascimento", "birth_date"],
    ["NIF", "nif"],
    ["Tipo de documento", "document_type"],
    ["Número de identificação", "document_number"],
    ["NISS", "niss"],
    ["Número de utente", "health_number"],
    ["Morada", "address"],
  ];
  const academicFields: [string, string][] = [
    ["Número de aluno", "student_number"],
    ["Ano escolar", "school_year"],
    ["Curso", "course"],
    ["Data de inscrição", "enrollment_date"],
  ];
  const professionalFields: [string, string][] = [
    ["Número profissional", role === "Funcionário" ? "employee_number" : "professional_number"],
    ["Departamento", "department"],
    ["Cargo", "employee_position"],
    ["Data de contratação", "hiring_date"],
    ["Tipo de contrato", "contract_type"],
    ["Estado profissional", "professional_status"],
  ];
  const fields = role === "Aluno" ? academicFields : role === "Professor" || role === "Funcionário" ? professionalFields : [];
  const visibleValue = (key: string) => {
    const value = profile[key];
    return value && value.trim() ? value : "Não indicado";
  };

  return <>
    <PageHeading eyebrow="CONTA PESSOAL" title="O meu perfil" description="Consulta os dados associados à tua conta do Smart Campus." />
    <section className="profile-page-hero surface">
      <div className="profile-page-avatar">{initials || "SC"}</div>
      <div className="profile-page-identity">
        <span className="profile-page-eyebrow">PERFIL DO UTILIZADOR</span>
        <h2>{profile.name || "Utilizador"}</h2>
        <p>{profile.email || "Email não disponível"}</p>
        <div className="profile-page-badges">
          <span className="profile-page-role">{role}</span>
          <span className={"profile-page-status" + (profile.status === "Ativo" ? " is-active" : "")}>{profile.status || "Estado desconhecido"}</span>
        </div>
      </div>
      <div className="profile-page-account">
        <small>MEMBRO DESDE</small>
        <strong>{profile.created_at ? new Date(profile.created_at).toLocaleDateString("pt-PT", { day: "numeric", month: "long", year: "numeric" }) : "—"}</strong>
      </div>
    </section>

    <section className="profile-detail-grid">
      <article className="surface profile-detail-card">
        <div className="surface-heading"><div><h2>Dados pessoais e de acesso</h2><p>Informação guardada na tua conta</p></div></div>
        <dl className="profile-fields">
          {personalFields.map(([label, key]) => (
            <div key={key}><dt>{label}</dt><dd>{visibleValue(key)}</dd></div>
          ))}
        </dl>
      </article>
      {fields.length > 0 && (
        <article className="surface profile-detail-card">
          <div className="surface-heading"><div><h2>{role === "Aluno" ? "Dados académicos" : "Dados profissionais"}</h2><p>Informação associada ao teu perfil</p></div></div>
          <dl className="profile-fields">
            {fields.map(([label, key]) => (
              <div key={key}><dt>{label}</dt><dd>{visibleValue(key)}</dd></div>
            ))}
          </dl>
        </article>
      )}
    </section>
  </>;
}

function Dashboard({ role, profileName, period, setPeriod, campusData, status, onRefresh }: {
  role: Role;
  profileName: string;
  period: string;
  setPeriod: (value: string) => void;
  campusData: CampusData;
  status: DashboardStatus;
  onRefresh: () => void;
}) {
  const isAdmin = role === "Administrador" || role === "Administrador Adjunto";
  return <>
    <DashboardWelcomeHero role={role} profileName={profileName} />
    {isAdmin ? <AdminDashboard period={period} setPeriod={setPeriod} campusData={campusData} status={status} onRefresh={onRefresh} /> : role === "Professor" ? <TeacherDashboard campusData={campusData} /> : role === "Aluno" ? <StudentDashboardSummary campusData={campusData} /> : <StaffPage profileName={profileName} campusData={campusData} showHeading={false} />}
  </>;
}

function getLisbonDateAndTime() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Lisbon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  const year = part("year");
  const month = part("month");
  const day = part("day");
  const hour = part("hour");
  const minute = part("minute");
  const weekday = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).getUTCDay();

  return {
    dateKey: `${year}-${month}-${day}`,
    isoWeekday: weekday === 0 ? 7 : weekday,
    hour: Number(hour),
    minuteOfDay: Number(hour) * 60 + Number(minute),
  };
}

function getUpcomingLessons(lessons: RecordItem[], limit = 5) {
  const now = getLisbonDateAndTime();

  return lessons
    .map((lesson) => {
      const dayNumber = Number(lesson.dia_semana);
      const startTime = String(lesson.hora_inicio || lesson.hora || "").split(/[–-]/)[0].trim().slice(0, 5);
      const [hours, minutes] = startTime.split(":").map(Number);
      if (
        !Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 7 ||
        !Number.isFinite(hours) || !Number.isFinite(minutes)
      ) return null;

      let daysUntil = (dayNumber - now.isoWeekday + 7) % 7;
      const startMinute = hours * 60 + minutes;
      if (daysUntil === 0 && startMinute <= now.minuteOfDay) daysUntil = 7;

      return { lesson, daysUntil, nextOccurrence: daysUntil * 1440 + startMinute };
    })
    .filter((entry): entry is { lesson: RecordItem; daysUntil: number; nextOccurrence: number } => entry !== null)
    .sort((a, b) => a.nextOccurrence - b.nextOccurrence)
    .slice(0, limit);
}

function sortAttendanceNewestFirst(attendance: RecordItem[]) {
  return [...attendance].sort((a, b) => {
    const dateA = Date.parse(a.data || "");
    const dateB = Date.parse(b.data || "");
    return (Number.isNaN(dateB) ? 0 : dateB) - (Number.isNaN(dateA) ? 0 : dateA);
  });
}

function DashboardWelcomeHero({ role, profileName }: { role: Role; profileName: string }) {
  const now = new Date();
  const weekday = now.toLocaleDateString("pt-PT", { weekday: "long", timeZone: "Europe/Lisbon" });
  const dateLabel = now.toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Lisbon",
  });
  const hour = getLisbonDateAndTime().hour;
  const greeting = hour < 12 ? "Bom dia" : hour < 19 ? "Boa tarde" : "Boa noite";
  const firstName = profileName.trim().split(" ")[0] || role;
  const isAdmin = role === "Administrador" || role === "Administrador Adjunto";
  const heroText: Record<Role, { eyebrow: string; description: string; area: string; actionTitle: string }> = {
    Administrador: { eyebrow: "RESUMO DIÁRIO DO CAMPUS", description: "Acompanhe o estado do campus e aceda rapidamente às tarefas de gestão.", area: "Painel de administração", actionTitle: "O que pretende fazer?" },
    "Administrador Adjunto": { eyebrow: "RESUMO DIÁRIO DO CAMPUS", description: "Acompanhe o estado do campus e aceda rapidamente às tarefas de gestão.", area: "Painel de administração", actionTitle: "O que pretende fazer?" },
    Professor: { eyebrow: "ÁREA DO PROFESSOR", description: "Consulte as suas turmas, horários e presenças num só lugar.", area: "Área do professor", actionTitle: "Acesso rápido às aulas" },
    Aluno: { eyebrow: "A MINHA ÁREA ESCOLAR", description: "Consulte as suas aulas, presenças e informações académicas.", area: "Área do aluno", actionTitle: "Acesso rápido" },
    "Funcionário": { eyebrow: "OPERAÇÕES DO CAMPUS", description: "Consulte as salas, os horários e os equipamentos visíveis para a sua função.", area: "Área do funcionário", actionTitle: "Tarefas frequentes" },
  };
  const shortcuts: Record<Role, { href: string; title: string; subtitle: string; icon: string; tone: string }[]> = {
    Administrador: [
      { href: "/utilizadores", title: "Utilizadores", subtitle: "Contas e acessos", icon: "♙", tone: "violet" },
      { href: "/anos-letivos", title: "Anos letivos", subtitle: "Configurar calendário", icon: "▣", tone: "blue" },
      { href: "/turmas", title: "Turmas", subtitle: "Organizar turmas", icon: "▤", tone: "amber" },
      { href: "/horarios", title: "Horários", subtitle: "Consultar aulas", icon: "◷", tone: "green" },
    ],
    "Administrador Adjunto": [
      { href: "/utilizadores", title: "Utilizadores", subtitle: "Contas e acessos", icon: "♙", tone: "violet" },
      { href: "/anos-letivos", title: "Anos letivos", subtitle: "Configurar calendário", icon: "▣", tone: "blue" },
      { href: "/turmas", title: "Turmas", subtitle: "Organizar turmas", icon: "▤", tone: "amber" },
      { href: "/horarios", title: "Horários", subtitle: "Consultar aulas", icon: "◷", tone: "green" },
    ],
    Professor: [
      { href: "/alunos", title: "Alunos", subtitle: "Consultar alunos", icon: "◎", tone: "violet" },
      { href: "/turmas", title: "Turmas", subtitle: "As minhas turmas", icon: "▤", tone: "blue" },
      { href: "/horarios", title: "Horários", subtitle: "Ver aulas", icon: "◷", tone: "amber" },
      { href: "/presencas", title: "Presenças", subtitle: "Consultar assiduidade", icon: "✓", tone: "green" },
    ],
    Aluno: [
      { href: "/horarios", title: "Horários", subtitle: "Ver as minhas aulas", icon: "◷", tone: "violet" },
      { href: "/presencas", title: "Presenças", subtitle: "Consultar assiduidade", icon: "✓", tone: "blue" },
      { href: "/qr-code", title: "Código QR", subtitle: "Registar presença", icon: "▦", tone: "amber" },
      { href: "/notas", title: "Notas", subtitle: "Consultar avaliações", icon: "▤", tone: "green" },
    ],
    "Funcionário": [
      { href: "/salas", title: "Salas", subtitle: "Ver espaços ativos", icon: "⌂", tone: "violet" },
      { href: "/computadores", title: "Computadores", subtitle: "Parque informático", icon: "▣", tone: "blue" },
      { href: "/equipamentos", title: "Equipamentos", subtitle: "Inventário do campus", icon: "▧", tone: "violet" },
      { href: "/horarios", title: "Horários", subtitle: "Consultar aulas", icon: "◷", tone: "amber" },
      { href: "/pc", title: "Estação de trabalho", subtitle: "Acesso aos PCs", icon: "⌘", tone: "green" },
    ],
  };
  const copy = heroText[role];
  const roleShortcuts = shortcuts[role];

  return (
    <section className="admin-dashboard-hero">
      <div className="admin-dashboard-hero-copy">
        <div className="eyebrow">{copy.eyebrow}</div>
        <h1>{greeting}, {firstName} <span aria-hidden="true">👋</span></h1>
        <p>{copy.description}</p>
        <div className="admin-dashboard-hero-meta">
          <span><i /> {copy.area}</span>
          <span className="admin-dashboard-date-inline">{weekday} · {dateLabel}</span>
        </div>
      </div>
      <div className="admin-dashboard-hero-tools">
        <div className="admin-dashboard-hero-tools-heading">
          <div><span>ACESSO RÁPIDO</span><strong>{copy.actionTitle}</strong></div>
          <button className="button button-secondary" onClick={() => window.print()}>↓ <span>Imprimir resumo</span></button>
        </div>
        <div className="admin-dashboard-shortcuts">
          {roleShortcuts.map((shortcut) => (
            <Link className="admin-quick-action" href={shortcut.href} key={shortcut.href}>
              <span className={"admin-quick-action-icon " + shortcut.tone}>{shortcut.icon}</span>
              <span><strong>{shortcut.title}</strong><small>{shortcut.subtitle}</small></span>
              <b aria-hidden="true">↗</b>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function AdminDashboard({ period, setPeriod, campusData, status, onRefresh }: {
  period: string;
  setPeriod: (value: string) => void;
  campusData: CampusData;
  status: DashboardStatus;
  onRefresh: () => void;
}) {
  const equipmentState = (computer: RecordItem) =>
    (computer.__estado_db || computer.estado || "").trim().toLocaleLowerCase("pt-PT");
  const computerEquipment = campusData.computers;
  const freeComputers = computerEquipment.filter((computer) =>
    ["operacional", "livre"].includes(equipmentState(computer))
  ).length;
  const computerCount = campusData.computers.length;
  const pcCounts = [
    { status: "Operacional", state: ["operacional", "livre"], tone: "green" },
    { status: "Em manutenção", state: ["em manutenção", "manutenção"], tone: "amber" },
    { status: "Avariado", state: ["avariado"], tone: "red" },
    { status: "Inativo", state: ["inativo"], tone: "slate" },
  ].map((category) => ({
    status: category.status,
    count: campusData.computers.filter((computer) => category.state.includes(equipmentState(computer))).length,
    tone: category.tone,
  }));
  const activeStudentCount = campusData.students.filter(
    (student) => (student.estado || "").trim().toLocaleLowerCase("pt-PT") === "ativo"
  ).length;
  const activeTeacherCount = campusData.teachers.filter(
    (teacher) =>
      (teacher.estado || "").trim().toLocaleLowerCase("pt-PT") === "ativo" &&
      (teacher.estado_conta || "").trim().toLocaleLowerCase("pt-PT") === "ativo"
  ).length;
  const activeClassCount = campusData.classes.filter(
    (item) => (item.estado || "").trim().toLocaleLowerCase("pt-PT") === "ativa"
  ).length;
  const stats = [
    { label: "Alunos ativos", value: String(activeStudentCount), change: "Contas ativas · Supabase", icon: "◎", color: "violet" },
    { label: "Professores ativos", value: String(activeTeacherCount), change: "Perfil e conta ativos", icon: "♧", color: "blue" },
    { label: "Turmas ativas", value: String(activeClassCount), change: "Estado da turma", icon: "▤", color: "amber" },
    { label: "PCs operacionais", value: String(freeComputers), change: "de " + computerEquipment.length + " computadores", icon: "▣", color: "green" },
  ];

  const dateKey = (date: Date) =>
    date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  const upcomingLessons = getUpcomingLessons(campusData.timetable, 4);


  const recordDateKey = (value: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? String(value).slice(0, 10) : dateKey(parsed);
  };
  const makeBucket = (start: Date, end: Date, label: string) => ({
    startKey: dateKey(start),
    endKey: dateKey(end),
    label,
  });

  let activityBuckets: { startKey: string; endKey: string; label: string }[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (period === "Esta semana") {
    // Use Monday–Sunday, matching the period definition in ReportsPage.
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    activityBuckets = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(weekStart);
      day.setDate(weekStart.getDate() + index);
      return makeBucket(day, day, day.toLocaleDateString("pt-PT", { weekday: "short" }).replace(".", ""));
    });
  } else if (period === "Este mês") {
    const year = today.getFullYear();
    const month = today.getMonth();
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0);
    let bucketStart = new Date(monthStart);

    // Group the month into calendar weeks, clipped to the days of this month.
    while (bucketStart <= monthEnd) {
      const daysFromMonday = (bucketStart.getDay() + 6) % 7;
      const calendarWeekEnd = new Date(bucketStart);
      calendarWeekEnd.setDate(bucketStart.getDate() + (6 - daysFromMonday));
      const bucketEnd = calendarWeekEnd > monthEnd ? monthEnd : calendarWeekEnd;
      activityBuckets.push(makeBucket(bucketStart, bucketEnd, bucketStart.getDate() + "–" + bucketEnd.getDate()));
      bucketStart = new Date(bucketEnd);
      bucketStart.setDate(bucketStart.getDate() + 1);
    }
  } else {
    const activeAcademicYear = campusData.academicYears.find((item) =>
      ["true", "ativo", "sim"].includes((item.ativo ?? "").toLocaleLowerCase())
    );
    const startValue = activeAcademicYear?.data_inicio;
    const endValue = activeAcademicYear?.data_fim;
    const startDate = startValue ? new Date(startValue.slice(0, 10) + "T00:00:00") : null;
    const endDate = endValue ? new Date(endValue.slice(0, 10) + "T00:00:00") : null;

    if (
      startDate && endDate &&
      !Number.isNaN(startDate.getTime()) &&
      !Number.isNaN(endDate.getTime()) &&
      startDate <= endDate
    ) {
      const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
      while (cursor <= endDate) {
        const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
        const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
        const bucketStart = monthStart < startDate ? startDate : monthStart;
        const bucketEnd = monthEnd > endDate ? endDate : monthEnd;
        const label = cursor.toLocaleDateString("pt-PT", { month: "short" }).replace(".", "");
        activityBuckets.push(makeBucket(bucketStart, bucketEnd, label));
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }
  }

  const weekActivities = activityBuckets.map((bucket) => {
    const inBucket = (value: string) => {
      const key = recordDateKey(value);
      return Boolean(key) && key >= bucket.startKey && key <= bucket.endKey;
    };
    const attendanceCount = campusData.attendance.filter((item) => inBucket(item.data)).length;
    const bucketLogs = campusData.logs.filter((item) => inBucket(item.data));
    const pcCount = bucketLogs.filter((item) => {
      const action = (item.atividade || "").toLocaleLowerCase("pt-PT");
      // Count actual PC/computer session or usage events, not inventory edits.
      return /(pc|computador)/.test(action) &&
        /(utiliza[çc][ãa]o|sess[aã]o|iniciar|iniciada|terminar|terminada)/.test(action);
    }).length;
    const qrCount = bucketLogs.filter((item) => {
      const action = (item.atividade || "").toLocaleLowerCase("pt-PT");
      return action.includes("qr") ||
        (/(leitura|scan|scaneamento)/.test(action) && /(c[oó]digo|sala)/.test(action));
    }).length;
    return { ...bucket, attendanceCount, pcCount, qrCount };
  });
  const maxActivity = Math.max(1, ...weekActivities.flatMap((item) => [item.attendanceCount, item.pcCount, item.qrCount]));
  const activityTotal = weekActivities.reduce((sum, item) => sum + item.attendanceCount + item.pcCount + item.qrCount, 0);

  return <>
    <section className={"dashboard-data-status " + (status.source === "error" || status.source === "partial" ? "has-error" : "is-connected")} role="status" aria-live="polite">
      <span className="dashboard-data-indicator" />
      <div>
        <strong>{status.loading ? "A atualizar os dados do campus…" : status.source === "supabase" ? "Dados carregados do Supabase" : status.source === "partial" ? "Dados parcialmente carregados" : "Não foi possível carregar os dados"}</strong>
        <small>{status.loading ? "A consultar os módulos do painel." : status.updatedAt ? `Última atualização às ${status.updatedAt}.` : "Verifica a configuração e as permissões de acesso à base de dados."}</small>
        {status.error && <small className="dashboard-data-error">{status.error}</small>}
      </div>
      <button className="button button-secondary dashboard-data-refresh" onClick={onRefresh} disabled={status.loading}>{status.loading ? "A atualizar..." : "↻ Atualizar"}</button>
    </section>
    <section className="stat-grid">{stats.map((stat) => <article className="stat-card" key={stat.label}><div className={"stat-icon " + stat.color}>{stat.icon}</div><div className="stat-meta">{stat.label}<span>↗</span></div><strong>{stat.value}</strong><small>{stat.change}</small></article>)}</section>
    <section className="dashboard-grid">
      <article className="surface chart-card">
        <div className="surface-heading"><div><h2>Atividade do campus</h2><p>Presenças registadas, sessões de PCs e leituras QR</p></div><select className="select-control" value={period} onChange={(event) => setPeriod(event.target.value)}><option>Esta semana</option><option>Este mês</option><option>Este período letivo</option></select></div>
        <div className="chart-legend"><span><i className="legend-dot violet-dot" />Presenças</span><span><i className="legend-dot green-dot" />Utilização de PCs</span><span><i className="legend-dot amber-dot" />Presenças por QR</span></div>
        <div className="activity-chart"><div className="chart-y"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0</span></div><div className="chart-plot"><div className="chart-grid-lines"><i /><i /><i /><i /><i /></div>
          <div className="chart-columns">{weekActivities.map((item) => <div className="chart-day" key={item.startKey} style={{ width: (100 / Math.max(1, weekActivities.length)) + "%" }}><div className="bar-group"><i className="bar bar-purple" style={{ height: (item.attendanceCount / maxActivity * 100) + "%" }} /><i className="bar bar-green" style={{ height: (item.pcCount / maxActivity * 100) + "%" }} /><i className="bar bar-amber" style={{ height: (item.qrCount / maxActivity * 100) + "%" }} /></div><small>{item.label}</small></div>)}</div>
        </div></div>
        {weekActivities.length === 0
          ? <p className="muted">Não existe um ano letivo ativo com datas válidas para apresentar este período.</p>
          : activityTotal === 0
            ? <p className="muted">Não há presenças, utilizações de PCs ou leituras QR neste período.</p>
            : null}
      </article>
      <article className="surface pc-status-card">
        <div className="surface-heading"><div><h2>Estado dos computadores</h2><p>Parque informático</p></div><Link className="text-link" href="/computadores">Ver todos ↗</Link></div>
        <div className="pc-summary">
          <div className="donut-chart" style={{ background: "conic-gradient(" + pcCounts.map((item, index) => {
            const previous = pcCounts.slice(0, index).reduce((sum, part) => sum + part.count, 0);
            const next = previous + item.count;
            const color = item.tone === "green" ? "#35a66c" : item.tone === "red" ? "#e96b70" : item.tone === "amber" ? "#e8aa44" : "#8994a7";
            const start = computerCount ? previous / computerCount * 360 : 0;
            const finish = computerCount ? next / computerCount * 360 : 360;
            return color + " " + start + "deg " + finish + "deg";
          }).join(",") + ")" }}><div><strong>{campusData.computers.length}</strong><small>computadores</small></div></div>
          <div className="pc-legend">{pcCounts.map((item) => <StatusLine key={item.status} name={item.status} count={String(item.count)} color={item.tone} />)}</div>
        </div>
        <div className="pc-footnote"><span className="live-pulse" /> Estado consultado no Supabase</div>
      </article>
      <article className="surface activity-card"><div className="surface-heading"><div><h2>Atividade recente</h2><p>Últimas ações registadas no sistema</p></div><Link className="text-link" href="/logs">Ver atividade ↗</Link></div>
        <div className="activity-list">{campusData.logs.slice(0, 4).map((item, index) => <Activity key={item.id ?? (item.data + "-" + index)} icon={item.atividade.toLocaleLowerCase().includes("presença") ? "✓" : item.atividade.toLocaleLowerCase().includes("pc") ? "▣" : "▦"} tone={index === 0 ? "green" : "violet"} title={item.atividade} detail={(item.utilizador || "Sistema") + " · " + (item.modulo || item.destino) + (item.descricao ? " · " + item.descricao : "")} time={formatActivityDate(item.data)} />)}</div>
        {campusData.logs.length === 0 && <p className="muted">Ainda não existem registos de atividade.</p>}
      </article>
      <article className="surface schedule-card"><div className="surface-heading"><div><h2>Próximas aulas</h2><p>Horários registados no campus</p></div><Link className="text-link" href="/horarios">Ver horário ↗</Link></div>
        <div className="schedule-list">{upcomingLessons.map((entry, index) => <Schedule key={entry.lesson.id ?? (entry.lesson.turma + "-" + entry.lesson.hora + "-" + index)} time={(entry.lesson.hora_inicio || entry.lesson.hora).split(/[–-]/)[0].trim()} subject={entry.lesson.disciplina} className={[entry.lesson.turma, entry.lesson.dia].filter(Boolean).join(" · ")} room={entry.lesson.sala} tone={index % 2 ? "blue" : "violet"} />)}</div>
        {upcomingLessons.length === 0 && <p className="muted">{campusData.timetable.length ? "Não há próximas aulas com dia e hora válidos." : "Não existem horários registados."}</p>}
      </article>
    </section>
  </>;
}

function StatusLine({ name, count, color }: { name: string; count: string; color: string }) {
  return <div className="status-line"><span><i className={"legend-dot " + color + "-dot"} />{name}</span><strong>{count}</strong></div>;
}
function Activity({ icon, tone, title, detail, time }: { icon: string; tone: string; title: string; detail: string; time: string }) {
  return <div className="activity-row"><span className={"activity-icon " + tone}>{icon}</span><span className="activity-copy"><strong>{title}</strong><small>{detail}</small></span><time>{time}</time></div>;
}
function Schedule({ time, subject, className, room, tone }: { time: string; subject: string; className: string; room: string; tone: string }) {
  return <div className="schedule-row"><time>{time}</time><i className={"schedule-line " + tone} /><span><strong>{subject || "Aula"}</strong><small>{className || "Turma não definida"} <b>·</b> {room || "Sala não definida"}</small></span></div>;
}


function TeacherDashboard({ campusData }: { campusData: CampusData }) {
  const activeClasses = campusData.classes.filter((item) => item.estado !== "Inativa");
  const today = getLisbonDateAndTime().dateKey;
  const todayAttendance = sortAttendanceNewestFirst(campusData.attendance.filter((item) => item.data === today));
  const upcomingLessons = getUpcomingLessons(campusData.timetable, 5);
  const recentAttendance = sortAttendanceNewestFirst(campusData.attendance).slice(0, 5);
  const present = todayAttendance.filter((item) => item.estado === "Presente" || item.estado === "Atrasado").length;
  const presenceRate = todayAttendance.length ? Math.round((present / todayAttendance.length) * 100) : null;

  return <>
    <section className="stat-grid stat-grid-three">
      <article className="stat-card"><div className="stat-icon violet">▤</div><div className="stat-meta">Turmas atribuídas</div><strong>{activeClasses.length}</strong><small>Dados das turmas acessíveis</small></article>
      <article className="stat-card"><div className="stat-icon green">✓</div><div className="stat-meta">Presenças de hoje</div><strong>{presenceRate === null ? "—" : presenceRate + "%"}</strong><small>{todayAttendance.length} registos de hoje</small></article>
      <article className="stat-card"><div className="stat-icon amber">◷</div><div className="stat-meta">Aulas no horário</div><strong>{campusData.timetable.length}</strong><small>Horários associados à conta</small></article>
    </section>
    <section className="dashboard-grid teacher-grid">
      <article className="surface"><div className="surface-heading"><div><h2>As minhas turmas</h2><p>Turmas e disciplinas atribuídas</p></div><Link className="text-link" href="/turmas">Ver turmas ↗</Link></div>
        <div className="class-cards">{activeClasses.slice(0, 4).map((item, index) => <div className={"class-card " + (index % 2 ? "blue-edge" : "violet-edge")} key={item.id ?? item.turma}><span>{item["ano escolar"] || item.turma}</span><strong>{item.turma}</strong><small>{item.curso || "Curso não definido"}</small></div>)}</div>
        {activeClasses.length === 0 && <p className="muted">Ainda não existem turmas atribuídas à tua conta.</p>}
      </article>
      <article className="surface"><div className="surface-heading"><div><h2>Agenda</h2><p>Horários atribuídos</p></div><Link className="text-link" href="/horarios">Ver horário ↗</Link></div>
        <div className="schedule-list">{upcomingLessons.map((entry, index) => <Schedule key={entry.lesson.id ?? index} time={entry.lesson.hora} subject={entry.lesson.disciplina} className={[entry.lesson.turma, entry.lesson.dia].filter(Boolean).join(" · ")} room={entry.lesson.sala} tone={index % 2 ? "blue" : "violet"} />)}</div>
        {campusData.timetable.length === 0 && <p className="muted">Não existem horários atribuídos.</p>}
      </article>
      <article className="surface attendance-card"><div className="surface-heading"><div><h2>Presenças recentes</h2><p>Registos das tuas aulas</p></div><Link className="text-link" href="/presencas">Ver presenças ↗</Link></div>
        <div className="activity-list">{recentAttendance.map((item, index) => <div className="activity-row" key={item.id ?? index}><span className="activity-copy"><strong>{item.aluno} · {item.turma}</strong><small>{item.data} · {item.disciplina}</small></span><span className={"pill " + statusTone(item.estado)}>{item.estado}</span></div>)}</div>
        {campusData.attendance.length === 0 && <p className="muted">Ainda não existem presenças para as turmas atribuídas.</p>}
      </article>
    </section>
  </>;
}

function StudentDashboardSummary({ campusData }: { campusData: CampusData }) {
  const today = getLisbonDateAndTime().dateKey;
  const todaysAttendance = sortAttendanceNewestFirst(campusData.attendance.filter((item) => item.data === today));
  const recentAttendance = sortAttendanceNewestFirst(campusData.attendance).slice(0, 5);
  const upcomingLessons = getUpcomingLessons(campusData.timetable, 5);
  const available = campusData.computers.filter((item) => item.estado === "Livre").length;

  return <>
    <section className="stat-grid stat-grid-three">
      <article className="stat-card"><div className="stat-icon violet">◷</div><div className="stat-meta">Horários disponíveis</div><strong>{campusData.timetable.length}</strong><small>Associados à tua conta</small></article>
      <article className="stat-card"><div className="stat-icon green">✓</div><div className="stat-meta">Presenças hoje</div><strong>{todaysAttendance.length}</strong><small>Registos do dia</small></article>
      <article className="stat-card"><div className="stat-icon amber">▣</div><div className="stat-meta">Equipamentos operacionais</div><strong>{available}</strong><small>Disponibilidade do campus</small></article>
    </section>
    <section className="dashboard-grid">
      <article className="surface"><div className="surface-heading"><div><h2>Próximas aulas</h2><p>Horário associado à tua conta</p></div><Link className="text-link" href="/horarios">Ver horário ↗</Link></div>
        <div className="schedule-list">{upcomingLessons.map((entry, index) => <Schedule key={entry.lesson.id ?? index} time={entry.lesson.hora} subject={entry.lesson.disciplina} className={[entry.lesson.turma, entry.lesson.dia].filter(Boolean).join(" · ")} room={entry.lesson.sala} tone={index % 2 ? "blue" : "violet"} />)}</div>
        {campusData.timetable.length === 0 && <p className="muted">Ainda não tens horários associados à conta.</p>}
      </article>
      <article className="surface"><div className="surface-heading"><div><h2>As minhas presenças</h2><p>Últimos registos</p></div><Link className="text-link" href="/presencas">Ver presenças ↗</Link></div>
        <div className="activity-list">{recentAttendance.map((item, index) => <div className="activity-row" key={item.id ?? index}><span className="activity-copy"><strong>{item.disciplina} · {item.turma}</strong><small>{item.data} · {item.sala}</small></span><span className={"pill " + statusTone(item.estado)}>{item.estado}</span></div>)}</div>
        {campusData.attendance.length === 0 && <p className="muted">Ainda não existem presenças associadas à tua conta.</p>}
      </article>
    </section>
  </>;
}


function DataPage({
  pathname,
  title,
  role,
  activeAcademicYearName,
  records,
  allRecords,
  search,
  statusFilter,
  setStatusFilter,
  onAdd,
  onEdit,
  onReuse,
  onDelete,
  onStatus,
  onScan,
  qrCode,
  setQrCode,
  onRefresh,
}: {
  pathname: string;
  title: string;
  role: Role;
  activeAcademicYearName: string;
  records: RecordItem[];
  allRecords: RecordItem[];
  search: string;
  statusFilter: string;
  setStatusFilter: (status: string) => void;
  onAdd: () => void;
  onEdit: (index: number) => void;
  onReuse: (record: RecordItem) => void;
  onDelete: (index: number) => void;
  onStatus: (index: number, status: string) => void;
  onScan: (value?: string) => void;
  qrCode: string;
  setQrCode: (value: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [studentClassTarget, setStudentClassTarget] = useState<RecordItem | null>(null);
  const [studentClassOptions, setStudentClassOptions] = useState<StudentClassOption[]>([]);
  const [studentClassSelectedId, setStudentClassSelectedId] = useState("");
  const [studentClassCurrentId, setStudentClassCurrentId] = useState("");
  const [studentClassCurrentName, setStudentClassCurrentName] = useState("");
  const [studentClassLoading, setStudentClassLoading] = useState(false);
  const [studentClassSaving, setStudentClassSaving] = useState(false);
  const [studentClassActiveYearConfigured, setStudentClassActiveYearConfigured] = useState(false);
  const [studentClassError, setStudentClassError] = useState("");
  const [studentClassFeedback, setStudentClassFeedback] = useState("");
  const [hiddenClassIds, setHiddenClassIds] = useState<string[]>([]);
  const [showHiddenClasses, setShowHiddenClasses] = useState(false);
  const [hiddenClassesReady, setHiddenClassesReady] = useState(false);
  const [hiddenClassesError, setHiddenClassesError] = useState("");
  const [scheduleView, setScheduleView] = useState<"todos" | "turma" | "professor" | "disciplina" | "sala">("todos");
  const [scheduleEntity, setScheduleEntity] = useState("");
  const [scheduleWeekStart, setScheduleWeekStart] = useState(() => {
    const today = new Date();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return monday;
  });


  useEffect(() => {
    if (pathname !== "/turmas") return;
    let cancelled = false;
    setHiddenClassesReady(false);
    setHiddenClassesError("");
    fetch("/api/entity-visibility?entity_type=turmas", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Não foi possível carregar as turmas ocultas.");
        if (!cancelled) setHiddenClassIds(Array.isArray(payload.ids) ? payload.ids.filter((id: unknown): id is string => typeof id === "string") : []);
      })
      .catch((error: unknown) => {
        if (!cancelled) setHiddenClassesError(error instanceof Error ? error.message : "Erro ao carregar a visibilidade das turmas.");
      })
      .finally(() => { if (!cancelled) setHiddenClassesReady(true); });
    return () => { cancelled = true; };
  }, [pathname]);

  const isAttendance = pathname === "/presencas";
  const canManage = role === "Administrador" || role === "Administrador Adjunto" || (role === "Professor" && pathname === "/presencas");
  const hasAction = Boolean(primaryActions[pathname]) && canManage;
  const canManageStudents = pathname === "/alunos" && (role === "Administrador" || role === "Administrador Adjunto");
  const showStudentManagementAction = canManageStudents;
  const columns = pathname === "/anos-letivos"
    ? ["nome", "data_inicio", "data_fim", "ativo"]
    : pathname === "/cursos"
      ? ["codigo", "nome", "descricao", "estado"]
      : pathname === "/turmas"
      ? ["turma", "ano letivo", "ano escolar", "curso", "disciplinas", "capacidade", "professor coordenador", "estado"]
      : pathname === "/disciplinas"
        ? ["nome", "codigo", "descricao", "estado"]
      : pathname === "/alunos"
        ? ["nome", "número", "curso", "ano escolar", "turma", "email", "estado"]
        : records.length
          ? Object.keys(records[0]).filter((column) => column !== "id" && !column.endsWith("_id") && !column.startsWith("__"))
          : (formFields[pathname] ?? ["nome", "descrição"]).filter((field) => field !== "palavra-passe" && !field.endsWith("_id"));
  const activeStudents = allRecords.filter((record) => (record.estado || "").trim().toLocaleLowerCase("pt-PT") === "ativo").length;
  const inactiveStudents = allRecords.filter((record) => (record.estado || "").trim().toLocaleLowerCase("pt-PT") === "inativo").length;
  const representedCourses = new Set(allRecords.map((record) => (record.curso || "").trim()).filter(Boolean)).size;
  const statuses = [...new Set(allRecords.map((record) => record.estado).filter(Boolean))];
  const scheduleField = scheduleView === "turma" ? "turma" : scheduleView === "professor" ? "professor" : scheduleView === "disciplina" ? "disciplina" : scheduleView === "sala" ? "sala" : "";
  const scheduleOptions = scheduleField ? [...new Set(records.map((record) => String(record[scheduleField] ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-PT")) : [];
  const visibleRecords = pathname === "/horarios" && scheduleField && scheduleEntity
    ? records.filter((record) => String(record[scheduleField] ?? "").trim() === scheduleEntity)
    : records;
  const timetableDays = [
    { code: 1, label: "Segunda-feira" },
    { code: 2, label: "Terça-feira" },
    { code: 3, label: "Quarta-feira" },
    { code: 4, label: "Quinta-feira" },
    { code: 5, label: "Sexta-feira" },
  ];
  const timetablePeriods = [
    { number: 1, start: "08:15", end: "09:15" },
    { number: 2, start: "09:15", end: "10:15" },
    { number: 3, start: "10:25", end: "11:25" },
    { number: 4, start: "11:25", end: "12:25" },
    { number: 5, start: "12:30", end: "13:30" },
    { number: 6, start: "13:35", end: "14:35" },
    { number: 7, start: "14:35", end: "15:35" },
    { number: 8, start: "15:45", end: "16:45" },
    { number: 9, start: "16:45", end: "17:45" },
    { number: 10, start: "17:50", end: "18:50" },
  ];
  const timetableWeekDates = timetableDays.map((day, index) => {
    const date = new Date(scheduleWeekStart);
    date.setDate(date.getDate() + index);
    return { ...day, date, dateLabel: new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit" }).format(date) };
  });
  const timetableWeekLabel = new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "long", year: "numeric" }).format(scheduleWeekStart)
    + " – "
    + new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(scheduleWeekStart.getFullYear(), scheduleWeekStart.getMonth(), scheduleWeekStart.getDate() + 4));
  const timetableTimeSlots = timetablePeriods;
  // A grelha é semanal: nunca reutilizar aulas de outra semana só porque
  // coincidem o dia da semana e a hora.
  const timetableSelectedWeekKey = [
    scheduleWeekStart.getFullYear(),
    String(scheduleWeekStart.getMonth() + 1).padStart(2, "0"),
    String(scheduleWeekStart.getDate()).padStart(2, "0"),
  ].join("-");
  const timetableDayCode = (record: RecordItem) => {
    const raw = String(record.dia_semana ?? "").trim();
    if (/^[1-5]$/.test(raw)) return Number(raw);
    const day = String(record.dia ?? "").trim().toLocaleLowerCase("pt-PT");
    return ({"segunda-feira":1,"segunda":1,"terça-feira":2,"terça":2,"terca-feira":2,"terca":2,"quarta-feira":3,"quarta":3,"quinta-feira":4,"quinta":4,"sexta-feira":5,"sexta":5} as Record<string, number>)[day] ?? 0;
  };
  const timetableRecordsAt = (dayCode: number, start: string) =>
    visibleRecords.filter((record) => {
      const recordStart = String(record.hora_inicio ?? record.hora ?? "").trim().slice(0, 5);
      return record.semana_inicio === timetableSelectedWeekKey
        && timetableDayCode(record) === dayCode
        && recordStart === start;
    });

  const visibleClassRecords = pathname === "/turmas"
    ? records.filter((record) => {
        if (!hiddenClassesReady || hiddenClassesError) return false;
        const isHidden = Boolean(record.id && hiddenClassIds.includes(record.id));
        return showHiddenClasses ? isHidden : !isHidden;
      })
    : records;
  const hiddenClassesCount = allRecords.filter((record) => record.id && hiddenClassIds.includes(record.id)).length;

  async function toggleClassVisibility(record: RecordItem) {
    if (!record.id) return;
    const currentlyHidden = hiddenClassIds.includes(record.id);
    const confirmed = window.confirm(
      currentlyHidden
        ? `Queres voltar a mostrar a turma ${record.turma || record.nome || ""}?`
        : `Queres ocultar a turma ${record.turma || record.nome || ""}? A turma, os alunos, os horários e o histórico não serão alterados.`
    );
    if (!confirmed) return;
    try {
      const response = await fetch(currentlyHidden
        ? `/api/entity-visibility?entity_type=turmas&entity_id=${encodeURIComponent(record.id)}`
        : "/api/entity-visibility", {
          method: currentlyHidden ? "DELETE" : "POST",
          headers: currentlyHidden ? undefined : { "Content-Type": "application/json" },
          body: currentlyHidden ? undefined : JSON.stringify({ entity_type: "turmas", entity_id: record.id }),
        });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Não foi possível atualizar a visibilidade.");
      setHiddenClassIds((current) => currentlyHidden
        ? current.filter((id) => id !== record.id)
        : [...new Set([...current, record.id])]);
      setStudentClassError("");
    } catch (error) {
      setStudentClassError(error instanceof Error ? error.message : "Não foi possível atualizar a visibilidade.");
    }
  }

  const selectedStudentClass = studentClassOptions.find((item) => item.id === studentClassSelectedId);
  const studentClassCanSave = Boolean(
    studentClassTarget?.id &&
    selectedStudentClass &&
    studentClassSelectedId !== studentClassCurrentId &&
    selectedStudentClass.vagasDisponiveis > 0 &&
    !studentClassLoading &&
    !studentClassSaving
  );

  async function openStudentClassDialog(student: RecordItem) {
    if (!student.id) {
      setStudentClassError("Não foi possível identificar o aluno. Atualiza a página e tenta novamente.");
      return;
    }

    setStudentClassTarget(student);
    setStudentClassOptions([]);
    setStudentClassSelectedId("");
    setStudentClassCurrentId("");
    setStudentClassCurrentName("");
    setStudentClassActiveYearConfigured(false);
    setStudentClassError("");
    setStudentClassFeedback("");
    setStudentClassLoading(true);

    try {
      const response = await fetch("/api/admin/student-class?studentId=" + encodeURIComponent(student.id), { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar as turmas.");

      const options = (result.classes ?? []) as StudentClassOption[];
      const currentId = String(result.currentClassId ?? "");
      setStudentClassOptions(options);
      setStudentClassCurrentId(currentId);
      setStudentClassCurrentName(String(result.currentClassName ?? ""));
      setStudentClassSelectedId(options.some((item) => item.id === currentId) ? currentId : "");
      setStudentClassActiveYearConfigured(Boolean(result.activeYearConfigured));

      if (!Boolean(result.activeYearConfigured)) {
        setStudentClassError("Ainda não existe um ano letivo ativo. Configura primeiro o ano letivo para poderes associar alunos.");
      } else if (options.length === 0) {
        setStudentClassError("Não existem turmas ativas no ano letivo atual. Cria ou ativa uma turma antes de continuar.");
      }
    } catch (error) {
      setStudentClassError(error instanceof Error ? error.message : "Não foi possível carregar as turmas.");
    } finally {
      setStudentClassLoading(false);
    }
  }

  async function saveStudentClass() {
    if (!studentClassTarget?.id || !studentClassSelectedId || !studentClassCanSave) return;

    setStudentClassSaving(true);
    setStudentClassError("");
    setStudentClassFeedback("");

    try {
      const response = await fetch("/api/admin/student-class", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: studentClassTarget.id, classId: studentClassSelectedId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível associar o aluno à turma.");

      setStudentClassCurrentId(studentClassSelectedId);
      setStudentClassCurrentName(String(result.className ?? selectedStudentClass?.nome ?? ""));
      setStudentClassFeedback(String(result.message ?? "Associação guardada com sucesso."));
      await onRefresh();
    } catch (error) {
      setStudentClassError(error instanceof Error ? error.message : "Não foi possível guardar a associação.");
    } finally {
      setStudentClassSaving(false);
    }
  }
  return <>
    <PageHeading
      eyebrow={pathname === "/alunos" ? "GESTÃO ACADÉMICA" : "GESTÃO DO CAMPUS"}
      title={title}
      description={descriptionFor(pathname, role)}
      action={
        pathname === "/alunos" && canManageStudents
          ? <Link className="button button-primary" href="/utilizadores?novo=aluno"><span>＋</span>Criar aluno</Link>
          : pathname === "/horarios" && (role === "Administrador" || role === "Administrador Adjunto")
            ? <div className="page-heading-actions"><button type="button" className="button button-primary" onClick={onAdd}><span>＋</span>Novo horário</button><Link className="button button-secondary" href="/horarios/importar">Importar do Untis</Link></div>
            : hasAction
              ? <button className="button button-primary" onClick={onAdd}><span>＋</span>{primaryActions[pathname]}</button>
              : undefined
      }
    />
    {pathname === "/salas" && (
      <RoomsFloorPlan
        rooms={records}
        canManage={role === "Administrador" || role === "Administrador Adjunto"}
        onAdd={onAdd}
        onEdit={(roomId) => {
          const index = allRecords.findIndex((room) => room.id === roomId);
          if (index >= 0) onEdit(index);
        }}
      />
    )}
    {pathname === "/alunos" && (
      <section className="stat-grid student-management-stats">
        <article className="stat-card">
          <div className="stat-icon violet">◎</div>
          <div className="stat-meta">Total de alunos</div>
          <strong>{allRecords.length}</strong>
          <small>Perfis académicos encontrados</small>
        </article>
        <article className="stat-card">
          <div className="stat-icon green">✓</div>
          <div className="stat-meta">Contas ativas</div>
          <strong>{activeStudents}</strong>
          <small>Podem iniciar sessão</small>
        </article>
        <article className="stat-card">
          <div className="stat-icon amber">Ⅱ</div>
          <div className="stat-meta">Contas inativas</div>
          <strong>{inactiveStudents}</strong>
          <small>Acesso bloqueado</small>
        </article>
        <article className="stat-card">
          <div className="stat-icon blue">▤</div>
          <div className="stat-meta">Cursos representados</div>
          <strong>{representedCourses}</strong>
          <small>Com alunos registados</small>
        </article>
      </section>
    )}
    {pathname === "/alunos" && canManageStudents && (
      <div className="notice student-management-note" role="note">
        <span>ℹ</span>
        As contas e fichas académicas são criadas e editadas em Utilizadores, para manter o Supabase Auth e o perfil do aluno sincronizados.
        <Link className="text-link" href="/utilizadores">Gerir contas ↗</Link>
      </div>
    )}
    {pathname === "/anos-letivos" && (
      <div className="notice academic-year-guidance" role="note">
        <span>ℹ</span>
        {activeAcademicYearName
          ? <>Ano letivo ativo: <strong>{activeAcademicYearName}</strong>. Só pode existir um ano ativo; ao ativar outro, o anterior será desativado automaticamente.</>
          : <>Ainda não existe um ano letivo ativo. Cria um ano letivo e marca-o como ativo antes de criares turmas.</>}
      </div>
    )}
    {pathname === "/horarios" && (
      <section className="schedule-browser" aria-label="Consultar horários por categoria">
        <div className="schedule-browser-heading"><div><strong>Consultar horários por</strong><span>Escolhe uma categoria para localizar rapidamente as aulas.</span></div></div>
        <div className="schedule-browser-tabs" role="tablist" aria-label="Categoria de horários">
          {([{value:"todos",label:"Todos os horários"},{value:"turma",label:"Por turma"},{value:"professor",label:"Por professor"},{value:"disciplina",label:"Por disciplina"},{value:"sala",label:"Por sala"}] as const).map((item) => (
            <button key={item.value} type="button" role="tab" aria-selected={scheduleView === item.value} className={scheduleView === item.value ? "schedule-browser-tab active" : "schedule-browser-tab"} onClick={() => { setScheduleView(item.value); setScheduleEntity(""); }}>{item.label}</button>
          ))}
        </div>
        {scheduleView !== "todos" && (
          <div className="schedule-browser-filter">
            <label htmlFor="schedule-entity-select">{scheduleView === "turma" ? "Selecionar turma" : scheduleView === "professor" ? "Selecionar professor" : scheduleView === "disciplina" ? "Selecionar disciplina" : "Selecionar sala"}</label>
            <select id="schedule-entity-select" className="select-control" value={scheduleEntity} onChange={(event) => setScheduleEntity(event.target.value)}>
              <option value="">Todas as opções</option>
              {scheduleOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            {scheduleEntity && <button type="button" className="button button-secondary" onClick={() => setScheduleEntity("")}>Limpar filtro</button>}
          </div>
        )}
      </section>
    )}
    {pathname === "/turmas" && hiddenClassesError && <div className="notice" role="alert"><span>!</span>{hiddenClassesError} As turmas foram ocultadas temporariamente por segurança. Atualiza a página ou tenta novamente.</div>}
    {pathname === "/turmas" && !hiddenClassesReady && <div className="notice" role="status">A validar a visibilidade das turmas…</div>}
    <div className="toolbar"><div className="result-count"><strong>{pathname === "/horarios" ? visibleRecords.length : pathname === "/turmas" ? visibleClassRecords.length : allRecords.length}</strong> registos <span>·</span> {pathname === "/anos-letivos" ? (activeAcademicYearName ? "ano letivo " + activeAcademicYearName : "sem ano letivo ativo") : activeAcademicYearName ? "ano letivo " + activeAcademicYearName : "gestão do campus"}</div><div className="toolbar-actions">{pathname === "/turmas" && canManage && <button type="button" className="button button-secondary" onClick={() => setShowHiddenClasses((value) => !value)}>{showHiddenClasses ? "← Voltar às turmas visíveis" : `Mostrar ocultas (${hiddenClassesCount})`}</button>}{statuses.length > 0 && <select className="select-control" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filtrar por estado"><option>Todos os estados</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select>}<button className="button button-secondary" onClick={() => downloadCsv(`${pathname.slice(1)}.csv`, allRecords)}>↓ Exportar CSV</button></div></div>
    {pathname === "/qr-code" ? <QrOrganizationView records={records} /> : pathname === "/horarios" ? (
      <section className="surface timetable-week-surface" aria-label="Horário semanal">
        <div className="timetable-calendar-toolbar">
          <div><strong>Semana de aulas</strong><span>{timetableWeekLabel}</span></div>
          <div className="timetable-calendar-actions">
            <button type="button" className="button button-secondary" onClick={() => setScheduleWeekStart((current) => new Date(current.getFullYear(), current.getMonth(), current.getDate() - 7))}>← Semana anterior</button>
            <button type="button" className="button button-secondary" onClick={() => { const today = new Date(); const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate()); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7)); setScheduleWeekStart(monday); }}>Esta semana</button>
            <button type="button" className="button button-secondary" onClick={() => setScheduleWeekStart((current) => new Date(current.getFullYear(), current.getMonth(), current.getDate() + 7))}>Semana seguinte →</button>
          </div>
        </div>
        <div className="timetable-week-scroll">
          <table className="timetable-week-table">
            <thead><tr><th className="timetable-time-heading">Período</th>{timetableWeekDates.map((day) => <th key={day.code} className={day.date.toDateString() === new Date().toDateString() ? "timetable-today-heading" : ""}><span>{day.label}</span><small>{day.dateLabel}</small>{day.date.toDateString() === new Date().toDateString() && <em>Hoje</em>}</th>)}</tr></thead>
            <tbody>
              {timetableTimeSlots.map((period) => {
                return <><tr key={"period-" + period.number}>
                  <th className="timetable-time-cell"><strong>Período {period.number}</strong><span>{period.start} – {period.end}</span></th>
                  {timetableDays.map((day) => <td key={day.code}>
                    <div className="timetable-day-cell">
                      {timetableRecordsAt(day.code, period.start).map((record, index) => {
                        const recordIndex = records.indexOf(record);
                        const canEditSchedule = role === "Administrador" || role === "Administrador Adjunto";
                        return (
                          <article className="timetable-lesson-card" key={String(record.id ?? "") + "-" + day.code + "-" + period.number + "-" + index}>
                            <strong>{record.disciplina || "Aula"}</strong>
                            <span className="timetable-lesson-time">{String(record.hora_inicio || period.start)} – {String(record.hora_fim || period.end)}</span>
                            <span className="timetable-lesson-class">{record.turma || "Turma por atribuir"}</span>
                            <span>{record.professor || "Professor por atribuir"}</span>
                            <span className="timetable-lesson-room">{record.sala || "Sala por atribuir"}</span>
                            {record.observacoes && <small>{record.observacoes}</small>}
                            {canEditSchedule && recordIndex >= 0 && (
                              <div className="timetable-lesson-actions">
                                <button type="button" className="button button-secondary" onClick={() => onEdit(recordIndex)}>Editar aula</button>
                                <button type="button" className="button button-secondary" onClick={() => onDelete(recordIndex)}>Eliminar</button>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </td>)}
                </tr>
                {[2, 4, 5, 7].includes(period.number) && (
                  <tr className="timetable-break-row" key={"break-" + period.number}>
                    <th scope="row">Intervalo</th>
                    <td colSpan={5}>
                      <span>{period.number === 2 || period.number === 7 ? "10 minutos" : "5 minutos"}</span>
                    </td>
                  </tr>
                )}</>;
              })}
              {visibleRecords.length === 0 && <tr><td colSpan={6}><div className="empty-state">Não existem aulas para apresentar nesta seleção.</div></td></tr>}
            </tbody>
          </table>
        </div>
        <div className="timetable-week-legend"><span><i /> Aula</span><span>Os intervalos seguem a grelha oficial. Em telemóveis, desliza horizontalmente para consultar todos os dias.</span></div>
      </section>
    ) : (
    <section className="surface table-surface"><div className="table-wrap"><table className={`data-table ${pathname === "/turmas" ? "classes-table" : ""}`}><thead><tr>{columns.map((column) => <th key={column}>{pathname === "/anos-letivos" ? ({ nome: "Ano letivo", data_inicio: "Data de início", data_fim: "Data de fim", ativo: "Estado" } as Record<string, string>)[column] ?? column : pathname === "/cursos" ? ({ codigo: "Código", nome: "Curso", descricao: "Descrição", estado: "Estado" } as Record<string, string>)[column] ?? column : pathname === "/turmas" ? ({ turma: "Turma", "ano letivo": "Ano letivo", "ano escolar": "Ano escolar", curso: "Curso", disciplinas: "Disciplinas", capacidade: "Capacidade", "professor coordenador": "Professor coordenador", estado: "Estado" } as Record<string, string>)[column] ?? column : pathname === "/disciplinas" ? ({ nome: "Nome", codigo: "Código", descricao: "Descrição", estado: "Estado" } as Record<string, string>)[column] ?? column : pathname === "/computadores" || pathname === "/equipamentos" ? ({ nome: pathname === "/computadores" ? "Computador" : "Equipamento", sala: "Sala", tipo: "Tipo", numero_inventario: "N.º de inventário", numero_serie: "N.º de série", marca: "Marca", modelo: "Modelo", estado: "Estado", observacoes: "Observações" } as Record<string, string>)[column] ?? column : column}</th>)}{isAttendance && <th>Presença</th>}{(hasAction || showStudentManagementAction) && <th>Ações</th>}</tr></thead><tbody>{(pathname === "/horarios" ? visibleRecords : pathname === "/turmas" ? visibleClassRecords : records).map((record) => { const index = allRecords.indexOf(record); return <tr key={`${Object.values(record).join("-")}-${index}`}>{columns.map((column) => <td key={column}>{pathname === "/anos-letivos" && column === "ativo" ? <span className={`pill ${record.ativo === "true" ? "pill-green" : "pill-slate"}`}>{record.ativo === "true" ? "Ativo" : "Inativo"}</span> : pathname === "/anos-letivos" && (column === "data_inicio" || column === "data_fim") ? formatAcademicDate(record[column]) : column === "código" && pathname === "/qr-code" ? <span className="qr-code-cell">{record[column]}<QrImage value={record.__qr_value || record[column]} /></span> : column === "estado" ? <span className={`pill ${statusTone(record[column])}`}>{record[column]}</span> : column === "email" ? <a className="email-link" href={`mailto:${record[column]}`}>{record[column]}</a> : column === "utilizador" && record[column] === "—" ? <span className="muted">Disponível</span> : record[column]}</td>)}{isAttendance && <td>{role === "Professor" || role === "Administrador" || role === "Administrador Adjunto" ? <select className="inline-select" aria-label={`Estado da presença de ${record.aluno}`} value={record.estado} onChange={(event) => onStatus(index, event.target.value)}><option>Presente</option><option>Atrasado</option><option>Ausente</option><option>Falta justificada</option></select> : <span className={`pill ${statusTone(record.estado)}`}>{record.estado}</span>}</td>}{(hasAction || showStudentManagementAction) && <td><div className="row-actions">{pathname === "/turmas" && canManage ? <><button className="button button-secondary" onClick={() => onEdit(index)}>Editar</button><button className="button button-secondary" onClick={() => onReuse(record)}>Reutilizar</button><button type="button" className="button button-secondary" title={showHiddenClasses ? "Voltar a mostrar turma" : "Ocultar turma"} onClick={() => toggleClassVisibility(record)}>{showHiddenClasses ? "Mostrar" : "Ocultar"}</button><button className="button button-secondary" onClick={() => onDelete(index)}>Eliminar</button></> : showStudentManagementAction ? <><button type="button" className="button button-secondary" disabled={studentClassLoading || (record.estado || "").toLocaleLowerCase("pt-PT") !== "ativo"} title={(record.estado || "").toLocaleLowerCase("pt-PT") !== "ativo" ? "Ativa a conta do aluno antes de associar uma turma." : "Associar ou transferir o aluno para uma turma"} onClick={() => void openStudentClassDialog(record)}>Associar turma</button><Link className="button button-secondary" href={`/utilizadores?editar=${encodeURIComponent(record.id)}`}>Editar ficha</Link></> : <><button className="button button-secondary" onClick={() => onEdit(index)}>Editar</button>{pathname === "/turmas" && canManage && <button className="button button-secondary" onClick={() => onReuse(record)}>Reutilizar</button>}{!(role === "Professor" && pathname === "/presencas") && <button className="button button-secondary" onClick={() => onDelete(index)}>Eliminar</button>}</>}</div></td>}</tr>; })}</tbody></table>{(pathname === "/horarios" ? visibleRecords.length : pathname === "/turmas" ? visibleClassRecords.length : records.length) === 0 && <div className="empty-state"><span>⌕</span><strong>{search || statusFilter !== "Todos os estados" ? "Não encontrámos resultados" : pathname === "/alunos" ? "Ainda não existem alunos para apresentar" : "Ainda não existem registos"}</strong><p>{search || statusFilter !== "Todos os estados" ? "Altere os filtros e tente novamente." : pathname === "/alunos" ? role === "Professor" ? "Não existem alunos nas turmas atribuídas à tua conta." : "Crie uma conta com perfil Aluno para a respetiva ficha aparecer aqui." : "Adicione o primeiro registo para começar."}</p></div>}</div><div className="table-footer"><span>A mostrar <strong>{pathname === "/horarios" ? visibleRecords.length : pathname === "/turmas" ? visibleClassRecords.length : records.length}</strong> de <strong>{allRecords.length}</strong> registos</span><div><button disabled>← Anterior</button><button className="current-page">1</button><button disabled>Seguinte →</button></div></div></section>
    )}
    {studentClassTarget && pathname === "/alunos" && (
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !studentClassSaving) setStudentClassTarget(null); }}>
        <section className="modal-card student-class-modal" role="dialog" aria-modal="true" aria-labelledby="student-class-title">
          <div className="modal-heading">
            <div>
              <div className="eyebrow">GESTÃO ACADÉMICA</div>
              <h2 id="student-class-title">Associar aluno a turma</h2>
            </div>
            <button type="button" className="icon-button close-button" onClick={() => setStudentClassTarget(null)} disabled={studentClassSaving} aria-label="Fechar">×</button>
          </div>
          <p className="modal-description">Aluno: <strong>{studentClassTarget.nome}</strong>{studentClassTarget.número ? ` · Nº ${studentClassTarget.número}` : ""}{studentClassCurrentName ? ` · Turma atual: ${studentClassCurrentName}` : ""}. A transferência termina a associação anterior e mantém o histórico.</p>
          {studentClassLoading ? (
            <div className="empty-state"><span>◌</span><strong>A carregar turmas...</strong><p>A consultar o ano letivo ativo e as vagas disponíveis.</p></div>
          ) : (
            <>
              {studentClassError && (
                <div className="notice" role="alert"><span>!</span>{studentClassError}</div>
              )}
              {studentClassFeedback && (
                <div className="notice" role="status"><span>✓</span>{studentClassFeedback}</div>
              )}
              {studentClassActiveYearConfigured && studentClassOptions.length > 0 && (
                <div className="form-grid student-class-form">
                  <label className="form-wide">
                    Turma e ano letivo
                    <select className="field-control" value={studentClassSelectedId} onChange={(event) => { setStudentClassSelectedId(event.target.value); setStudentClassError(""); setStudentClassFeedback(""); }} required>
                      <option value="">Selecionar turma...</option>
                      {studentClassOptions.map((item) => (
                        <option key={item.id} value={item.id} disabled={item.vagasDisponiveis <= 0 && item.id !== studentClassCurrentId}>
                          {item.nome} · {item.curso} · {item.anoLetivo} · {item.alunosAtivos}/{item.capacidade} alunos{item.id === studentClassCurrentId ? " · turma atual" : item.vagasDisponiveis <= 0 ? " · sem vagas" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedStudentClass && (
                    <div className="form-wide student-class-capacity">
                      <strong>{selectedStudentClass.nome}</strong>
                      <span>{selectedStudentClass.curso} · {selectedStudentClass.anoEscolar} · Ano letivo {selectedStudentClass.anoLetivo}</span>
                      <span>{selectedStudentClass.alunosAtivos} de {selectedStudentClass.capacidade} alunos · {selectedStudentClass.vagasDisponiveis} vagas disponíveis</span>
                      {studentClassSelectedId === studentClassCurrentId && <small>Este aluno já pertence a esta turma.</small>}
                      {studentClassSelectedId !== studentClassCurrentId && selectedStudentClass.vagasDisponiveis === 0 && <small>A turma atingiu a capacidade máxima.</small>}
                    </div>
                  )}
                </div>
              )}
              {!studentClassActiveYearConfigured && (
                <div className="modal-footer student-class-guidance">
                  <Link className="button button-secondary" href="/anos-letivos">Configurar ano letivo</Link>
                </div>
              )}
              {studentClassActiveYearConfigured && studentClassOptions.length === 0 && (
                <div className="modal-footer student-class-guidance">
                  <Link className="button button-secondary" href="/turmas">Gerir turmas</Link>
                </div>
              )}
            </>
          )}
          <div className="modal-footer">
            <button type="button" className="button button-secondary" onClick={() => setStudentClassTarget(null)} disabled={studentClassSaving}>Fechar</button>
            {studentClassActiveYearConfigured && studentClassOptions.length > 0 && (
              <button type="button" className="button button-primary" onClick={() => void saveStudentClass()} disabled={!studentClassCanSave}>
                {studentClassSaving ? "A guardar..." : !studentClassSelectedId ? "Selecionar turma" : studentClassSelectedId === studentClassCurrentId ? "Já associado" : "Guardar associação"}
              </button>
            )}
          </div>
        </section>
      </div>
    )}
    {pathname === "/computadores" && <>
      <section className="surface lower-panel">
        <div className="surface-heading"><div><h2>Estado físico do parque informático</h2><p>Condição dos equipamentos registados no inventário.</p></div><Link className="text-link" href="/pc">Abrir interface do PC ↗</Link></div>
        <div className="pc-state-grid">{["Operacional", "Em manutenção", "Avariado", "Inativo"].map((state) => <span className={`pc-state ${statusTone(state)}`} key={state}><i />{state}<strong>{allRecords.filter((record) => (record.__estado_db || record.estado) === state).length}</strong></span>)}</div>
      </section>
      <ComputerSessionOverview role={role} />
      {(role === "Administrador" || role === "Administrador Adjunto") && <PcDeviceManager computers={allRecords} />}
    </>}
    {pathname === "/equipamentos" && <section className="surface lower-panel"><div className="surface-heading"><div><h2>Estado dos equipamentos</h2><p>Inventário separado dos computadores</p></div></div><div className="pc-state-grid">{["Operacional", "Em manutenção", "Avariado", "Inativo"].map((state) => <span className={`pc-state ${statusTone(state)}`} key={state}><i />{state}<strong>{allRecords.filter((record) => (record.__estado_db || record.estado) === state).length}</strong></span>)}</div></section>}
    {pathname === "/qr-code" && <section className="surface lower-panel"><div className="surface-heading"><div><h2>Leitura rápida</h2><p>{role === "Professor" ? "Lê aqui os QR das salas atribuídas às tuas aulas. Para marcar presença, usa o QR temporário da chamada na área de presenças." : "Lê um QR de sala ou equipamento para consultar o respetivo registo. O QR permanente de um PC abre o fluxo de acesso ao posto."}</p></div></div><form className="scan-row" onSubmit={(event) => { event.preventDefault(); onScan(); }}><input className="field-control" value={qrCode} onChange={(event) => setQrCode(event.target.value)} placeholder={role === "Professor" ? "Código QR de uma sala das tuas aulas" : "Código QR de sala ou equipamento"} aria-label={role === "Professor" ? "Código QR de uma sala das tuas aulas" : "Código QR de sala ou equipamento"} /><button className="button button-primary">▦ Identificar QR</button><QrScanner onDetected={onScan} /></form></section>}
  </>;
}

function QrOrganizationView({ records }: { records: RecordItem[] }) {
  const [printRoomId, setPrintRoomId] = useState("");
  const roomGroups = new Map<string, { id: string; name: string; records: RecordItem[] }>();
  for (const record of records) {
    const roomId = record.sala_id || record.sala || "unassigned";
    const roomName = record.sala || "Sala não atribuída";
    const group = roomGroups.get(roomId) ?? { id: roomId, name: roomName, records: [] };
    group.records.push(record);
    roomGroups.set(roomId, group);
  }
  const groups = [...roomGroups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-PT"));
  function printRoom(id: string) {
    setPrintRoomId(id);
    window.setTimeout(() => window.print(), 100);
  }
  useEffect(() => {
    if (!printRoomId) return;
    const clearPrintSelection = () => setPrintRoomId("");
    window.addEventListener("afterprint", clearPrintSelection);
    return () => window.removeEventListener("afterprint", clearPrintSelection);
  }, [printRoomId]);
  return <div className="qr-management">
    {groups.length === 0 ? <section className="surface empty-state"><strong>Não há etiquetas QR para apresentar</strong><p>Os QR de acesso aos computadores e o inventário aparecem aqui para os perfis de gestão.</p></section> : (
      <div className="qr-room-list" aria-label="Códigos QR organizados por sala">
        {groups.map((group) => {
          const roomQr = group.records.filter((record) => record.código?.startsWith("SALA-"));
          const computerQrs = group.records.filter((record) => record.código?.startsWith("COMPUTADOR-"));
          const equipmentQrs = group.records.filter((record) => record.código?.startsWith("EQUIPAMENTO-"));
          const printing = printRoomId === group.id;
          return <details className="surface qr-room-card" data-print-target={printing ? "true" : "false"} key={group.id}>
            <summary className="qr-room-summary"><span className="qr-room-summary-copy"><span className="eyebrow">SALA</span><strong>{group.name}</strong><small>{group.records.length} {group.records.length === 1 ? "etiqueta" : "etiquetas"}</small></span><span className="qr-room-chevron" aria-hidden="true">⌄</span></summary>
            <div className="qr-room-content"><header className="qr-room-heading"><p>Etiquetas e acessos associados a esta sala.</p><button type="button" className="button button-secondary qr-print-button" onClick={() => printRoom(group.id)}>Imprimir etiquetas</button></header>
            {roomQr.length > 0 && <QrLabelGroup title="Identificação da sala" hint="Etiqueta fixa para identificar este espaço." records={roomQr} />}
            {computerQrs.length > 0 && <QrLabelGroup title="Acesso aos computadores" hint="QR permanente do posto; o acesso continua a exigir o código temporário." records={computerQrs} />}
            {equipmentQrs.length > 0 && <QrLabelGroup title="Equipamentos" hint="Etiqueta para identificar equipamentos registados nesta sala." records={equipmentQrs} />}</div>
          </details>;
        })}
      </div>
    )}
  </div>;
}
function QrLabelGroup({ title, hint, records }: { title: string; hint: string; records: RecordItem[] }) {
  return <section className="qr-label-group" aria-label={title}>
    <div className="qr-label-group-heading"><div><h3>{title}</h3><p>{hint}</p></div><span>{records.length}</span></div>
    <div className="qr-label-grid">
      {records.map((record) => <article className="qr-label-card" key={record.id || record.código}>
        <QrImage value={record.__qr_value || record.código || ""} />
        <div className="qr-label-copy"><strong>{record.destino || record.tipo}</strong><span>{record.tipo === "Computador" ? "Acesso ao PC" : record.tipo || "QR"}</span><code>{record.código}</code></div>
      </article>)}
    </div>
  </section>;
}

function formatAcademicDate(value: string) {
  if (!value) return "—";
  const parsed = new Date(value + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function descriptionFor(pathname: string, role?: Role) {
  if (pathname === "/qr-code" && role === "Professor") {
    return "Consulta os QR das salas atribuídas às tuas aulas. As presenças são iniciadas na chamada da turma.";
  }
  const descriptions: Record<string, string> = {
    "/utilizadores": "Gira contas, perfis e permissões de acesso à plataforma.",
    "/alunos": "Consulte e atualize os dados dos alunos inscritos no campus.",
    "/professor": "Professores, disciplinas atribuídas e turmas acompanhadas.",
    "/turmas": "Organize as turmas, os cursos, as disciplinas e os professores coordenadores.",
    "/atribuicoes": "Associe professores às disciplinas de cada turma para desbloquear a criação dos horários.",
    "/cursos": "Gira o catálogo de cursos partilhados por várias turmas e anos letivos.",
    "/disciplinas": "Gira as disciplinas e a respetiva distribuição letiva.",
    "/presencas": "Acompanhe e registe a assiduidade dos alunos por turma.",
    "/horarios": "Consulte e organize o horário semanal de aulas.",
    "/salas": "Gira os espaços, a capacidade e os equipamentos disponíveis.",
    "/computadores": "Gira o inventário dos computadores, o número de série, a sala e o estado de funcionamento.",
    "/equipamentos": "Gira os projetores, monitores, impressoras, quadros interativos e outros equipamentos do campus, num inventário separado dos computadores.",
    "/qr-code": "Consulte e leia os códigos QR das salas, computadores e equipamentos.",
    "/logs": "Histórico de ações e eventos registados na plataforma.",
  };
  return descriptions[pathname] ?? "Consulte e gira a informação do seu campus.";
}

function statusTone(status: string) {
  if (["Presente", "Ativo", "Ativa", "Livre", "Disponível", "Operacional"].includes(status)) return "pill-green";
  if (["Atrasado", "Reservado", "Ocupada", "Em manutenção"].includes(status)) return "pill-amber";
  if (["Ausente", "Inativo", "Inativa", "Ocupado", "Avariado"].includes(status)) return "pill-red";
  return "pill-slate";
}

function RecordModal({ title, resource, fields, initialValues, onClose, onSubmit }: { title: string; resource: string; fields: string[]; initialValues?: RecordItem; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={"modal-card" + (resource === "/cursos" ? " course-modal" : "") + (resource === "/equipamentos" || resource === "/computadores" ? " equipment-modal" : "")} role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div className={resource === "/cursos" ? "course-modal-title" : ""}>{resource === "/cursos" && <span className="course-modal-icon" aria-hidden="true">▦</span>}{(resource === "/equipamentos" || resource === "/computadores") && <span className="equipment-modal-icon" aria-hidden="true">{resource === "/computadores" ? "▣" : "▤"}</span>}<div><div className="eyebrow">{resource === "/cursos" ? "CURSOS" : resource === "/equipamentos" || resource === "/computadores" ? "INVENTÁRIO DO CAMPUS" : "SMART CAMPUS"}</div><h2 id="modal-title">{title}</h2>{resource === "/cursos" && <p className="course-modal-subtitle">Preencha os dados do curso.</p>}</div></div><button type="button" className="icon-button close-button" onClick={onClose} aria-label="Fechar">×</button></div><p className="modal-description">{resource === "/cursos" ? "Indique o nome do curso, o estado e, se necessário, uma descrição." : resource === "/equipamentos" ? "Regista o equipamento e associa-o à sala onde está instalado." : resource === "/computadores" ? "Identifica o computador e associa-o à sala correspondente." : "Preencha os dados abaixo. Os campos assinalados são obrigatórios."}</p><form className={resource === "/equipamentos" || resource === "/computadores" ? "equipment-modal-form" : ""} onSubmit={onSubmit}>{resource === "/turmas" && initialValues?.reutilizar === "true" && <><input type="hidden" name="reutilizar" value="true" /><input type="hidden" name="reutilizar_origem_id" value={initialValues.reutilizar_origem_id ?? ""} /></>}<div className="form-grid">{(resource === "/cursos" ? ["nome", "estado", "descricao"] : fields).map((field) => <label className={field === "encarregado de educação" || field === "equipamentos" || field === "observacoes" || field === "disciplina_ids" || (resource === "/cursos" && field === "descricao") ? "form-wide" : ""} key={field}>{resource === "/anos-letivos"
  ? ({ nome: "Nome do ano letivo", data_inicio: "Data de início", data_fim: "Data de fim", ativo: "Estado" } as Record<string, string>)[field] ?? field
  : resource === "/cursos"
    ? ({ nome: "Nome do curso", descricao: "Descrição (opcional)", estado: "Estado" } as Record<string, string>)[field] ?? field
    : resource === "/disciplinas"
      ? ({ nome: "Nome", codigo: "Código (automático)", descricao: "Descrição", estado: "Estado" } as Record<string, string>)[field] ?? field
      : resource === "/computadores"
        ? ({ nome: "Nome do computador", sala_id: "Sala", numero_inventario: "Número de inventário", marca: "Marca", modelo: "Modelo", numero_serie: "Número de série", estado: "Estado", observacoes: "Observações" } as Record<string, string>)[field] ?? field.replaceAll("_", " ")
        : resource === "/equipamentos"
          ? ({ nome: "Nome do equipamento", sala_id: "Sala", tipo: "Tipo de equipamento", numero_inventario: "Número de inventário", marca: "Marca", modelo: "Modelo", numero_serie: "Número de série", estado: "Estado", observacoes: "Observações" } as Record<string, string>)[field] ?? field.replaceAll("_", " ")
          : resource === "/atribuicoes"
        ? ({ professor_id: "Professor", disciplina_turma_id: "Disciplina e turma" } as Record<string, string>)[field] ?? field
        : resource === "/habilitacoes-docentes"
          ? ({ professor_id: "Professor", disciplina_id: "Disciplina", estado: "Estado da habilitação" } as Record<string, string>)[field] ?? field.replaceAll("_", " ")
          : resource === "/horarios"
        ? ({ turma_id: "Turma", disciplina_turma_id: "Disciplina da turma", professor_id: "Professor", sala_id: "Sala", dia_semana: "Dia da semana", hora_inicio: "Hora de início", hora_fim: "Hora de fim", observacoes: "Observações" } as Record<string, string>)[field] ?? field.replaceAll("_", " ")
      : resource === "/turmas"
        ? ({ nome: "Nome da turma", ano_letivo_id: "Ano letivo", ano_escolar: "Ano escolar", curso_id: "Curso", capacidade: "Capacidade máxima", professor_coordenador_id: "Professor coordenador (opcional)", disciplina_ids: "Disciplinas da turma", estado: "Estado" } as Record<string, string>)[field] ?? field
        : field.replaceAll("_", " ")}<FormInput resource={resource} field={field} initialValue={initialValues?.[field]} /></label>)}</div><div className="modal-footer"><button type="button" className="button button-secondary" onClick={onClose}>Cancelar</button><button type="submit" className="button button-primary">{resource === "/cursos" ? "Guardar curso" : resource === "/equipamentos" ? "Guardar equipamento" : resource === "/computadores" ? "Guardar computador" : "Guardar registo"}</button></div></form></section></div>;
}


function FormInput({ resource, field, initialValue }: { resource: string; field: string; initialValue?: string }) {
  const lookupFields: Record<string, string> = {
    ano_letivo_id: "anos_letivos",
    curso_id: "cursos",
    disciplina_ids: "disciplinas",
    professor_coordenador_id: "professores",
    sala_id: "salas",
    turma_id: "turmas",
    disciplina_turma_id: "disciplinas_turmas",
    professor_id: "professores",
    disciplina_id: "disciplinas",
    aluno_id: "alunos",
    horario_id: "horarios",
  };
  const lookupKey = lookupFields[field] ?? "";
  const [options, setOptions] = useState<RecordItem[]>([]);
  const [selectedLookupId, setSelectedLookupId] = useState(initialValue ?? "");
  const [selectedLookupIds, setSelectedLookupIds] = useState<string[]>(initialValue ? initialValue.split(",").filter(Boolean) : []);

  useEffect(() => {
    let active = true;
    if (!lookupKey) {
      return () => { active = false; };
    }
    void readLookupRecords(lookupKey).then((loaded) => {
      if (active) {
        setOptions(loaded);
        if (resource === "/turmas" && field === "ano_letivo_id") {
          setSelectedLookupId((current) => current || loaded.find((option) => option.label.includes("(ativo)"))?.id || "");
        }
      }
    });
    return () => { active = false; };
  }, [lookupKey, resource, field]);

  const optionalFields = [
    "observacoes", "equipamentos", "encarregado de educação",
    "contacto", "palavra-passe", "departamento", "piso",
    "marca", "modelo", "numero_serie", "numero_inventario",
    "descricao", "descrição", "codigo", "código",
    "professor_coordenador_id",
  ];
  const common = {
    className: "field-control",
    required: !optionalFields.includes(field),
    name: field,
    defaultValue: initialValue ?? (resource === "/disciplinas" && field === "estado" ? "Ativa" : resource === "/cursos" && field === "estado" ? "Ativo" : resource === "/turmas" && field === "estado" ? "Ativa" : resource === "/habilitacoes-docentes" && field === "estado" ? "Ativo" : resource === "/turmas" && field === "capacidade" ? "30" : ""),
  };

  if (lookupKey) {
    if (resource === "/turmas" && field === "disciplina_ids") {
      const activeOptions = options.filter((option) => !option.label.includes("(inativa)"));
      const selectedCount = selectedLookupIds.filter((id) => activeOptions.some((option) => option.id === id)).length;
      return <div className="multi-lookup-field">
        <div className="discipline-checkbox-list" role="group" aria-label="Disciplinas da turma">
          {activeOptions.length ? activeOptions.map((option) => {
            const checked = selectedLookupIds.includes(option.id);
            return <label className={"discipline-checkbox-option" + (checked ? " is-selected" : "")} key={option.id}>
              <input
                type="checkbox"
                name={field}
                value={option.id}
                checked={checked}
                onChange={(event) => {
                  setSelectedLookupIds((current) =>
                    event.target.checked
                      ? current.includes(option.id) ? current : [...current, option.id]
                      : current.filter((id) => id !== option.id)
                  );
                }}
              />
              <span className="discipline-checkbox-mark" aria-hidden="true">{checked ? "✓" : ""}</span>
              <span className="discipline-checkbox-copy">
                <strong>{option.label.split(" · ")[0]}</strong>
                <small>{option.label.split(" · ").slice(1).join(" · ").replace(" (inativa)", "")}</small>
              </span>
            </label>;
          }) : <p className="discipline-checkbox-empty">Não existem disciplinas ativas. Cria ou ativa disciplinas antes de configurar a turma.</p>}
        </div>
        <small>{selectedCount === 0 ? "Seleciona uma ou mais disciplinas para esta turma." : selectedCount === 1 ? "1 disciplina selecionada." : String(selectedCount) + " disciplinas selecionadas."}</small>
      </div>;
    }
    if (resource === "/turmas" && field === "curso_id") {
      const courseOptions = initialValue ? options : options.filter((option) => !option.label.includes("(inativo)"));
      return <select className="field-control" required name={field} value={selectedLookupId} onChange={(event) => setSelectedLookupId(event.target.value)}>
        <option value="">Selecionar curso...</option>
        {courseOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>;
    }
    if (resource === "/turmas" && field === "ano_letivo_id") {
      const yearOptions = initialValue ? options : options.filter((option) => option.label.includes("(ativo)"));
      return <select
        className="field-control"
        required
        name={field}
        value={selectedLookupId}
        onChange={(event) => setSelectedLookupId(event.target.value)}
      >
        <option value="">Selecionar ano letivo...</option>
        {yearOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>;
    }
    const renderedOptions = resource === "/turmas" && field === "professor_coordenador_id" && !initialValue
      ? options.filter((option) => !option.label.includes("(inativo)"))
      : resource === "/habilitacoes-docentes" && field === "professor_id"
        ? options.filter((option) => !option.label.includes("(inativo)"))
        : resource === "/habilitacoes-docentes" && field === "disciplina_id"
          ? options.filter((option) => !option.label.includes("(inativa)"))
          : options;
    return <select
      className="field-control"
      required={!optionalFields.includes(field)}
      name={field}
      value={selectedLookupId}
      onChange={(event) => setSelectedLookupId(event.target.value)}
    >
      <option value="">Selecionar...</option>
      {renderedOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>;
  }

  if (field === "ativo") {
    return <select {...common}><option value="true">Ativo</option><option value="false">Inativo</option></select>;
  }


  if (resource === "/horarios" && field === "dia_semana") {
    const days = [{ value: "1", label: "Segunda-feira" }, { value: "2", label: "Terça-feira" }, { value: "3", label: "Quarta-feira" }, { value: "4", label: "Quinta-feira" }, { value: "5", label: "Sexta-feira" }];
    return <select {...common}><option value="">Selecionar dia...</option>{days.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}</select>;
  }

  if (field === "estado") {
    const optionsByResource: Record<string, string[]> = {
      "/turmas": ["Ativa", "Inativa"],
      "/cursos": ["Ativo", "Inativo"],
      "/disciplinas": ["Ativa", "Inativa"],
      "/salas": ["Ativa", "Inativa", "Em manutenção"],
      "/presencas": ["Presente", "Atrasado", "Ausente", "Falta justificada"],
      "/computadores": ["Livre", "Manutenção", "Avariado", "Inativo"],
      "/equipamentos": ["Operacional", "Em manutenção", "Avariado", "Inativo"],
    };
    const choices = optionsByResource[resource] ?? ["Ativo", "Inativo"];
    return <select {...common}><option value="">Selecionar...</option>{choices.map((option) => <option key={option}>{option}</option>)}</select>;
  }

  if (field === "tipo") {
    const choices = resource === "/salas"
      ? ["Sala de aula", "Laboratório", "Sala de informática", "Sala de reuniões", "Outro"]
      : resource === "/equipamentos" ? ["Projetor", "Monitor", "Impressora", "Quadro interativo", "Outro"] : ["Computador", "Projetor", "Monitor", "Impressora", "Quadro interativo", "Outro"];
    return <select {...common}><option value="">Selecionar...</option>{choices.map((option) => <option key={option}>{option}</option>)}</select>;
  }

  if (field === "codigo" && resource === "/disciplinas") {
    return <input {...common} readOnly aria-readonly="true" className="field-control readonly-field" placeholder="Gerado automaticamente ao guardar" />;
  }
  if (field === "descricao" && resource === "/disciplinas") {
    return <textarea {...common} rows={5} maxLength={2000} placeholder="Escreva a descrição da disciplina" />;
  }
  if (field === "nome" && resource === "/turmas") return <input {...common} maxLength={100} placeholder="Ex.: 12.º A" />;
  if (field === "ano_escolar" && resource === "/turmas") return <input {...common} maxLength={40} placeholder="Ex.: 12.º ano" />;
  if (field === "nome" && resource === "/cursos") return <input {...common} maxLength={120} placeholder="Ex.: Informática de Gestão" />;
  if (field === "descricao" && resource === "/cursos") return <textarea {...common} rows={4} maxLength={2000} placeholder="Descreve o curso, a área de formação e os objetivos (opcional)" />;
  if (field === "capacidade" && resource === "/turmas") return <input {...common} type="number" min={1} max={500} step={1} />;
  if (field === "email") return <input {...common} type="email" placeholder="nome@escola.pt" />;
  if (field.toLowerCase().includes("data")) return <input {...common} type="date" />;
  if (["hora", "hora de início", "hora de fim", "hora_inicio", "hora_fim"].includes(field)) return <input {...common} type="time" />;
  if (field === "capacidade" || field === "carga_horaria_semanal") return <input {...common} type="number" min={1} />;
  if (field === "palavra-passe") return <input {...common} type="password" minLength={8} autoComplete="new-password" placeholder="Mínimo de 8 caracteres" />;
  return <input {...common} placeholder={"Introduza " + field.replaceAll("_", " ")} />;
}






function ComputerSessionOverview({ role }: { role: Role }) {
  const [records, setRecords] = useState<Array<{
    id: string; name: string; room: string; inventoryNumber: string;
    physicalState: string; availability: string; userName: string | null; startedAt: string | null;
  }>>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const showUserName = role === "Administrador" || role === "Administrador Adjunto";

  async function loadOverview() {
    setError("");
    try {
      const response = await fetch("/api/pc/overview", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar a disponibilidade.");
      setRecords(result.records ?? []);
      setTotals(result.totals ?? {});
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível atualizar a disponibilidade.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void loadOverview(); }, 0);
    const interval = window.setInterval(() => void loadOverview(), 30000);
    return () => { window.clearTimeout(initialLoad); window.clearInterval(interval); };
  }, []);

  return (
    <section className="surface lower-panel pc-live-overview">
      <div className="surface-heading">
        <div><h2>Disponibilidade em tempo real</h2><p>Livre e ocupado são calculados pelas sessões ativas, não pelo estado físico.</p></div>
        <button type="button" className="button button-secondary" onClick={() => void loadOverview()} disabled={loading}>Atualizar</button>
      </div>
      <div className="pc-state-grid">{["Livre", "Ocupado", "Em manutenção", "Avariado", "Inativo"].map((state) => (
        <span className={"pc-state " + statusTone(state)} key={state}><i />{state}<strong>{totals[state] ?? 0}</strong></span>
      ))}</div>
      {error && <p className="student-pc-error" role="alert">{error}</p>}
      <div className="pc-live-list">
        {records.map((record) => (
          <div className="pc-live-row" key={record.id}>
            <span className="pc-live-name"><strong>{record.name}</strong><small>{record.room}{record.inventoryNumber ? " · " + record.inventoryNumber : ""}</small></span>
            {record.availability === "Ocupado" && <span className="pc-live-student">{showUserName ? record.userName : "Em utilização"}</span>}
            <span className={"pill " + statusTone(record.availability)}>{record.availability}</span>
          </div>
        ))}
        {!loading && records.length === 0 && <p className="muted">Ainda não existem computadores registados.</p>}
      </div>
      <small className="student-pc-privacy">A disponibilidade atualiza automaticamente a cada 30 segundos. Uma sessão sem comunicação há mais de 2 minutos é terminada por segurança.</small>
    </section>
  );
}

function PcDeviceManager({ computers }: { computers: RecordItem[] }) {
  const [devices, setDevices] = useState<Array<{
    id: string; computerId: string; computerName: string; inventoryNumber: string;
    state: string; lastSeenAt: string | null; revokedAt: string | null; connected: boolean;
  }>>([]);
  const [selectedComputerId, setSelectedComputerId] = useState("");
  const [provisionedToken, setProvisionedToken] = useState<{ computerName: string; token: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function loadDevices() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/pc/devices", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível consultar as ligações.");
      setDevices(result.devices ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível consultar as ligações.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadDevices(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function prepareDevice() {
    if (!selectedComputerId) return;
    setSaving(true);
    setError("");
    setFeedback("");
    setProvisionedToken(null);
    try {
      const response = await fetch("/api/pc/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ computerId: selectedComputerId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível preparar o computador.");
      setProvisionedToken({ computerName: result.computerName, token: result.token });
      setFeedback("Credencial criada. Copia-a agora: não voltará a ser apresentada.");
      await loadDevices();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível preparar o computador.");
    } finally {
      setSaving(false);
    }
  }

  async function revokeDevice(computerId: string) {
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/pc/devices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ computerId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível revogar a ligação.");
      setFeedback("Ligação revogada.");
      setProvisionedToken(null);
      await loadDevices();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível revogar a ligação.");
    } finally {
      setSaving(false);
    }
  }

  async function copyToken() {
    if (!provisionedToken) return;
    try {
      await navigator.clipboard.writeText(provisionedToken.token);
      setFeedback("Token copiado. Guarda-o na configuração do PC Agent.");
    } catch {
      setFeedback("Não foi possível copiar automaticamente. Usa a opção de descarregar o token.");
    }
  }

  function downloadToken() {
    if (!provisionedToken) return;
    const blob = new Blob([provisionedToken.token], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `smart-campus-pc-token-${provisionedToken.computerName.replace(/[^a-zA-Z0-9_-]/g, "-")}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setFeedback("Token descarregado para um ficheiro local. Mantém-no privado e elimina-o após o provisionamento.");
  }

  return (
    <section className="surface lower-panel pc-device-manager">
      <div className="surface-heading">
        <div><h2>Ligações dos computadores</h2><p>Preparar uma identidade segura para cada PC físico.</p></div>
        <button type="button" className="button button-secondary" onClick={() => void loadDevices()} disabled={loading || saving}>Atualizar</button>
      </div>
      <div className="pc-device-provision">
        <label>
          Computador a preparar
          <select className="field-control" value={selectedComputerId} onChange={(event) => setSelectedComputerId(event.target.value)}>
            <option value="">Selecionar computador...</option>
            {computers.filter((computer) => computer.id && (computer.__estado_db === "Operacional" || computer.estado === "Operacional" || computer.estado === "Livre")).map((computer) => (
              <option value={computer.id} key={computer.id}>{computer.nome || computer.computador}{computer.numero_inventario ? " · " + computer.numero_inventario : ""}</option>
            ))}
          </select>
        </label>
        <button type="button" className="button button-primary" onClick={() => void prepareDevice()} disabled={!selectedComputerId || saving}>
          {saving ? "A preparar..." : "Preparar ligação do PC"}
        </button>
      </div>
      {provisionedToken && (
        <div className="pc-device-token">
          <strong>Token de instalação · {provisionedToken.computerName}</strong>
          <code>{provisionedToken.token}</code>
          <div className="pc-device-token-actions">
            <button type="button" className="button button-secondary" onClick={() => void copyToken()}>Copiar token</button>
            <button type="button" className="button button-secondary" onClick={downloadToken}>Descarregar token (.txt)</button>
          </div>
          <small>Este token identifica apenas este computador. Não o partilhes nem o coloques no inventário ou em código público.</small>
        </div>
      )}
      {feedback && <p className="student-pc-feedback" role="status">{feedback}</p>}
      {error && <p className="student-pc-error" role="alert">{error}</p>}
      <div className="pc-device-list">
        {devices.map((device) => (
          <div className="pc-device-row" key={device.id}>
            <span><strong>{device.computerName}</strong><small>{device.inventoryNumber || "Sem número de inventário"}</small></span>
            <span className={"pill " + (device.revokedAt ? "pill-red" : device.connected ? "pill-green" : "pill-slate")}>{device.revokedAt ? "Revogado" : device.connected ? "Ligado" : device.lastSeenAt ? "Sem comunicação" : "Agente não ligado"}</span>
            {!device.revokedAt && <button type="button" className="button button-secondary" onClick={() => void revokeDevice(device.computerId)} disabled={saving}>Revogar</button>}
          </div>
        ))}
        {!loading && devices.length === 0 && <p className="muted">Ainda não foram preparadas ligações para os computadores.</p>}
      </div>
      <small className="student-pc-privacy">O token é guardado apenas sob a forma de hash no servidor. A ligação só ficará operacional depois de instalar o Smart Campus PC Agent no computador.</small>
    </section>
  );
}

function StudentPcAccess() {
  const [activeCode, setActiveCode] = useState<{ id: string; expiresAt: string } | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; createdAt: string; expiresAt: string; status: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function refreshCodes() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/pc/codes", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível consultar os códigos.");
      setActiveCode(result.activeCode ? { id: result.activeCode.id, expiresAt: result.activeCode.expiresAt } : null);
      setHistory(result.history ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível consultar os códigos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshCodes(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function cancelCode() {
    if (!activeCode) return;
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/pc/codes", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeCode.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível cancelar o código.");
      setActiveCode(null);
      setFeedback("Código cancelado.");
      await refreshCodes();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível cancelar o código.");
    } finally {
      setSaving(false);
    }
  }

  const [now, setNow] = useState(0);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  const hasActiveCode = Boolean(activeCode && new Date(activeCode.expiresAt).getTime() > now);

  return (
    <article className="surface student-pc-access">
      <div className="surface-heading">
        <div><h2>Acesso aos computadores</h2><p>Digitaliza o QR permanente colado no computador que pretendes utilizar.</p></div>
        <span className="student-pc-icon" aria-hidden="true">▣</span>
      </div>
      {hasActiveCode ? (
        <div className="student-pc-existing">
          <span className="pill pill-green">Código ativo</span>
          <p>Já tens um código associado a um computador. Por segurança, o código completo só é apresentado uma vez, na página aberta pelo QR.</p>
          <small>Expira às {new Date(activeCode!.expiresAt).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}</small>
        </div>
      ) : (
        <div className="student-pc-empty">
          <strong>Sem código ativo</strong>
          <span>Digitaliza o QR do posto com o telemóvel, inicia sessão e gera o teu código de seis algarismos.</span>
        </div>
      )}
      <p className="student-pc-install-note">O código é válido durante 10 minutos, só pode ser utilizado uma vez e funciona exclusivamente no computador identificado pelo QR. O PC Agent tem de estar instalado nesse posto.</p>
      <div className="student-pc-actions">
        {hasActiveCode && <button type="button" className="button button-secondary" onClick={() => void cancelCode()} disabled={saving}>Cancelar código</button>}
        <button type="button" className="text-link student-pc-refresh" onClick={() => void refreshCodes()} disabled={loading || saving}>Atualizar</button>
      </div>
      {feedback && <p className="student-pc-feedback" role="status">{feedback}</p>}
      {error && <p className="student-pc-error" role="alert">{error}</p>}
      {history.length > 0 && (
        <details className="student-pc-history">
          <summary>Histórico dos últimos códigos</summary>
          <div className="student-pc-history-list">
            {history.slice(0, 5).map((item) => (
              <div key={item.id}>
                <span>{new Date(item.createdAt).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" })}</span>
                <span className={"pill " + (item.status === "Ativo" ? "pill-green" : item.status === "Utilizado" ? "pill-blue" : "pill-slate")}>{item.status}</span>
              </div>
            ))}
          </div>
        </details>
      )}
      <small className="student-pc-privacy">Nunca partilhes o teu código. O Smart Campus não guarda o código em texto simples.</small>
    </article>
  );
}

function StudentPage({
  name,
  qrCode,
  setQrCode,
  onScan,
  attendance,
  computers,
  timetable,
}: {
  name: string;
  qrCode: string;
  setQrCode: (value: string) => void;
  onScan: (value?: string) => void;
  attendance: RecordItem[];
  computers: RecordItem[];
  timetable: RecordItem[];
}) {
  const available = computers.filter((item) => item.estado === "Livre");
  const count = (state: string) => attendance.filter((item) => item.estado === state).length;
  const nextLesson = timetable[0];

  return <>
    <PageHeading eyebrow="ESPAÇO DO ALUNO" title={"Olá, " + name.split(" ")[0] + " 👋"} description="Consulta os horários e as presenças associados à tua conta." />
    <section className="student-grid">
      <article className="surface student-qr">
        <div className="qr-visual" aria-hidden="true"><span>▦</span><i>✦</i></div>
        <div className="eyebrow">ASSIDUIDADE</div>
        <h2>Regista a tua presença</h2>
        <p>Digitaliza o QR temporário projetado pelo professor durante uma aula do teu horário.</p>
        <label className="input-label" htmlFor="qr-input">Código da sala</label>
        <input id="qr-input" className="field-control" value={qrCode} onChange={(event) => setQrCode(event.target.value)} placeholder="Ler o QR temporário apresentado na sala" />
        <button className="button button-primary button-full" onClick={() => onScan()}>▦ Registar presença</button>
        <QrScanner onDetected={onScan} />
        <small className="privacy-note">O código muda regularmente e só é válido para a chamada ativa da tua aula. Se não tens telemóvel, o professor regista a tua presença.</small>
      </article>

      <div className="student-side">
        <StudentPcAccess />
        <article className="surface next-class">
          <div className="surface-heading"><div><h2>Próxima aula</h2><p>Horário associado à tua conta</p></div><Link href="/horarios" className="text-link">Ver horário ↗</Link></div>
          {nextLesson ? <div className="next-class-main"><div className="time-badge">{nextLesson.hora.split("–")[0].trim()}<small>{nextLesson.hora.split("–")[1]?.trim() ?? ""}</small></div><div><h3>{nextLesson.disciplina || "Aula"}</h3><p>{nextLesson.professor || "Professor não definido"} · {nextLesson.turma || "Turma"}</p><p>⌂ {nextLesson.sala || "Sala não definida"}</p></div></div> : <p className="muted">Ainda não há horários associados à tua conta.</p>}
        </article>

        <article className="surface">
          <div className="surface-heading"><div><h2>Computadores operacionais</h2><p>Equipamentos operacionais registados no campus</p></div><Link href="/pc" className="text-link">Ver estação ↗</Link></div>
          <div className="available-pcs">{available.slice(0, 3).map((computer) => <span key={computer.id ?? computer.computador}><i className="legend-dot green-dot" />{computer.computador} · {computer.sala}<b>Operacional</b></span>)}{available.length === 0 && <span className="muted">Não existem computadores operacionais disponíveis para consulta.</span>}</div>
        </article>

        <article className="surface student-records" id="student-records">
          <div className="surface-heading"><div><h2>As minhas presenças</h2><p>{attendance.length} registos associados à tua conta</p></div></div>
          <div className="attendance-stats"><span><strong>{count("Presente")}</strong><small>Presentes</small></span><span><strong>{count("Atrasado")}</strong><small>Atrasos</small></span><span><strong>{count("Ausente")}</strong><small>Faltas</small></span></div>
          <div className="activity-list">{attendance.slice(0, 5).map((item, index) => <div className="activity-row" key={item.id ?? (item.data + "-" + index)}><span className="activity-copy"><strong>{item.disciplina} · {item.turma}</strong><small>{item.data} · {item.sala}</small></span><span className={"pill " + statusTone(item.estado)}>{item.estado}</span></div>)}</div>
          {attendance.length === 0 && <p className="muted">Ainda não há presenças associadas à tua conta.</p>}
        </article>
      </div>
    </section>
  </>;
}


function StaffPage({ profileName, campusData, showHeading = true }: { profileName: string; campusData: CampusData; showHeading?: boolean }) {
  const activeRooms = campusData.rooms.filter((room) => room.estado === "Ativa");
  const freeComputers = campusData.computers.filter((computer) => computer.estado === "Livre");
  const occupiedComputers = campusData.computers.filter((computer) => computer.estado === "Ocupado");
  const reservedComputers = campusData.computers.filter((computer) => computer.estado === "Reservado");
  const maintenanceComputers = campusData.computers.filter((computer) => computer.estado === "Manutenção");
  const nextLesson = getUpcomingLessons(campusData.timetable, 1)[0]?.lesson;

  return <>
    {showHeading && <PageHeading eyebrow="ÁREA DE SERVIÇO · OPERAÇÕES DO CAMPUS" title={"Olá, " + profileName.split(" ")[0]} description="Acede rapidamente aos espaços, equipamentos e horários que precisas de acompanhar." action={<Link className="button button-primary" href="/salas">⌂ Consultar salas</Link>} />}
    <section className="stat-grid stat-grid-three">
      <article className="stat-card"><div className="stat-icon green">⌂</div><div className="stat-meta">Salas ativas</div><strong>{activeRooms.length}<span className="stat-suffix"> / {campusData.rooms.length}</span></strong><small>Espaços disponíveis no inventário</small></article>
      <article className="stat-card"><div className="stat-icon violet">▣</div><div className="stat-meta">Computadores livres</div><strong>{freeComputers.length}<span className="stat-suffix"> / {campusData.computers.length}</span></strong><small>{maintenanceComputers.length} em manutenção</small></article>
      <article className="stat-card"><div className="stat-icon amber">◷</div><div className="stat-meta">Horários disponíveis</div><strong>{campusData.timetable.length}</strong><small>Registos visíveis para a tua conta</small></article>
    </section>
    <section className="surface staff-quick-actions">
      <div className="surface-heading"><div><h2>Acesso rápido</h2><p>Atalhos para as tarefas operacionais</p></div></div>
      <div className="quick-action-grid">
        <Link className="quick-action-card" href="/salas"><span className="quick-action-icon">⌂</span><span><strong>Consultar salas</strong><small>Ver espaços e disponibilidade</small></span><b>↗</b></Link>
        <Link className="quick-action-card" href="/computadores"><span className="quick-action-icon">▣</span><span><strong>Computadores</strong><small>Consultar estado dos equipamentos</small></span><b>↗</b></Link>
        <Link className="quick-action-card" href="/equipamentos"><span className="quick-action-icon">▧</span><span><strong>Equipamentos</strong><small>Consultar inventário e estado</small></span><b>↗</b></Link>
        <Link className="quick-action-card" href="/horarios"><span className="quick-action-icon">◷</span><span><strong>Horários</strong><small>Consultar aulas e ocupação</small></span><b>↗</b></Link>
      </div>
    </section>
    <section className="dashboard-grid staff-grid">
      <article className="surface"><div className="surface-heading"><div><h2>Estado dos computadores</h2><p>Resumo operacional do inventário</p></div><Link className="text-link" href="/computadores">Ver computadores ↗</Link></div>
        <div className="room-occupancy">
          <div><span className="room-label">Livres</span><strong>{freeComputers.length}</strong><span className="pill pill-green">Disponíveis</span></div>
          <div><span className="room-label">Ocupados</span><strong>{occupiedComputers.length}</strong><span className="pill pill-blue">Em utilização</span></div>
          <div><span className="room-label">Reservados</span><strong>{reservedComputers.length}</strong><span className="pill pill-amber">Reservados</span></div>
          <div><span className="room-label">Manutenção</span><strong>{maintenanceComputers.length}</strong><span className="pill pill-red">A verificar</span></div>
        </div>
      </article>
      <article className="surface"><div className="surface-heading"><div><h2>Salas ativas</h2><p>Espaços disponíveis no campus</p></div><Link className="text-link" href="/salas">Consultar salas ↗</Link></div>
        <div className="room-occupancy">{activeRooms.slice(0, 6).map((room, index) => <div key={room.id ?? index}><span className="room-label">{room.sala || room.nome || "Sala"}</span><strong>{room.tipo || "Sala"} · Capacidade {room.capacidade || "—"}</strong><span className="pill pill-green">Ativa</span></div>)}</div>
        {activeRooms.length === 0 && <p className="muted">Não existem salas ativas para apresentar.</p>}
      </article>
      <article className="surface"><div className="surface-heading"><div><h2>Próxima aula no horário</h2><p>Horários visíveis para a tua conta</p></div><Link className="text-link" href="/horarios">Ver horários ↗</Link></div>
        {nextLesson ? <div className="schedule-list"><Schedule time={nextLesson.hora} subject={nextLesson.disciplina} className={[nextLesson.turma, nextLesson.dia].filter(Boolean).join(" · ")} room={nextLesson.sala} tone="blue" /></div> : <p className="muted">Não existem horários disponíveis para apresentar.</p>}
      </article>
    </section>
  </>;
}

function PcPage() {
  return <>
    <PageHeading eyebrow="SMART CAMPUS · ESTAÇÃO DE TRABALHO" title="Estação de trabalho" description="Este ecrã será utilizado pelo PC Agent instalado em cada computador da escola." />
    <section className="pc-station">
      <article className="surface station-main pc-agent-pending">
        <div className="station-state">
          <div className="checkmark station-agent-icon">▣</div>
          <h2>À espera da ligação do PC Agent</h2>
          <p>O código do aluno já é gerado e validado pelo servidor. Falta instalar o agente neste computador para completar o início da sessão física.</p>
        </div>
        <div className="station-form">
          <div className="eyebrow">CONFIGURAÇÃO NECESSÁRIA</div>
          <h3>Registar este computador</h3>
          <p>Na área Computadores, a administração prepara uma credencial individual. Essa credencial será configurada no Smart Campus PC Agent instalado no Windows 11 Pro.</p>
          <ul>
            <li>Identidade exclusiva associada ao inventário.</li>
            <li>Validação de código temporário no servidor.</li>
            <li>Heartbeat da sessão e libertação automática após perda de comunicação.</li>
          </ul>
        </div>
      </article>
      <article className="surface station-list">
        <div className="surface-heading"><div><h2>Regras de utilização</h2><p>Depois da instalação do agente</p></div><span className="live-pulse" /></div>
        <div className="pc-agent-steps">
          <div><b>1</b><span><strong>Gerar código</strong><small>O aluno gera o código na sua área pessoal.</small></span></div>
          <div><b>2</b><span><strong>Validar no PC</strong><small>O agente verifica o código, o computador e o estado físico.</small></span></div>
          <div><b>3</b><span><strong>Terminar sessão</strong><small>O PC fica livre e a sessão fica registada no histórico.</small></span></div>
        </div>
      </article>
    </section>
  </>;
}

function parseReportDate(value: string) {
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const ptMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  if (ptMatch) return new Date(Number(ptMatch[3]), Number(ptMatch[2]) - 1, Number(ptMatch[1]));
  return null;
}

function dateIsInPeriod(value: string, period: string, academicYear: RecordItem | null) {
  const date = parseReportDate(value);
  if (!date) return false;
  const today = new Date();
  if (period === "Este período letivo") {
    const start = academicYear?.data_inicio ? parseReportDate(academicYear.data_inicio) : null;
    const end = academicYear?.data_fim ? parseReportDate(academicYear.data_fim) : null;
    return Boolean(start && end && date >= start && date <= end);
  }
  if (period === "Este mês") return date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const finish = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  return date >= start && date < finish;
}

function ReportsPage({ period, setPeriod, attendance, computers, logs, academicYear }: { period: string; setPeriod: (value: string) => void; attendance: RecordItem[]; computers: RecordItem[]; logs: RecordItem[]; academicYear: RecordItem | null }) {
  const [selectedClass, setSelectedClass] = useState("Todas as turmas");
  const [reportType, setReportType] = useState("Resumo geral");
  const reportAttendance = attendance.filter((item) =>
    dateIsInPeriod(item.data, period, academicYear) && (selectedClass === "Todas as turmas" || item.turma === selectedClass),
  );
  const periodLogs = logs.filter((item) => dateIsInPeriod(item.data, period, academicYear));
  const classes = [...new Set(attendance.map((item) => item.turma).filter(Boolean))];
  const grouped = reportAttendance.reduce<Record<string, { present: number; total: number }>>((result, item) => {
    const group = result[item.turma] ?? { present: 0, total: 0 };
    group.total += 1;
    if (item.estado === "Presente" || item.estado === "Atrasado") group.present += 1;
    result[item.turma] = group;
    return result;
  }, {});
  const reportNeedsUnavailableHistory = reportType === "Utilização de PCs" || reportType === "Scans QR";
  const exportRows = reportNeedsUnavailableHistory ? [] : reportType === "Presenças" ? reportAttendance : periodLogs;

  return <>
    <PageHeading eyebrow="ANÁLISE E DESEMPENHO" title="Relatórios" description="Resumo calculado a partir dos registos existentes no Supabase." action={<button className="button button-primary" disabled={reportNeedsUnavailableHistory} onClick={() => downloadCsv("relatorio-smart-campus.csv", exportRows)}>↓ Exportar CSV</button>} />
    <section className="report-filters surface">
      <label>Período<select className="select-control" value={period} onChange={(event) => setPeriod(event.target.value)}><option>Esta semana</option><option>Este mês</option><option>Este período letivo</option></select></label>
      <label>Turma<select className="select-control" disabled={reportNeedsUnavailableHistory} value={selectedClass} onChange={(event) => setSelectedClass(event.target.value)}><option>Todas as turmas</option>{classes.map((className) => <option key={className}>{className}</option>)}</select></label>
      <label>Tipo de relatório<select className="select-control" value={reportType} onChange={(event) => setReportType(event.target.value)}><option>Resumo geral</option><option>Presenças</option><option>Utilização de PCs</option><option>Scans QR</option></select></label>
    </section>
    {!reportNeedsUnavailableHistory && <section className="stat-grid stat-grid-three">
      <article className="stat-card"><div className="stat-icon violet">✓</div><div className="stat-meta">Presenças no período</div><strong>{reportAttendance.length}</strong><small>Registos de presenças</small></article>
      <article className="stat-card"><div className="stat-icon blue">▣</div><div className="stat-meta">Equipamentos no inventário</div><strong>{computers.length}</strong><small>Registos no inventário</small></article>
      <article className="stat-card"><div className="stat-icon amber">▦</div><div className="stat-meta">Atividades no período</div><strong>{periodLogs.length}</strong><small>Registos de atividade reais</small></article>
    </section>}
    {reportNeedsUnavailableHistory ? <section className="surface lower-panel" role="status">
      <div className="surface-heading"><div><h2>{reportType}</h2><p>Esta informação ainda não é recolhida pelo sistema.</p></div></div>
      <div className="empty-state"><strong>Sem histórico disponível</strong><p>{reportType === "Utilização de PCs" ? "O sistema apresenta o estado atual dos computadores, mas ainda não guarda o histórico de sessões necessário para este relatório." : "As presenças são guardadas sem a origem do registo; por isso, ainda não é possível distinguir scans QR de outros registos."}</p></div>
    </section> : <section className="surface lower-panel">
      <div className="surface-heading"><div><h2>Resumo de assiduidade por turma</h2><p>Dados agregados · {period.toLocaleLowerCase("pt-PT")}</p></div><button className="button button-secondary" onClick={() => downloadCsv("presencas-smart-campus.csv", reportAttendance)}>↓ Descarregar CSV</button></div>
      {Object.keys(grouped).length ? <div className="report-bars">{Object.entries(grouped).map(([name, value]) => { const percentage = Math.round((value.present / value.total) * 100); return <div key={name}><span>{name}</span><i><b style={{ width: percentage + "%" }} /></i><strong>{percentage}%</strong></div>; })}</div> : <div className="empty-state"><strong>Sem dados para este período</strong><p>As presenças serão apresentadas aqui quando forem registadas.</p></div>}
    </section>}
  </>;
}


function SettingsPage({ settings, onChange }: { settings: InterfaceSettings; onChange: (value: InterfaceSettings) => void }) {
  const update = (patch: Partial<InterfaceSettings>) => onChange({ ...settings, ...patch });

  return <>
    <PageHeading eyebrow="PREFERÊNCIAS DA INTERFACE" title="Configurações" description="Personaliza o aspeto e os controlos do Smart Campus. As alterações aplicam-se de imediato." />
    <section className="settings-preferences" aria-label="Preferências da interface">
      <article className="surface settings-preference-card">
        <div className="settings-preference-icon" aria-hidden="true">◐</div>
        <div className="settings-preference-copy"><h2>Tema</h2><p>Escolhe como a aplicação aparece neste dispositivo.</p></div>
        <label className="settings-choice"><span className="sr-only">Tema da aplicação</span><select className="field-control" value={settings.theme} onChange={(event) => update({ theme: event.target.value as InterfaceSettings["theme"] })}><option value="system">Igual ao dispositivo</option><option value="light">Claro</option><option value="dark">Escuro</option></select></label>
      </article>
      <article className="surface settings-preference-card">
        <div className="settings-preference-icon" aria-hidden="true">✦</div>
        <div className="settings-preference-copy"><h2>Efeitos e movimento</h2><p>Reduz animações e transições em toda a aplicação.</p></div>
        <label className="settings-switch"><span className="sr-only">Reduzir animações</span><input type="checkbox" role="switch" checked={settings.reduceMotion} onChange={(event) => update({ reduceMotion: event.target.checked })} /><i aria-hidden="true" /></label>
      </article>
      <article className="surface settings-preference-card">
        <div className="settings-preference-icon" aria-hidden="true">▣</div>
        <div className="settings-preference-copy"><h2>Controlos para telemóvel</h2><p>Aumenta a área de toque de botões e campos em ecrãs pequenos.</p></div>
        <label className="settings-switch"><span className="sr-only">Aumentar controlos táteis</span><input type="checkbox" role="switch" checked={settings.largeTouchTargets} onChange={(event) => update({ largeTouchTargets: event.target.checked })} /><i aria-hidden="true" /></label>
      </article>
    </section>
    <div className="settings-preferences-footer" role="status">✓ Preferências guardadas neste dispositivo</div>
    <button className="button button-secondary settings-reset" type="button" onClick={() => onChange(DEFAULT_INTERFACE_SETTINGS)}>Restaurar predefinições</button>
  </>;
}

