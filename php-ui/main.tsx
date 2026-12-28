import { createRoot } from "react-dom/client";
import CenterApp from "../components/center-app";
import "../styles/center.css";

const page = window as Window & {
  CENTER_APP_BOOTSTRAP?: { userName: string; userEmail: string; role: "admin" | "manager" | "cashier" | "teacher"; permissions: import("../lib/permissions").PermissionKey[] };
  HP_CENTER_BOOTSTRAP?: { userName: string; userEmail: string; role: "admin" | "manager" | "cashier" | "teacher"; permissions: import("../lib/permissions").PermissionKey[]; employeeId?: number | null; signOutHref?: string };
};
const bootstrap = page.HP_CENTER_BOOTSTRAP ?? page.CENTER_APP_BOOTSTRAP;
const root = document.getElementById("center-app");
if (root && bootstrap) {
  createRoot(root).render(<CenterApp {...bootstrap} signOutHref={page.HP_CENTER_BOOTSTRAP?.signOutHref ?? "/auth/logout"} />);
}
