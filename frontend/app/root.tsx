import { useEffect, useState } from "react";
import {
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
  useOutletContext,
} from "react-router";
import type { StaffSession } from "./api/client";
import StaffLoginCard from "./components/StaffLoginCard";
import "./styles/theme.css";

const STORAGE_KEY = "domain_healthcare_staff_session";

export interface AppOutletContext {
  staff: StaffSession | null;
}

export function useStaffSession() {
  return useOutletContext<AppOutletContext>();
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Domain Healthcare — Hospital Management</title>
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const [staff, setStaff] = useState<StaffSession | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        setStaff(JSON.parse(saved) as StaffSession);
      } catch {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  function handleLoginSuccess(session: StaffSession) {
    setStaff(session);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }

  function handleLogout() {
    setStaff(null);
    window.localStorage.removeItem(STORAGE_KEY);
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          <span>Domain Healthcare</span>
        </div>

        <nav className="nav-links">
          <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Daily Schedule
          </NavLink>
          <NavLink to="/appointments" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Appointments & Walk-Ins
          </NavLink>
          <NavLink to="/treatment" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Doctor Treatment
          </NavLink>
          <NavLink to="/billing" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Billing & Payments
          </NavLink>
        </nav>
      </header>

      <main className="container">
        <StaffLoginCard
          staff={staff}
          onLoginSuccess={handleLoginSuccess}
          onLogout={handleLogout}
        />
        <Outlet context={{ staff } satisfies AppOutletContext} />
      </main>
    </>
  );
}