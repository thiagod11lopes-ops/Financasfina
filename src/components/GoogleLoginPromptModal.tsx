import { useEffect, useState } from "react";
import { useAuth } from "../firebase/AuthProvider";
import { clearGoogleRedirectPending } from "../firebase/loginRedirectState";
import { PwaSafariLoginLink } from "./PwaSafariLoginLink";
import { shouldShowPwaSafariLoginHint } from "../utils/pwa";

/** Login Google obrigatório: a app só abre com sessão ativa. */
export function useRequireGoogleLogin(): {
  blocked: boolean;
  loading: boolean;
  firebaseMissing: boolean;
} {
  const { configured, ready, authInitializing, user } = useAuth();

  if (!configured) {
    return { blocked: true, loading: false, firebaseMissing: true };
  }

  // Só «verificar sessão» no arranque — nunca depois de um clique em Entrar.
  const loading = (!ready || authInitializing) && !user;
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
  const { signInWithGoogle, lastError, keepSignedIn, setKeepSignedInPreference, user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const showPwaHint = shouldShowPwaSafariLoginHint();

  useEffect(() => {
    if (user) {
      setBusy(false);
      setLocalError(null);
    }
  }, [user]);

  async function handleSignIn() {
    setLocalError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch {
      clearGoogleRedirectPending();
      setLocalError("Não foi possível concluir o login. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  const errorText = localError ?? lastError;
  const buttonLabel = loading
    ? "A verificar sessão…"
    : busy
      ? "A abrir Google…"
      : "Entrar com Google";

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
                  ? "A verificar a sua sessão guardada…"
                  : "Para usar o Finanças e guardar os dados com segurança na nuvem, entre com a sua conta Google."}
              {!firebaseMissing && !loading && showPwaHint
                ? " Abriu pelo ícone no ecrã inicial? Tente entrar abaixo; se não funcionar, use o Safari."
                : null}
              {!firebaseMissing && !loading && !showPwaHint
                ? " Vai abrir uma janela da Google — escolha a conta e aguarde voltar ao app."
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
                {buttonLabel}
              </button>
              {!loading ? (
                <p className="login-prompt-modal__hint">
                  Depois de entrar, o indicador{" "}
                  <span className="login-prompt-modal__nuvem">Nuvem</span> fica verde no topo.
                </p>
              ) : null}
              {showPwaHint ? <PwaSafariLoginLink /> : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
