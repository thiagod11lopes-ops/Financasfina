/** Chaves de domínio que o app já usou em localStorage (não inclui sessão Auth). */
export const LOCAL_APP_DATA_KEYS = [
  "financas-app-v1",
  "financas-agenda-v1",
  "financas-users-v1",
  "financas-dashboard-month-tabs-v1",
  "financas-tasks-v1",
  "vaquinhas:v4",
  "vaquinhas:v3",
  "vaquinhas:v2",
  "financas-shopping-list-v1",
  "lista-compras:syncPrefs",
  "lista-compras:financasAccountEmail",
] as const;

let cloudSessionActive = false;

/** Sessão Google ativa: dados vêm só do Firebase (sem persistir domínio no localStorage). */
export function setCloudSessionActive(active: boolean): void {
  cloudSessionActive = active;
}

export function isCloudSessionActive(): boolean {
  return cloudSessionActive;
}

const EXTRA_PENDING_KEYS = [
  "financas-shopping-list-cloud-pending",
  "vaquinhas-cloud-pending",
] as const;

export function clearLocalAppData(): void {
  if (typeof window === "undefined") return;
  for (const key of LOCAL_APP_DATA_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* privado / quota */
    }
  }
  for (const key of EXTRA_PENDING_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith("financas-cloud-pending:")) toRemove.push(key);
    }
    for (const key of toRemove) window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith("financas-cloud-pending:")) toRemove.push(key);
    }
    for (const key of toRemove) window.sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
