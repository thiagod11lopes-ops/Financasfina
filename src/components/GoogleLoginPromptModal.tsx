import { useEffect, useState } from "react";
import { useAuth } from "../firebase/AuthProvider";
import { clearGoogleRedirectPending, isGoogleRedirectPending } from "../firebase/loginRedirectState";
import { PwaSafariLoginLink } from "./PwaSafariLoginLink";
import { shouldShowPwaSafariLoginHint } from "../utils/pwa";

const REDIRECT_TIMEOUT_MS = 8_000;

/** Login Google obrigatório: a app só abre com sessão ativa. */
export function useRequireGoogleLogin(): {
  blocked: boolean;
  loading: boolean;
  firebaseMissing: boolean;
} {
  const { configured, ready, authInitializing, user } = useAuth();
  const [redirectPending, setRedirectPending] = useState(isGoogleRedirectPending);

  useEffect(() => {
    if (user) {
      clearGoogleRedirectPending();
      setRedirectPending(false);
      return;
    }
    setRedirectPending(isGoogleRedirectPending());
  }, [user]);

  if (!configured) {
    return { blocked: true, loading: false, firebaseMissing: true };
  }

  const loading = !ready || authInitializing || (redirectPending && !user);
  const blocked = !user;

  return { blocked, loading, firebaseMissing: false };
}

export function GoogleLoginRequiredScreen({
  loading,
  firebaseMissing,
}: {
  loading: boolean;
  firebaseMissing: boolean;
}) {
  const { signInWithGoogle, lastError, keepSignedIn, setKeepSignedInPreference } = useAuth();
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const showPwaHint = shouldShowPwaSafariLoginHint();

  useEffect(() => {
    if (!busy) return;
    const id = window.setTimeout(() => {
      setBusy(false);
      clearGoogleRedirectPending();
      setLocalError(
        "O login com a Google não abriu. Se abriu pelo ícone do telemóvel, copie o endereço e use o Safari. Caso contrário, tente de novo.",
      );
    }, REDIRECT_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [busy]);

  useEffect(() => {
    if (loading) {
      setBusy(false);
      setLocalError(null);
    }
  }, [loading]);

  async function handleSignIn() {
    setLocalError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch {
      clearGoogleRedirectPending();
    } finally {
      setBusy(false);
    }
  }

  const errorText = localError ?? lastError;

  return (
    <div className="modal-backdrop login-prompt-backdrop login-gate-backdrop" role="presentation">
      <div
        className="modal-panel login-prompt-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="login-prompt-title"
        aria-describedby="login-prompt-desc"
      >
        <div className="modal-head">
          <div className="modal-head__text">
            <h2 id="login-prompt-title">Login obrigatório</h2>
            <p id="login-prompt-desc" className="login-prompt-modal__lead">
              {firebaseMissing
                ? "O Firebase não está configurado neste site. Sem login Google não é possível usar o Finanças."
                : loading
                  ? "A verificar a sua sessão…"
                  : "Para usar o Finanças e guardar os dados com segurança na nuvem, entre com a sua conta Google."}
              {!firebaseMissing && !loading && showPwaHint
                ? " Abriu pelo ícone no ecrã inicial? Tente entrar abaixo; se não funcionar, use o Safari."
                : null}
              {!firebaseMissing && !loading && !showPwaHint
                ? " No telemóvel pode abrir uma janela da Google — isso é normal."
                : null}
            </p>
          </div>
        </div>

        <div className="login-prompt-modal__body">
          {firebaseMissing ? (
            <div className="login-prompt-warning" role="note">
              <p>
                Configure as variáveis <strong>VITE_FIREBASE_*</strong> e publique o site de novo.
              </p>
            </div>
          ) : (
            <div className="login-prompt-warning" role="note">
              <p>
                <strong>Atenção:</strong> o uso sem conta Google foi desativado. Assim os seus dados
                ficam sempre ligados à sua conta e sincronizados no Firestore.
              </p>
            </div>
          )}

          {errorText ? <p className="login-prompt-modal__error">{errorText}</p> : null}

          {!firebaseMissing ? (
            <>
              <label className="checkbox-row login-keep-signed-in">
                <input
                  type="checkbox"
                  checked={keepSignedIn}
                  disabled={busy || loading}
                  onChange={(e) => setKeepSignedInPreference(e.target.checked)}
                />
                <span>
                  Manter conectado
                  <small>Reabre o app sem pedir login de novo neste aparelho.</small>
                </span>
              </label>
              <button
                type="button"
                className="settings-btn settings-btn--primary"
                disabled={busy || loading}
                onClick={() => void handleSignIn()}
              >
                {loading ? "A carregar…" : busy ? "A abrir Google…" : "Entrar com Google"}
              </button>
              {showPwaHint && errorText ? <PwaSafariLoginLink /> : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
