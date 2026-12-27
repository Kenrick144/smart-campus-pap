"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

const INTERFACE_SETTINGS_KEY = "smart-campus-interface-settings";

export type CampusRole =
  | "Aluno"
  | "Professor"
  | "Funcionário"
  | "Administrador Adjunto"
  | "Administrador";

export type CampusNotification = {
  id: string;
  title: string;
  message: string;
  publishedAt: string;
  read: boolean;
};

export type CampusNavigationItem = {
  label: string;
  icon: string;
  href: string;
  roles: readonly string[];
};

export type CampusAcademicYear = Record<string, string>;

type ExtraNavigationItem = {
  label: string;
  icon: string;
  href: string;
};

type CampusShellProps = {
  title: string;
  pathname: string;
  role: CampusRole;
  userName: string;
  userEmail?: string;
  navigationItems: CampusNavigationItem[];
  extraNavigationItems?: ExtraNavigationItem[];
  className?: string;
  searchValue: string;
  searchPlaceholder?: string;
  onSearchChange: (value: string) => void;
  showCampusInfo: boolean;
  onToggleCampusInfo: () => void | Promise<void>;
  activeAcademicYear: CampusAcademicYear | null;
  campusYearLoading?: boolean;
  showNotifications: boolean;
  notifications: CampusNotification[];
  notificationsLoading: boolean;
  notificationsError: string;
  onToggleNotifications: () => void | Promise<void>;
  onCloseNotifications: () => void;
  onLoadNotifications: () => void | Promise<void>;
  onMarkNotificationRead: (id?: string) => void | Promise<void>;
  onSignOut: () => void | Promise<void>;
  children: ReactNode;
};

export default function CampusShell({
  title,
  pathname,
  role,
  userName,
  userEmail = "",
  navigationItems,
  extraNavigationItems = [],
  className = "",
  searchValue,
  searchPlaceholder = "Pesquisar...",
  onSearchChange,
  showCampusInfo,
  onToggleCampusInfo,
  activeAcademicYear,
  campusYearLoading = false,
  showNotifications,
  notifications,
  notificationsLoading,
  notificationsError,
  onToggleNotifications,
  onCloseNotifications,
  onLoadNotifications,
  onMarkNotificationRead,
  onSignOut,
  children,
}: CampusShellProps) {
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const navigationGroups = [
    { label: "Gestão Académica", icon: "▤", hrefs: ["/alunos", "/professor", "/turmas", "/cursos", "/disciplinas", "/anos-letivos"] },
    { label: "Gestão Pedagógica", icon: "◷", hrefs: ["/horarios", "/presencas", "/habilitacoes-docentes", "/atribuicoes"] },
    { label: "Infraestruturas", icon: "▣", hrefs: ["/salas", "/computadores", "/equipamentos", "/qr-code"] },
    { label: "Administração", icon: "⚙", hrefs: ["/utilizadores", "/relatorios", "/logs"] },
    { label: "Configurações", icon: "☷", hrefs: ["/configuracoes"] },
  ];
  const isPathActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const activeGroup = navigationGroups.find((group) => group.hrefs.some(isPathActive))?.label ?? "Painel principal";
  const [openNavigationGroup, setOpenNavigationGroup] = useState(activeGroup);
  useEffect(() => { setOpenNavigationGroup(activeGroup); }, [activeGroup]);
  useEffect(() => {
    let active = true;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let theme: "system" | "light" | "dark" = "dark";
    try {
      const saved = window.localStorage.getItem(INTERFACE_SETTINGS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { theme?: string };
        // Glass Campus is the new default. Migrate the previous light preference
        // so existing browsers receive the redesign instead of staying on the old light UI.
        if (parsed.theme === "system" || parsed.theme === "light") {
          theme = "dark";
          window.localStorage.setItem(INTERFACE_SETTINGS_KEY, JSON.stringify({ ...parsed, theme: "dark" }));
        } else if (parsed.theme === "dark") {
          theme = "dark";
        }
      }
    } catch {
      // Keep the new Glass Campus dark theme if saved preferences are unavailable.
    }
    const applyTheme = () => {
      if (active) document.documentElement.dataset.theme = theme === "system" ? (media.matches ? "dark" : "light") : theme;
    };
    applyTheme();
    if (theme === "system") media.addEventListener("change", applyTheme);
    return () => { active = false; media.removeEventListener("change", applyTheme); };
  }, []);
  const isCampusAdministrator =
    role === "Administrador" || role === "Administrador Adjunto";
  const hasUnreadNotifications = notifications.some((item) => !item.read);
  const initials =
    userName
      .split(" ")
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() ||
    userEmail.charAt(0).toUpperCase() ||
    "SC";
  const allNavigationItems = [...navigationItems, ...extraNavigationItems];
  const mobilePriority = ["/dashboard", "/alunos", "/presencas", "/horarios", "/salas", "/computadores"];
  const mobilePrimaryItems = [
    ...mobilePriority.flatMap((href) => {
      const item = allNavigationItems.find((candidate) => candidate.href === href);
      return item ? [item] : [];
    }),
  ].slice(0, 4);
  if (mobilePrimaryItems.length < 4) {
    for (const item of allNavigationItems) {
      if (!mobilePrimaryItems.some((primary) => primary.href === item.href)) mobilePrimaryItems.push(item);
      if (mobilePrimaryItems.length === 4) break;
    }
  }
  const mobilePrimaryHrefs = new Set(mobilePrimaryItems.map((item) => item.href));
  const mobileMoreItems = allNavigationItems.filter((item) => !mobilePrimaryHrefs.has(item.href));
  const mobileLabels: Record<string, string> = {
    "/dashboard": "Início",
    "/presencas": "Presenças",
    "/horarios": "Horários",
    "/computadores": "PCs",
  };

  return (
    <main className={("workspace " + className + (sidebarCollapsed ? " sidebar-is-collapsed" : "") + (mobileDrawerOpen ? " mobile-drawer-open" : "")).trim()}>
      <button type="button" className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setMobileDrawerOpen(false)} tabIndex={mobileDrawerOpen ? 0 : -1} />
      <aside className="sidebar">
        <Link className="brand" href="/dashboard" aria-label="Smart Campus — painel principal">
          <span className="brand-mark" aria-hidden="true">S</span>
          <span className="brand-copy">
            <span className="brand-wordmark"><span className="brand-smart">smart</span><span className="brand-light">campus</span></span>
            <small>GESTÃO ESCOLAR</small>
          </span>
        </Link>

        <button
          className={"school-switch" + (showCampusInfo ? " is-open" : "")}
          type="button"
          aria-expanded={showCampusInfo}
          aria-controls="campus-info-panel"
          onClick={() => void onToggleCampusInfo()}
        >
          <span className="school-avatar">I</span>
          <span className="school-switch-copy"><strong>Escola Profissional</strong><small>Campus principal</small></span>
          <span className={"chevron" + (showCampusInfo ? " is-rotated" : "")} aria-hidden="true">⌄</span>
        </button>

        {showCampusInfo && (
          <section className="campus-info-panel" id="campus-info-panel" aria-label="Informações do campus">
            <div className="campus-info-heading">
              <span className="campus-info-icon">⌂</span>
              <div><strong>Campus principal</strong><small>Campus atual</small></div>
            </div>
            <div className="campus-info-divider" />
            <div className="campus-year-info">
              <span className="campus-year-icon">▣</span>
              <div>
                <small>ANO LETIVO</small>
                <strong>{activeAcademicYear?.nome || (campusYearLoading ? "A carregar…" : "Por configurar")}</strong>
                <span className={"campus-year-status" + (activeAcademicYear ? " is-configured" : "")}>
                  <i />{activeAcademicYear ? "Ano letivo ativo" : campusYearLoading ? "A consultar estado" : "Sem ano letivo ativo"}
                </span>
              </div>
            </div>
            {activeAcademicYear?.data_inicio && activeAcademicYear?.data_fim && (
              <p className="campus-year-dates">
                {new Date(activeAcademicYear.data_inicio + "T00:00:00").toLocaleDateString("pt-PT")} – {new Date(activeAcademicYear.data_fim + "T00:00:00").toLocaleDateString("pt-PT")}
              </p>
            )}
            {isCampusAdministrator && (
              <Link className="campus-configure-link" href="/anos-letivos">
                {activeAcademicYear ? "Gerir ano letivo" : "Configurar ano letivo"} <span aria-hidden="true">↗</span>
              </Link>
            )}
          </section>
        )}

        <div className="nav-caption">ESPAÇO DE TRABALHO</div>
        <nav className="main-nav" aria-label="Navegação principal">
          {navigationItems.filter((item) => item.href === "/dashboard").map((item) => (
            <Link key={item.href} className={"nav-item nav-dashboard-link " + (isPathActive(item.href) ? "selected" : "")} href={item.href} title={item.label} aria-current={isPathActive(item.href) ? "page" : undefined} onClick={() => setMobileDrawerOpen(false)}>
              <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
            </Link>
          ))}
          {extraNavigationItems.length > 0 && (
            <section className="nav-group nav-group-extra">
              {extraNavigationItems.map((item) => (
                <Link key={item.href} className={"nav-item " + (isPathActive(item.href) ? "selected" : "")} href={item.href} title={item.label} onClick={() => setMobileDrawerOpen(false)}>
                  <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
                </Link>
              ))}
            </section>
          )}
          {navigationGroups.map((group) => {
            const items = navigationItems.filter((item) => group.hrefs.includes(item.href));
            if (!items.length) return null;
            const expanded = openNavigationGroup === group.label;
            return (
              <section className={"nav-group" + (expanded ? " is-open" : "")} key={group.label}>
                <button type="button" className="nav-group-trigger" aria-expanded={expanded} aria-controls={"nav-group-" + group.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")} title={sidebarCollapsed ? group.label : undefined}
                  onClick={() => { setOpenNavigationGroup(expanded ? "" : group.label); if (sidebarCollapsed) setSidebarCollapsed(false); }}>
                  <span className="nav-icon" aria-hidden="true">{group.icon}</span>
                  <span className="nav-group-label">{group.label}</span>
                  <span className="nav-group-chevron" aria-hidden="true">⌄</span>
                </button>
                <div
                  id={"nav-group-" + group.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
                  className={"nav-group-items" + (expanded ? " is-expanded" : "")}
                  aria-hidden={!expanded}
                  inert={!expanded}
                >
                  <div className="nav-group-items-inner">
                    {items.map((item) => (
                      <Link key={item.href} className={"nav-item " + (isPathActive(item.href) ? "selected" : "")} href={item.href} title={item.label} aria-current={isPathActive(item.href) ? "page" : undefined} onClick={() => setMobileDrawerOpen(false)}>
                        <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              </section>
            );
          })}
        </nav>
        <button type="button" className="sidebar-collapse-toggle" aria-label={sidebarCollapsed ? "Expandir menu lateral" : "Recolher menu lateral"} aria-expanded={!sidebarCollapsed} onClick={() => setSidebarCollapsed((value) => !value)}>
          <span aria-hidden="true">{sidebarCollapsed ? "»" : "«"}</span><span className="collapse-toggle-label">{sidebarCollapsed ? "Expandir menu" : "Recolher menu"}</span>
        </button>

        <nav className="mobile-bottom-nav" aria-label="Navegação móvel">
          {mobilePrimaryItems.map((item) => (
            <Link
              key={item.href}
              className={"mobile-nav-item " + (pathname === item.href ? "selected" : "")}
              href={item.href}
              aria-label={item.label}
              aria-current={pathname === item.href ? "page" : undefined}
              onClick={() => setMobileMoreOpen(false)}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{mobileLabels[item.href] ?? item.label}</span>
            </Link>
          ))}
          {mobileMoreItems.length > 0 && (
            <button
              className={"mobile-nav-item mobile-nav-more " + (mobileMoreOpen || mobileMoreItems.some((item) => item.href === pathname) ? "selected" : "")}
              type="button"
              aria-expanded={mobileMoreOpen}
              aria-controls="mobile-more-navigation"
              onClick={() => setMobileMoreOpen((open) => !open)}
            >
              <span className="nav-icon" aria-hidden="true">···</span>
              <span>Mais</span>
            </button>
          )}
        </nav>
        {mobileMoreItems.length > 0 && (
          <nav className="mobile-more-navigation" id="mobile-more-navigation" aria-label="Mais opções" hidden={!mobileMoreOpen}>
            {mobileMoreItems.map((item) => (
              <Link
                key={item.href}
                className={"mobile-more-item " + (pathname === item.href ? "selected" : "")}
                href={item.href}
                aria-current={pathname === item.href ? "page" : undefined}
                onClick={() => setMobileMoreOpen(false)}
              >
                <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            ))}
            <button
              type="button"
              className="mobile-more-item mobile-more-signout"
              onClick={() => { setMobileMoreOpen(false); void onSignOut(); }}
            >
              <span className="nav-icon" aria-hidden="true">↪</span>
              <span>Terminar sessão</span>
            </button>
          </nav>
        )}

        <div className="sidebar-bottom">
          <a className="help-card" href="/ajuda" aria-label="Abrir Centro de Ajuda">
            <span className="help-icon">?</span><span><strong>Precisa de ajuda?</strong><small>Consulte o guia do campus</small></span><span aria-hidden="true">↗</span>
          </a>
          <button type="button" className="profile-card" onClick={() => void onSignOut()} aria-label="Terminar sessão">
            <span className="avatar avatar-purple">{initials}</span>
            <span className="profile-text"><strong>{userName || userEmail || role}</strong><small>{role}</small></span>
            <span className="profile-menu">↪ Terminar sessão</span>
          </button>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <button type="button" className="mobile-sidebar-toggle" aria-label="Abrir menu de navegação" aria-expanded={mobileDrawerOpen} onClick={() => setMobileDrawerOpen((value) => !value)}>☰</button>
          <div className="breadcrumb"><span>Smart Campus</span><span>/</span><strong>{title}</strong></div>
          <div className="topbar-actions">
            <label className="top-search">
              <span>⌕</span>
              <input
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={searchValue}
                onChange={(event) => onSearchChange(event.target.value)}
              />
              <kbd>⌘ K</kbd>
            </label>
            <div className="notification-anchor">
              <button
                className="icon-button notifications"
                type="button"
                aria-label="Abrir notificações"
                aria-expanded={showNotifications}
                onClick={() => void onToggleNotifications()}
              >
                ♧{hasUnreadNotifications && <i />}
              </button>
              {showNotifications && (
                <section className="notification-popover" role="dialog" aria-label="Notificações">
                  <header className="notification-popover-header">
                    <div>
                      <h2>Notificações</h2>
                      <p>{notifications.filter((item) => !item.read).length} por ler</p>
                    </div>
                    <div className="notification-popover-actions">
                      {hasUnreadNotifications && (
                        <button type="button" className="notification-text-button" onClick={() => void onMarkNotificationRead()}>
                          Marcar todas como lidas
                        </button>
                      )}
                      <button type="button" className="notification-close" aria-label="Fechar notificações" onClick={onCloseNotifications}>
                        ×
                      </button>
                    </div>
                  </header>
                  {notificationsLoading ? (
                    <p className="notification-state">A carregar notificações…</p>
                  ) : notificationsError ? (
                    <div className="notification-state notification-state-error">
                      <p>{notificationsError}</p>
                      <button type="button" className="notification-text-button" onClick={() => void onLoadNotifications()}>Tentar novamente</button>
                    </div>
                  ) : notifications.length ? (
                    <div className="notification-list">
                      {notifications.map((item) => (
                        <button
                          type="button"
                          className={"notification-item" + (item.read ? " is-read" : " is-unread")}
                          key={item.id}
                          onClick={() => !item.read && void onMarkNotificationRead(item.id)}
                        >
                          <span className="notification-item-icon">♧</span>
                          <span className="notification-item-copy">
                            <strong>{item.title}</strong>
                            <span>{item.message}</span>
                            <time>{new Date(item.publishedAt).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" })}</time>
                          </span>
                          {!item.read && <i className="notification-unread-dot" aria-label="Por ler" />}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="notification-empty">
                      <span className="notification-empty-icon">♧</span>
                      <strong>Sem novas notificações</strong>
                      <p>Quando houver avisos publicados para a tua conta, aparecem aqui.</p>
                    </div>
                  )}
                  <footer className="notification-popover-footer">
                    <button type="button" onClick={() => void onLoadNotifications()}>Atualizar lista</button>
                  </footer>
                </section>
              )}
            </div>
            <span className="top-divider" />
            <Link className="avatar avatar-purple top-avatar profile-avatar-link" href="/perfil" aria-label="Ver o meu perfil" title="Ver o meu perfil">
              {initials}
            </Link>
          </div>
        </header>
        {children}
      </section>
    </main>
  );
}
