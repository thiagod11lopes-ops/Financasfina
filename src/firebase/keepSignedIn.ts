const KEY = "financas-keep-signed-in";

/** Preferência padrão: manter sessão Google entre visitas. */
export function getKeepSignedIn(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw == null) return true;
    return raw === "1" || raw === "true";
  } catch {
    return true;
  }
}

export function setKeepSignedIn(value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, value ? "1" : "0");
  } catch {
    /* quota / privado */
  }
}
