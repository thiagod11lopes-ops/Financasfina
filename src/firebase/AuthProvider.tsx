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
import { clearGoogleRedirectPending, isGoogleRedirectPending } from "./loginRedirectState";
import { syncAccountMetaToFirestore } from "./syncAccountMeta";
import { isInstalledPwa, PWA_IOS_LOGIN_MESSAGE } from "../utils/pwa";
import { clearLocalAppData, setCloudSessionActive } from "../storage/cloudSession";

const AUTH_INIT_MAX_MS = 4_000;
const POPUP_USER_POLL_MS = 3_000;
const PERSISTENCE_MAX_MS = 1_500;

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
    return "Este endereço não está autorizado no Firebase. Use https://thiagod11lopes-ops.github.io/Financasfina/ ou adicione localhost (não 127.0.0.1) em Domínios autorizados.";
  }
  if (code === "auth/network-request-failed") {
    return "Sem ligação à internet ou a rede bloqueou o login. Verifique a Wi‑Fi e tente de novo.";
  }
  if (code === "auth/operation-not-allowed") {
    return "O login Google não está ativo no Firebase. Em Authentication → Sign-in method, ative Google.";
  }
  return e instanceof Error ? e.message : String(e);
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function waitForCurrentUser(
  auth: NonNullable<ReturnType<typeof getFirebaseAuth>>,
  maxMs: number,
): Promise<User | null> {
  if (auth.currentUser) return auth.currentUser;
  const step = 250;
  let waited = 0;
  while (waited < maxMs) {
    await waitMs(step);
    waited += step;
    if (auth.currentUser) return auth.currentUser;
  }
  return auth.currentUser;
}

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = useMemo(() => isFirebaseConfigured(), []);
  const [ready, setReady] = useState(false);
  const [authInitializing, setAuthInitializing] = useState(configured);
  const [user, setUser] = useState<User | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [keepSignedIn, setKeepSignedInState] = useState(() => getKeepSignedIn());
  const mountedRef = useRef(true);

  const applyUser = useCallback((u: User | null) => {
    if (!mountedRef.current) return;
    if (u) {
      setCloudSessionActive(true);
      clearGoogleRedirectPending();
      setLastError(null);
      setUser(u);
      setReady(true);
      setAuthInitializing(false);
      if (u.email) {
        void syncAccountMetaToFirestore(u.uid, u.email).catch((e) =>
          console.warn("[Finanças] syncAccountMeta", e),
        );
      }
      return;
    }
    setCloudSessionActive(false);
    setUser(null);
    setReady(true);
  }, []);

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
    mountedRef.current = true;
    if (!configured) {
      setAuthInitializing(false);
      setReady(true);
      return () => {
        mountedRef.current = false;
      };
    }
    const auth = getFirebaseAuth();
    if (!auth) {
      setLastError("Não foi possível iniciar a autenticação Firebase.");
      setAuthInitializing(false);
      setReady(true);
      return () => {
        mountedRef.current = false;
      };
    }

    if (window.location.hostname === "127.0.0.1") {
      setLastError(
        "Abra com http://localhost:5173/ (não 127.0.0.1) ou o site publicado — o Firebase rejeita 127.0.0.1.",
      );
    }

    let finished = false;
    const finishInit = () => {
      if (finished || !mountedRef.current) return;
      finished = true;
      setAuthInitializing(false);
      setReady(true);
    };

    const timeoutId = window.setTimeout(finishInit, AUTH_INIT_MAX_MS);

    void (async () => {
      try {
        if (typeof auth.authStateReady === "function") {
          await Promise.race([auth.authStateReady(), waitMs(AUTH_INIT_MAX_MS)]);
        }
        if (auth.currentUser) {
          applyUser(auth.currentUser);
          return;
        }
        if (isGoogleRedirectPending()) {
          try {
            const result = await Promise.race([
              resolveGoogleRedirectOnce(auth),
              waitMs(2_500).then(() => null),
            ]);
            if (result?.user) {
              applyUser(result.user);
              return;
            }
          } catch (e) {
            if (authErrorCode(e) !== "auth/no-auth-event") {
              console.warn("[Firebase auth redirect]", e);
            }
          } finally {
            clearGoogleRedirectPending();
          }
        } else {
          void resolveGoogleRedirectOnce(auth).catch(() => {
            /* ignore */
          });
        }
      } finally {
        finishInit();
      }
    })();

    const unsub = onAuthStateChanged(auth, (u) => {
      applyUser(u);
    });

    return () => {
      mountedRef.current = false;
      window.clearTimeout(timeoutId);
      unsub();
    };
  }, [configured, applyUser]);

  const signInWithGoogle = useCallback(async () => {
    setLastError(null);
    if (!configured) return;
    const auth = getFirebaseAuth();
    if (!auth) {
      setLastError("Não foi possível iniciar a autenticação Firebase.");
      return;
    }

    if (window.location.hostname === "127.0.0.1") {
      setLastError(
        "Troque para http://localhost:5173/ ou use https://thiagod11lopes-ops.github.io/Financasfina/.",
      );
      return;
    }

    try {
      const keep = getKeepSignedIn();
      await Promise.race([applyAuthPersistence(auth, keep), waitMs(PERSISTENCE_MAX_MS)]);

      const provider = new GoogleAuthProvider();
      // Sem prompt forçado quando «manter conectado» — no telemóvel o select_account costuma fechar o popup.
      if (!keep) {
        provider.setCustomParameters({ prompt: "select_account" });
      }

      try {
        const cred = await signInWithPopup(auth, provider);
        clearGoogleRedirectPending();
        if (cred.user) {
          applyUser(cred.user);
          return;
        }
      } catch (popupErr: unknown) {
        const recovered = await waitForCurrentUser(auth, POPUP_USER_POLL_MS);
        if (recovered) {
          clearGoogleRedirectPending();
          applyUser(recovered);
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
  }, [configured, applyUser]);

  const signOutUser = useCallback(async () => {
    setLastError(null);
    if (!configured) return;
    const auth = getFirebaseAuth();
    if (!auth) return;
    try {
      await signOut(auth);
      clearGoogleRedirectPending();
      clearLocalAppData({ wipeCloudDrafts: true });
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
