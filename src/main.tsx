import { createRoot } from "react-dom/client";
import { FinanceProvider } from "./context/FinanceContext";
import { AuthProvider } from "./firebase/AuthProvider";
import { getFirebaseAuth, resolveGoogleRedirectOnce } from "./firebase/auth";
import { isFirebaseConfigured } from "./firebase/config";
import { UserDocCloudProvider } from "./firebase/userDocCloud";
import { TasksProvider } from "./tasks/TasksContext";
import {
  bindServiceWorkerMessages,
  registerFinancasServiceWorker,
} from "./utils/notifications";
import App from "./App";
import "./index.css";

if (isFirebaseConfigured()) {
  const auth = getFirebaseAuth();
  if (auth) void resolveGoogleRedirectOnce(auth);
}

void registerFinancasServiceWorker();
bindServiceWorkerMessages();

// Sem StrictMode: o double-mount quebra o restore/popup do Firebase Auth.
createRoot(document.getElementById("root")!).render(
  <AuthProvider>
    <FinanceProvider>
      <UserDocCloudProvider>
        <TasksProvider>
          <App />
        </TasksProvider>
      </UserDocCloudProvider>
    </FinanceProvider>
  </AuthProvider>,
);
