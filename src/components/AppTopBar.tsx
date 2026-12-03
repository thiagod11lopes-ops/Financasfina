import { useCallback } from "react";
import { PageBranding } from "./PageBranding";
import { IconSettings } from "./Icons";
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
  const openShoppingList = useCallback(() => {
    softNavigate("compras/");
  }, []);

  const openVaquinhas = useCallback(() => {
    softNavigate("vaquinhas/");
  }, []);

  return (
    <header className="app-top-bar" aria-label="Cabeçalho">
      <button
        type="button"
        className="app-top-bar__btn app-top-bar__btn--image"
        onClick={openShoppingList}
        aria-label="Lista de compras"
        title="Lista de compras (na sua conta Google)"
      >
        <img src={comprasIcon} alt="" width={40} height={40} draggable={false} />
      </button>
      <button
        type="button"
        className="app-top-bar__btn app-top-bar__btn--image"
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
        onClick={() => onNavigate("settings")}
        aria-label="Ajustes"
        aria-current={activeTab === "settings" ? "page" : undefined}
        title="Ajustes"
      >
        <IconSettings aria-hidden />
      </button>
    </header>
  );
}
