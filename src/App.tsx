import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BottomNav, type BottomTabId, type TabId } from "./components/BottomNav";
import { AppTopBar } from "./components/AppTopBar";
import { Dashboard } from "./components/Dashboard";
import { MovementsView } from "./components/MovementsView";
import { AccountsView } from "./components/AccountsView";
import { FutureIncomesView } from "./components/FutureIncomesView";
import { PatrimonyView } from "./components/PatrimonyView";
import { SettingsView } from "./components/SettingsView";
import { TaskAlarmBanner } from "./components/TaskAlarmBanner";
import { TasksModal } from "./components/TasksModal";
import {
  GoogleLoginRequiredScreen,
  useRequireGoogleLogin,
} from "./components/GoogleLoginPromptModal";
import { useFinance } from "./context/FinanceContext";
import { ShoppingListApp } from "./shoppingList/ShoppingListApp";
import { VaquinhasApp } from "./vaquinhas/VaquinhasApp";
import { OPEN_TASKS_EVENT } from "./utils/notifications";

function toBottomTab(tab: TabId): BottomTabId | null {
  if (tab === "settings") return null;
  return tab;
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/$/, "") || "/";
}

function isVaquinhasPath(pathname: string): boolean {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const path = normalizePath(pathname);
  return path === `${base}/vaquinhas` || path.startsWith(`${base}/vaquinhas/`);
}

function isComprasPath(pathname: string): boolean {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const path = normalizePath(pathname);
  return path === `${base}/compras` || path.startsWith(`${base}/compras/`);
}

function RequireGoogleLogin({ children }: { children: ReactNode }) {
  const gate = useRequireGoogleLogin();
  if (gate.blocked) {
    return (
      <GoogleLoginRequiredScreen loading={gate.loading} firebaseMissing={gate.firebaseMissing} />
    );
  }
  return children;
}

function FinancasShell() {
  const [tab, setTab] = useState<TabId>("home");
  const { refreshFinanceFromCloud } = useFinance();

  useEffect(() => {
    if (tab !== "accounts" && tab !== "futureIncome" && tab !== "patrimony" && tab !== "home" && tab !== "flow") {
      return;
    }
    refreshFinanceFromCloud();
  }, [tab, refreshFinanceFromCloud]);

  /** Notificação / banner: sai do Início ao abrir tarefas. */
  const leaveHomeForTasks = useCallback(() => {
    if (tab === "home") setTab("flow");
  }, [tab]);

  useEffect(() => {
    const onOpen = () => leaveHomeForTasks();
    window.addEventListener(OPEN_TASKS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TASKS_EVENT, onOpen);
  }, [leaveHomeForTasks]);

  return (
    <>
      <TaskAlarmBanner onOpenTasks={leaveHomeForTasks} />
      <TasksModal />
      <main className="app-shell">
        <AppTopBar activeTab={tab} onNavigate={setTab} />
        <section className="app-tab-panel" hidden={tab !== "home"} aria-label="Início">
          <Dashboard visible={tab === "home"} />
        </section>
        <section className="app-tab-panel" hidden={tab !== "flow"} aria-label="Fluxo de caixa">
          <MovementsView />
        </section>
        <section className="app-tab-panel" hidden={tab !== "accounts"} aria-label="Contas">
          <AccountsView visible={tab === "accounts"} />
        </section>
        <section className="app-tab-panel" hidden={tab !== "futureIncome"} aria-label="Entradas futuras">
          <FutureIncomesView />
        </section>
        <section className="app-tab-panel" hidden={tab !== "patrimony"} aria-label="Patrimônio">
          <PatrimonyView />
        </section>
        <section className="app-tab-panel" hidden={tab !== "settings"} aria-label="Ajustes">
          <SettingsView visible={tab === "settings"} />
        </section>
      </main>
      <BottomNav active={toBottomTab(tab)} onChange={setTab} />
    </>
  );
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const sync = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  let body = <FinancasShell />;
  if (isVaquinhasPath(pathname)) body = <VaquinhasApp />;
  else if (isComprasPath(pathname)) body = <ShoppingListApp />;

  return <RequireGoogleLogin>{body}</RequireGoogleLogin>;
}
