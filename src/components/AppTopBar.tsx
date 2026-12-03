import { useCallback } from "react";
import { useAuth } from "../firebase/AuthProvider";
import {
  activateShoppingListSyncForUser,
  resolveShoppingListUrl,
} from "../shoppingList/syncPrefs";
import { appendFromFinancasPwaParam, isInstalledPwa, openExternalUrl } from "../utils/pwa";
import { PageBranding } from "./PageBranding";
import { IconSettings } from "./Icons";
import type { TabId } from "./BottomNav";
import comprasIcon from "../assets/compras-icon.png";
import vaquinhaIcon from "../assets/vaquinha-icon.png";

export function AppTopBar({
  activeTab,
  onNavigate,
}: {
  activeTab: TabId;
  onNavigate: (tab: TabId) => void;
}) {
  const { user } = useAuth();

  const openShoppingList = useCallback(() => {
    if (user?.email && user.uid) {
      void activateShoppingListSyncForUser(user.email, user.uid);
    }
    let url = resolveShoppingListUrl(user?.email ?? null);
    if (isInstalledPwa()) url = appendFromFinancasPwaParam(url);
    openExternalUrl(url);
  }, [user]);

  const openVaquinhas = useCallback(() => {
    const base = import.meta.env.BASE_URL || "/";
    const prefix = base.endsWith("/") ? base : `${base}/`;
    // Soft navigate: evita 404 do GitHub Pages em rotas SPA.
    window.history.pushState({}, "", `${prefix}vaquinhas/`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, []);

  return (
    <header className="app-top-bar" aria-label="Cabeçalho">
      <button
        type="button"
        className="app-top-bar__btn app-top-bar__btn--image"
        onClick={openShoppingList}
        aria-label="Lista de compras"
        title={
          user?.email
            ? "Lista de compras (sincronizada com a sua conta Google)"
            : "Lista de compras — entre com Google em Ajustes para sincronizar"
        }
      >
        <img src={comprasIcon} alt="" width={28} height={28} draggable={false} />
      </button>
      <button
        type="button"
        className="app-top-bar__btn app-top-bar__btn--image"
        onClick={openVaquinhas}
        aria-label="Vaquinhas"
        title="Vaquinhas"
      >
        <img src={vaquinhaIcon} alt="" width={28} height={28} draggable={false} />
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