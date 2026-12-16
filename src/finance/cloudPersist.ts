import type { AppState } from "../types";
import { FINANCES_EMPTY_STATE, reviveAppStateFromUnknown } from "./reviveAppState";
import { stripUndefinedDeep } from "./stripUndefinedDeep";

const PENDING_KEY_PREFIX = "financas-cloud-pending:";
const MIRROR_KEY_PREFIX = "financas-cloud-mirror:";

type PendingEnvelope = {
  savedAt: number;
  state: AppState;
};

export function isAppStateEmpty(s: AppState): boolean {
  return (
    s.movements.length === 0 &&
    s.fixedAccounts.length === 0 &&
    s.variableAccounts.length === 0 &&
    s.recurringAccounts.length === 0 &&
    s.supermarket.length === 0 &&
    s.fuel.length === 0 &&
    s.futureIncomes.length === 0 &&
    s.patrimonyAssets.length === 0
  );
}

export function normalizeFinancePayload(state: AppState): AppState {
  return stripUndefinedDeep(reviveAppStateFromUnknown(state));
}

function pendingStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Migra rascunhos antigos de sessionStorage → localStorage (sobrevive a fechar o app). */
function readPendingRaw(uid: string): string | null {
  const key = PENDING_KEY_PREFIX + uid;
  const local = pendingStorage();
  if (local) {
    try {
      const fromLocal = local.getItem(key);
      if (fromLocal) return fromLocal;
    } catch {
      /* ignore */
    }
  }
  if (typeof sessionStorage === "undefined") return null;
  try {
    const fromSession = sessionStorage.getItem(key);
    if (fromSession && local) {
      try {
        local.setItem(key, fromSession);
        sessionStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    }
    return fromSession;
  } catch {
    return null;
  }
}

function parsePendingEnvelope(raw: string): PendingEnvelope | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;

    const maybe = parsed as { savedAt?: unknown; state?: unknown };
    // Formato novo: { savedAt, state }
    if (maybe.state != null && typeof maybe.state === "object") {
      const state = reviveAppStateFromUnknown(maybe.state);
      if (isAppStateEmpty(state)) return null;
      const savedAt =
        typeof maybe.savedAt === "number" && Number.isFinite(maybe.savedAt)
          ? maybe.savedAt
          : Date.now();
      return { savedAt, state };
    }

    // Formato antigo: AppState direto
    const state = reviveAppStateFromUnknown(parsed);
    if (isAppStateEmpty(state)) return null;
    return { savedAt: Date.now(), state };
  } catch {
    return null;
  }
}

export function readPendingCloudPayload(uid: string): AppState | null {
  const env = readPendingCloudEnvelope(uid);
  return env?.state ?? null;
}

export function readPendingCloudEnvelope(uid: string): PendingEnvelope | null {
  try {
    const raw = readPendingRaw(uid);
    if (!raw) return null;
    return parsePendingEnvelope(raw);
  } catch {
    return null;
  }
}

export function writePendingCloudPayload(uid: string, state: AppState): void {
  const local = pendingStorage();
  if (!local) return;
  try {
    const envelope: PendingEnvelope = {
      savedAt: Date.now(),
      state: normalizeFinancePayload(state),
    };
    local.setItem(PENDING_KEY_PREFIX + uid, JSON.stringify(envelope));
  } catch {
    /* quota / privado */
  }
}

export function clearPendingCloudPayload(uid: string): void {
  const key = PENDING_KEY_PREFIX + uid;
  const local = pendingStorage();
  if (local) {
    try {
      local.removeItem(key);
    } catch {
      /* ignore */
    }
  }
  if (typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

/** Último estado bom conhecido (não é apagado após sync bem-sucedido). */
export function writeCloudMirror(uid: string, state: AppState): void {
  const local = pendingStorage();
  if (!local) return;
  try {
    if (isAppStateEmpty(state)) return;
    const envelope: PendingEnvelope = {
      savedAt: Date.now(),
      state: normalizeFinancePayload(state),
    };
    local.setItem(MIRROR_KEY_PREFIX + uid, JSON.stringify(envelope));
  } catch {
    /* quota / privado */
  }
}

export function readCloudMirror(uid: string): AppState | null {
  try {
    const local = pendingStorage();
    if (!local) return null;
    const raw = local.getItem(MIRROR_KEY_PREFIX + uid);
    if (!raw) return null;
    return parsePendingEnvelope(raw)?.state ?? null;
  } catch {
    return null;
  }
}

export function emptyFinanceState(): AppState {
  return { ...FINANCES_EMPTY_STATE };
}
