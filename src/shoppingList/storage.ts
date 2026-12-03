import { isCloudSessionActive } from "../storage/cloudSession";
import { loadTasks } from "../tasks/persist";
import type { ShoppingListItem, ShoppingListPersisted } from "./types";

const KEY = "financas-shopping-list-v1";
const PENDING_KEY = "financas-shopping-list-cloud-pending";

export const SHOPPING_LIST_SYNC_EVENT = "financas-shopping-list-sync";

let memoryList: ShoppingListPersisted | null = null;
let dirtyList = false;

export function emptyShoppingList(): ShoppingListPersisted {
  return { version: 1, items: [] };
}

function normalizeItem(raw: unknown): ShoppingListItem | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<ShoppingListItem>;
  const name = typeof p.name === "string" ? p.name.trim() : "";
  if (!name) return null;
  const id =
    typeof p.id === "string" && p.id.trim()
      ? p.id.trim()
      : `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    name,
    done: !!p.done,
    createdAt: typeof p.createdAt === "number" && Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
  };
}

export function reviveShoppingListFromUnknown(raw: unknown): ShoppingListPersisted {
  if (!raw || typeof raw !== "object") return emptyShoppingList();
  try {
    const p = raw as Partial<ShoppingListPersisted>;
    const items = Array.isArray(p.items)
      ? p.items.map(normalizeItem).filter((x): x is ShoppingListItem => !!x)
      : [];
    return { version: 1, items };
  } catch {
    return emptyShoppingList();
  }
}

/** Se a lista unificada estiver vazia, importa prioridades antigas das Tarefas. */
function migrateFromTasksPriority(): ShoppingListPersisted {
  try {
    const tasks = loadTasks();
    const sorted = [...tasks.shoppingPriority].sort((a, b) => a.order - b.order);
    if (sorted.length === 0) return emptyShoppingList();
    return {
      version: 1,
      items: sorted.map((s, i) => ({
        id: s.id || `mig-${i}`,
        name: s.text,
        done: false,
        createdAt: Date.now() + i,
      })),
    };
  } catch {
    return emptyShoppingList();
  }
}

export function loadShoppingList(): ShoppingListPersisted {
  if (isCloudSessionActive()) {
    if (memoryList?.items?.length) {
      return reviveShoppingListFromUnknown(memoryList);
    }
    const pending = readShoppingListPending();
    if (pending?.items.length) return pending;
    return emptyShoppingList();
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const migrated = migrateFromTasksPriority();
      if (migrated.items.length > 0) {
        saveShoppingList(migrated, { silent: true });
        return migrated;
      }
      return emptyShoppingList();
    }
    return reviveShoppingListFromUnknown(JSON.parse(raw));
  } catch {
    return emptyShoppingList();
  }
}

export function saveShoppingList(
  data: ShoppingListPersisted,
  opts?: { silent?: boolean; fromCloud?: boolean },
): void {
  const next = reviveShoppingListFromUnknown(data);
  memoryList = next;
  if (opts?.fromCloud) {
    dirtyList = false;
    clearShoppingListPending();
  } else if (isCloudSessionActive()) {
    dirtyList = true;
    writeShoppingListPending(next);
  } else {
    dirtyList = true;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* quota */
    }
  }
  if (!opts?.silent) {
    window.dispatchEvent(new Event(SHOPPING_LIST_SYNC_EVENT));
  }
}

export function clearShoppingListMemory(): void {
  memoryList = null;
  dirtyList = false;
}

export function markShoppingListDirty(v: boolean): void {
  dirtyList = v;
}

export function isShoppingListDirty(): boolean {
  return dirtyList;
}

export function writeShoppingListPending(data: ShoppingListPersisted): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

export function clearShoppingListPending(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
}

export function readShoppingListPending(): ShoppingListPersisted | null {
  try {
    let raw = localStorage.getItem(PENDING_KEY);
    if (!raw) {
      raw = sessionStorage.getItem(PENDING_KEY);
      if (raw) {
        try {
          localStorage.setItem(PENDING_KEY, raw);
          sessionStorage.removeItem(PENDING_KEY);
        } catch {
          /* ignore */
        }
      }
    }
    if (!raw) return null;
    return reviveShoppingListFromUnknown(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function newShoppingItemId(): string {
  return `shop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
