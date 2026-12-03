import { isInstalledPwa } from "./pwa";

export const OPEN_TASKS_EVENT = "financas-open-tasks";
export const NOTIFICATIONS_PREF_KEY = "financas-notifications-enabled-v1";
export const NOTIFICATIONS_SENT_KEY = "financas-notifications-sent-v1";

export type NotificationPermissionState = NotificationPermission | "unsupported";

function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const prefix = base.endsWith("/") ? base : `${base}/`;
  const clean = path.replace(/^\//, "");
  return `${prefix}${clean}`;
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
}

export function getNotificationPermission(): NotificationPermissionState {
  if (!notificationsSupported()) return "unsupported";
  return Notification.permission;
}

export function readNotificationsPrefEnabled(): boolean {
  try {
    return localStorage.getItem(NOTIFICATIONS_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeNotificationsPrefEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(NOTIFICATIONS_PREF_KEY, enabled ? "1" : "0");
  } catch {
    /* quota / privado */
  }
}

type SentMap = Record<string, true>;

function loadSentMap(): SentMap {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_SENT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as SentMap;
  } catch {
    return {};
  }
}

function saveSentMap(map: SentMap): void {
  try {
    localStorage.setItem(NOTIFICATIONS_SENT_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function dayBatchKey(day: string): string {
  return `${day}:__batch__`;
}

function taskKey(taskId: string, day: string): string {
  return `${day}:${taskId}`;
}

export function markTaskNotificationSent(taskId: string, day: string): void {
  const map = loadSentMap();
  map[taskKey(taskId, day)] = true;
  const pruned: SentMap = {};
  for (const [k, v] of Object.entries(map)) {
    if (k.startsWith(`${day}:`)) pruned[k] = v;
  }
  saveSentMap(pruned);
}

export function wasTaskNotificationSent(taskId: string, day: string): boolean {
  const map = loadSentMap();
  return !!map[taskKey(taskId, day)] || !!map[dayBatchKey(day)];
}

export function clearTaskNotificationSent(taskId: string, day: string): void {
  const map = loadSentMap();
  delete map[taskKey(taskId, day)];
  saveSentMap(map);
}

let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;

/** Regista o service worker (idempotente). Necessário para notificações em PWA. */
export function registerFinancasServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!notificationsSupported()) return Promise.resolve(null);
  if (swRegisterPromise) return swRegisterPromise;

  swRegisterPromise = (async () => {
    try {
      const reg = await navigator.serviceWorker.register(publicUrl("sw.js"), {
        scope: import.meta.env.BASE_URL || "/",
      });
      return reg;
    } catch (err) {
      console.warn("[Finanças] service worker", err);
      return null;
    }
  })();

  return swRegisterPromise;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (!notificationsSupported()) return "unsupported";
  await registerFinancasServiceWorker();
  if (Notification.permission === "granted") {
    writeNotificationsPrefEnabled(true);
    return "granted";
  }
  if (Notification.permission === "denied") return "denied";
  const result = await Notification.requestPermission();
  writeNotificationsPrefEnabled(result === "granted");
  return result;
}

export type TaskAlarmNotice = {
  id: string;
  title: string;
};

/**
 * Mostra notificação do sistema para tarefas com alarme ativo (uma vez por dia).
 * Funciona melhor com o app instalado como PWA e permissão concedida.
 */
export async function notifyTaskAlarms(alarms: TaskAlarmNotice[], day: string): Promise<void> {
  if (!notificationsSupported()) return;
  if (!readNotificationsPrefEnabled()) return;
  if (Notification.permission !== "granted") return;

  const pending = alarms.filter((a) => !wasTaskNotificationSent(a.id, day));
  if (pending.length === 0) return;

  const reg = (await registerFinancasServiceWorker()) ?? (await navigator.serviceWorker.getRegistration());
  const icon = publicUrl("icone-192.png");
  const home = publicUrl("");

  const title = pending.length === 1 ? "Tarefa para hoje" : `${pending.length} tarefas para hoje`;
  const body =
    pending.length === 1
      ? pending[0]!.title
      : pending
          .slice(0, 3)
          .map((a) => a.title)
          .join(" · ") + (pending.length > 3 ? "…" : "");
  const tag = `financas-tasks-${day}`;

  try {
    if (reg?.showNotification) {
      await reg.showNotification(title, {
        body,
        icon,
        badge: icon,
        tag,
        data: { url: home, taskId: pending[0]!.id },
      });
    } else {
      new Notification(title, { body, icon, tag });
    }
    const map = loadSentMap();
    map[dayBatchKey(day)] = true;
    for (const a of pending) map[taskKey(a.id, day)] = true;
    const pruned: SentMap = {};
    for (const [k, v] of Object.entries(map)) {
      if (k.startsWith(`${day}:`)) pruned[k] = v;
    }
    saveSentMap(pruned);
  } catch (err) {
    console.warn("[Finanças] notification", err);
  }
}

/** Fecha notificações do dia e limpa o marcador da tarefa. */
export async function dismissTaskSystemNotification(taskId: string, day: string): Promise<void> {
  clearTaskNotificationSent(taskId, day);
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.getNotifications) return;
    const list = await reg.getNotifications({ tag: `financas-tasks-${day}` });
    for (const n of list) n.close();
  } catch {
    /* ignore */
  }
}

export function bindServiceWorkerMessages(): () => void {
  if (!notificationsSupported()) return () => {};

  const onMessage = (event: MessageEvent) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if ((data as { type?: string }).type === "OPEN_TASKS") {
      window.dispatchEvent(new CustomEvent(OPEN_TASKS_EVENT, { detail: data }));
    }
  };

  navigator.serviceWorker.addEventListener("message", onMessage);
  return () => navigator.serviceWorker.removeEventListener("message", onMessage);
}

export function notificationsHelpText(): string {
  if (!notificationsSupported()) {
    return "Este navegador não suporta notificações web.";
  }
  if (isInstalledPwa()) {
    return "Com o app instalado, as tarefas do dia podem aparecer como notificação do sistema.";
  }
  return "Para receber melhor no celular, instale o Finanças na tela inicial (PWA) e ative as notificações.";
}
