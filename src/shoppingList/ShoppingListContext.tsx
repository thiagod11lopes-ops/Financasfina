import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useUserDocCloud } from "../firebase/userDocCloud";
import type { ShoppingListItem, ShoppingListPersisted } from "./types";
import {
  loadShoppingList,
  markShoppingListDirty,
  newShoppingItemId,
  saveShoppingList,
  SHOPPING_LIST_SYNC_EVENT,
} from "./storage";

type ShoppingListCtx = {
  items: ShoppingListItem[];
  pendingCount: number;
  addItem: (name: string) => boolean;
  toggleItem: (id: string) => void;
  removeItem: (id: string) => void;
  clearDone: () => void;
  clearAll: () => void;
};

const ShoppingListContext = createContext<ShoppingListCtx | null>(null);

export function useShoppingList(): ShoppingListCtx {
  const ctx = useContext(ShoppingListContext);
  if (!ctx) throw new Error("useShoppingList must be used within ShoppingListProvider");
  return ctx;
}

export function ShoppingListProvider({ children }: { children: ReactNode }) {
  const cloud = useUserDocCloud();
  const [items, setItems] = useState<ShoppingListItem[]>(() => loadShoppingList().items);
  const skipPushRef = useRef(true);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    const sync = () => {
      skipPushRef.current = true;
      setItems(loadShoppingList().items);
    };
    window.addEventListener(SHOPPING_LIST_SYNC_EVENT, sync);
    return () => window.removeEventListener(SHOPPING_LIST_SYNC_EVENT, sync);
  }, []);

  const persistAndPush = useCallback(
    (next: ShoppingListItem[], immediate = false) => {
      const p: ShoppingListPersisted = { version: 1, items: next };
      saveShoppingList(p, { silent: true });
      markShoppingListDirty(true);
      if (immediate) cloud.pushShoppingListImmediate(p);
      else cloud.scheduleShoppingListPush(p);
    },
    [cloud],
  );

  useEffect(() => {
    if (skipPushRef.current) {
      skipPushRef.current = false;
      return;
    }
    persistAndPush(items, false);
  }, [items, persistAndPush]);

  useEffect(() => {
    const flush = () => persistAndPush(itemsRef.current, true);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, [persistAndPush]);

  const addItem = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    const exists = itemsRef.current.some(
      (i) => i.name.toLowerCase() === trimmed.toLowerCase() && !i.done,
    );
    if (exists) return false;
    setItems((prev) => [
      {
        id: newShoppingItemId(),
        name: trimmed,
        done: false,
        createdAt: Date.now(),
      },
      ...prev,
    ]);
    return true;
  }, []);

  const toggleItem = useCallback((id: string) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const clearDone = useCallback(() => {
    setItems((prev) => prev.filter((i) => !i.done));
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  const value = useMemo(
    () => ({
      items,
      pendingCount: items.filter((i) => !i.done).length,
      addItem,
      toggleItem,
      removeItem,
      clearDone,
      clearAll,
    }),
    [items, addItem, toggleItem, removeItem, clearDone, clearAll],
  );

  return <ShoppingListContext.Provider value={value}>{children}</ShoppingListContext.Provider>;
}
