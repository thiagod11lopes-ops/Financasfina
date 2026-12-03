const REDIRECT_PENDING_KEY = "financas-google-redirect-pending";

/** Após isto, o «redirect a decorrer» deixa de bloquear o botão Entrar. */
const REDIRECT_PENDING_MAX_MS = 90_000;

export function markGoogleRedirectPending(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(REDIRECT_PENDING_KEY, String(Date.now()));
  } catch {
    /* */
  }
}

export function clearGoogleRedirectPending(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(REDIRECT_PENDING_KEY);
  } catch {
    /* */
  }
}

export function isGoogleRedirectPending(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = sessionStorage.getItem(REDIRECT_PENDING_KEY);
    if (raw == null) return false;
    const started = Number(raw);
    if (!Number.isFinite(started) || Date.now() - started > REDIRECT_PENDING_MAX_MS) {
      sessionStorage.removeItem(REDIRECT_PENDING_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
