import { useCallback, useEffect, useRef, useState } from "react";
import { PageBranding } from "./PageBranding";
import { AgendaModal } from "./AgendaModal";
import { IconAgenda, IconMore, IconSettings, IconTasks } from "./Icons";
import { useTasks } from "../tasks/TasksContext";
import type { TabId } from "./BottomNav";
import comprasIcon from "../assets/compras-icon.png";
import vaquinhaIcon from "../assets/vaquinha-icon.png";

function softNavigate(pathSuffix: string) {
  const base = import.meta.env.BASE_URL || "/";
  const prefix = base.endsWith("/") ? base : `${base}/`;
  window.history.pushState({}, "", `${prefix}${pathSuffix}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function AppTopBar({
  activeTab,
  onNavigate,
}: {
  activeTab: TabId;
  onNavigate: (tab: TabId) => void;
}) {
  const { openModal: openTasksModal } = useTasks();
  const [moreOpen, setMoreOpen] = useState(false);
  const [agendaOpen, setAgendaOpen] = useState(false);
  const moreWrapRef = useRef<HTMLDivElement | null>(null);

  const openShoppingList = useCallback(() => {
    softNavigate("compras/");
  }, []);

  const openVaquinhas = useCallback(() => {
    softNavigate("vaquinhas/");
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const onDoc = (e: MouseEvent) => {
      const el = moreWrapRef.current;
      if (el && !el.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  return (
    <>
      <header className="app-top-bar" aria-label="Cabeçalho">
        <button
          type="button"
          className="app-top-bar__btn app-top-bar__btn--image app-top-bar__btn--compras"
          onClick={openShoppingList}
          aria-label="Lista de compras"
          title="Lista de compras (na sua conta Google)"
        >
          <img src={comprasIcon} alt="" width={40} height={40} draggable={false} />
        </button>
        <button
          type="button"
          className="app-top-bar__btn app-top-bar__btn--image app-top-bar__btn--vaquinha"
          onClick={openVaquinhas}
          aria-label="Vaquinhas"
          title="Vaquinhas"
        >
          <img src={vaquinhaIcon} alt="" width={40} height={40} draggable={false} />
        </button>
        <div className="app-top-bar__brand">
          <PageBranding />
        </div>
        <button
          type="button"
          className={`app-top-bar__btn${activeTab === "settings" ? " is-active" : ""}`}
          onClick={() => {
            setMoreOpen(false);
            onNavigate("settings");
          }}
          aria-label="Ajustes"
          aria-current={activeTab === "settings" ? "page" : undefined}
          title="Ajustes"
        >
          <IconSettings aria-hidden />
        </button>
        <div className="app-top-bar__more-wrap" ref={moreWrapRef}>
          <button
            type="button"
            className={`app-top-bar__btn${moreOpen ? " is-active" : ""}`}
            onClick={() => setMoreOpen((o) => !o)}
            aria-label="Mais opções"
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            title="Mais"
          >
            <IconMore aria-hidden />
          </button>
          {moreOpen ? (
            <div className="app-top-bar__more-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="app-top-bar__more-item"
                onClick={() => {
                  setMoreOpen(false);
                  setAgendaOpen(true);
                }}
              >
                <IconAgenda aria-hidden />
                <span>Agenda familiar</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="app-top-bar__more-item"
                onClick={() => {
                  setMoreOpen(false);
                  openTasksModal();
                }}
              >
                <IconTasks aria-hidden />
                <span>Tarefas</span>
              </button>
            </div>
          ) : null}
        </div>
      </header>
      <AgendaModal open={agendaOpen} onClose={() => setAgendaOpen(false)} />
    </>
  );
}
