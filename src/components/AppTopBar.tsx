import { useCallback, type SVGProps } from "react";
import { useAuth } from "../firebase/AuthProvider";
import {
  activateShoppingListSyncForUser,
  resolveShoppingListUrl,
} from "../shoppingList/syncPrefs";
import { appendFromFinancasPwaParam, isInstalledPwa, openExternalUrl } from "../utils/pwa";
import { PageBranding } from "./PageBranding";
import { IconCart, IconSettings } from "./Icons";
import type { TabId } from "./BottomNav";

function IconCow(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
      <path
        d="M7.2 8.2C6.1 6.6 5.2 5.4 4.4 5.1C5.6 5.8 6.5 7.1 7.1 8.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.8 8.2C17.9 6.6 18.8 5.4 19.6 5.1C18.4 5.8 17.5 7.1 16.9 8.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.2 9.2C8.8 8.2 10.2 7.4 12 7.4C13.8 7.4 15.2 8.2 15.8 9.2C16.6 10.5 16.8 12.2 16.4 14.1C15.9 16.4 14.3 18.2 12 18.2C9.7 18.2 8.1 16.4 7.6 14.1C7.2 12.2 7.4 10.5 8.2 9.2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M9.6 13.2C10.1 14.4 11 15.1 12 15.1C13 15.1 13.9 14.4 14.4 13.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="10.1" cy="11.1" r="0.85" fill="currentColor" />
      <circle cx="13.9" cy="11.1" r="0.85" fill="currentColor" />
      <path d="M10.4 19.2V20.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M13.6 19.2V20.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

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
        className="app-top-bar__btn"
        onClick={openShoppingList}
        aria-label="Lista de compras"
        title={
          user?.email
            ? "Lista de compras (sincronizada com a sua conta Google)"
            : "Lista de compras — entre com Google em Ajustes para sincronizar"
        }
      >
        <IconCart aria-hidden />
      </button>
      <button
        type="button"
        className="app-top-bar__btn"
        onClick={openVaquinhas}
        aria-label="Vaquinhas"
        title="Vaquinhas"
      >
        <IconCow />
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