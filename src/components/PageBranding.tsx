import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../firebase/AuthProvider";
import { emailDisplayLabel } from "../utils/format";

type BrandCloudTone = "cloud" | "offline" | "default";

export function PageBranding() {
  const { configured, ready, user } = useAuth();
  const [online, setOnline] = useState(
    () => (typeof navigator !== "undefined" ? navigator.onLine : true),
  );

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    sync();
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  const tone: BrandCloudTone = useMemo(() => {
    if (!online) return "offline";
    if (configured && ready && user) return "cloud";
    return "default";
  }, [online, configured, ready, user]);

  const src = useMemo(() => {
    const base = import.meta.env.BASE_URL || "/";
    const prefix = base.endsWith("/") ? base : `${base}/`;
    return `${prefix}icone.png`;
  }, []);

  const title =
    tone === "cloud"
      ? "Online: dados na nuvem"
      : tone === "offline"
        ? "Offline: sem ligação à nuvem"
        : "Finanças";

  const emailLabel = user?.email ? emailDisplayLabel(user.email) : null;

  return (
    <div className="page-brand">
      <div
        className={`page-brand__frame page-brand__frame--${tone}`}
        title={title}
        aria-label={title}
      >
        <img
          className="page-brand__img"
          src={src}
          alt="Finanças"
          decoding="async"
          loading="eager"
        />
      </div>
      {emailLabel ? (
        <p className="page-brand__email" title={user?.email ?? undefined}>
          {emailLabel}
        </p>
      ) : null}
    </div>
  );
}
