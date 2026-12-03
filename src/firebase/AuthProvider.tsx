import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { applyAuthPersistence, getFirebaseAuth, resolveGoogleRedirectOnce } from "./auth";
import { isFirebaseConfigured } from "./config";
import { getKeepSignedIn, setKeepSignedIn } from "./keepSignedIn";
import {
  clearGoogleRedirectPending,
  isGoogleRedirectPending,
} from "./loginRedirectState";
import { syncAccountMetaToFirestore } from "./syncAccountMeta";
import { isInstalledPwa, PWA_IOS_LOGIN_MESSAGE } from "../utils/pwa";
import { clearLocalAppData, setCloudSessionActive } from "../storage/cloudSession";

const AUTH_INIT_TIMEOUT_MS = 8_000;

function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function isSafariBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|Edg|OPR/i.test(ua);
}

function authErrorCode(e: unknown): string {
  if (typeof e === "object" && e !== null && "code" in e) {
    return String((e as { code: string }).code);
  }
  return "";
}

function formatAuthError(e: unknown): string {
  const code = authErrorCode(e);
  if (code === "auth/cancelled-popup-request") {
    return "O login foi interrompido. Toque outra vez em «Entrar com Google».";
  }
  if (code === "auth/popup-blocked-by-browser") {
    return "O browser bloqueou a janela de login. Permita pop-ups para este site e tente de novo.";
  }
  if (code === "auth/popup-closed-by-user") {
    return "A janela da Google fechou antes de concluir. Toque outra vez em «Entrar com Google» e aguarde até voltar ao app.";
  }
  if (code === "auth/unauthorized-domain") {
    return "Este endereço do site não está autorizado no Firebase. Em Authentication → Domínios autorizados, adicione thiagod11lopes-ops.github.io.";
  }
  if (code === "auth/network-request-failed") {
    return "Sem ligação à internet ou a rede bloqueou o login. Verifique a Wi‑Fi e tente de novo.";
  }
  if (code === "auth/operation-not-allowed") {
    return "O login Google não está ativo no Firebase. Em Authentication → Sign-in method, ative Google.";
  }
  return e instanceof Error ? e.message : String(e);
}

const REDIRECT_FAIL_HINT =
  "O login por redirecionamento não funciona bem neste site (GitHub Pages). Toque em «Entrar com Google» — abre uma janela da Google e volta ao app.";

type AuthContextValue = {
  configured: boolean;
  ready: boolean;
  authInitializing: boolean;
  user: User | null;
  keepSignedIn: boolean;
  setKeepSignedInPreference: (value: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  lastError: string | null;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = useMemo(() => isFirebaseConfigured(), []);
  const [ready, setReady] = useState(false);
  const [authInitializing, setAuthInitializing] = useState(configured);
  const [user, setUser] = useState<User | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [keepSignedIn, setKeepSignedInState] = useState(() => getKeepSignedIn());

  const setKeepSignedInPreference = useCallback((value: boolean) => {
    setKeepSignedIn(value);
    setKeepSignedInState(value);
    const auth = getFirebaseAuth();
    if (auth) {
      void applyAuthPersistence(auth, value).catch((e) =>
        console.warn("[Firebase] applyAuthPersistence", e),
      );
    }
  }, []);

  useEffect(() => {
    if (!configured) {
      setAuthInitializing(false);
      setReady(true);
      return;
    }
    const auth = getFirebaseAuth();
    if (!auth) {
      setLastError("Não foi possível iniciar a autenticação Firebase.");
      setAuthInitializing(false);
      setReady(true);
      return;
    }

    let cancelled = false;
    let finished = false;

    const finishAuthInit = () => {
      if (cancelled || finished) return;
      finished = true;
      setAuthInitializing(false);
    };

    const timeoutId = window.setTimeout(() => {
      if (!auth.currentUser) clearGoogleRedirectPending();
      finishAuthInit();
    }, AUTH_INIT_TIMEOUT_MS);

    // Persistência «manter conectado» só no login / preferência — evita corrida com o restore.
    if (!getKeepSignedIn()) {
      void applyAuthPersistence(auth, false).catch((e) =>
        console.warn("[Firebase] applyAuthPersistence init", e),
      );
    }

    const wasRedirectPending = isGoogleRedirectPending();

    void resolveGoogleRedirectOnce(auth)
      .then((result) => {
        if (cancelled) return;
        if (result?.user) {
          clearGoogleRedirectPending();
          return;
        }
        if (wasRedirectPending) {
          clearGoogleRedirectPending();
          setLastError(REDIRECT_FAIL_HINT);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const code = authErrorCode(e);
        if (code !== "auth/no-auth-event") {
          setLastError(formatAuthError(e));
          console.warn("[Firebase auth redirect]", e);
        }
        clearGoogleRedirectPending();
      })
      .finally(() => {
        if (!cancelled) finishAuthInit();
      });

    const unsub = onAuthStateChanged(auth, (u) => {
      if (cancelled) return;
      if (u) {
        setCloudSessionActive(true);
        clearGoogleRedirectPending();
        setLastError(null);
      } else {
        setCloudSessionActive(false);
      }
      setUser(u);
      setReady(true);
      if (u) {
        finishAuthInit();
        if (u.email) {
          void syncAccountMetaToFirestore(u.uid, u.email).catch((e) =>
            console.warn("[Finanças] syncAccountMeta", e),
          );
        }
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      unsub();
    };
  }, [configured]);

  const signInWithGoogle = useCallback(async () => {
    setLastError(null);
    if (!configured) return;
    const auth = getFirebaseAuth();
    if (!auth) {
      setLastError("Não foi possível iniciar a autenticação Firebase.");
      return;
    }
    try {
      const keep = getKeepSignedIn();
      await applyAuthPersistence(auth, keep);

      const provider = new GoogleAuthProvider();
      if (!keep) {
        provider.setCustomParameters({ prompt: "select_account" });
      }

      /**
       * Sempre popup (com browserPopupRedirectResolver).
       * signInWithRedirect falha de forma silenciosa no GitHub Pages / Chrome atual
       * (getRedirectResult volta null → loop «verificar sessão» → login).
       */
      try {
        const cred = await signInWithPopup(auth, provider);
        clearGoogleRedirectPending();
        if (cred.user) {
          setUser(cred.user);
          setCloudSessionActive(true);
          setLastError(null);
        }
      } catch (popupErr: unknown) {
        // Chrome Android por vezes fecha o popup após sucesso e ainda assim lança erro.
        await waitMs(900);
        if (auth.currentUser) {
          clearGoogleRedirectPending();
          setUser(auth.currentUser);
          setCloudSessionActive(true);
          setLastError(null);
          return;
        }

        clearGoogleRedirectPending();
        const code = authErrorCode(popupErr);
        if ((isIOSDevice() && isInstalledPwa()) || (isSafariBrowser() && code.startsWith("auth/popup"))) {
          setLastError(PWA_IOS_LOGIN_MESSAGE);
          return;
        }
        setLastError(formatAuthError(popupErr));
      }
    } catch (e) {
      clearGoogleRedirectPending();
      setLastError(formatAuthError(e));
    }
  }, [configured]);

  const signOutUser = useCallback(async () => {
    setLastError(null);
    if (!configured) return;
    const auth = getFirebaseAuth();
    if (!auth) return;
    try {
      await signOut(auth);
      clearGoogleRedirectPending();
      clearLocalAppData();
      setCloudSessionActive(false);
      setUser(null);
    } catch (e) {
      setLastError(formatAuthError(e));
    }
  }, [configured]);

  const value = useMemo(
    () => ({
      configured,
      ready,
      authInitializing,
      user,
      keepSignedIn,
      setKeepSignedInPreference,
      signInWithGoogle,
      signOutUser,
      lastError,
    }),
    [
      configured,
      ready,
      authInitializing,
      user,
      keepSignedIn,
      setKeepSignedInPreference,
      signInWithGoogle,
      signOutUser,
      lastError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
