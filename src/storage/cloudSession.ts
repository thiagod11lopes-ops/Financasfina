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

/**
 * Limpa espelhos offline do domínio.
 * Por omissão **preserva** rascunhos/espelhos da nuvem (`financas-cloud-pending:` / `financas-cloud-mirror:`),
 * para não apagar dados quando a hidratação falha (ex.: quota Firestore).
 * Use `wipeCloudDrafts: true` só em logout / reset total.
 */
export function clearLocalAppData(opts?: { wipeCloudDrafts?: boolean }): void {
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
  if (!opts?.wipeCloudDrafts) return;

  const prefixes = ["financas-cloud-pending:", "financas-cloud-mirror:"];
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key && prefixes.some((p) => key.startsWith(p))) toRemove.push(key);
      }
      for (const key of toRemove) store.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}
