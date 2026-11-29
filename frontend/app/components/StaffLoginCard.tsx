import { useState } from "react";
import { fetchCurrentStaff, loginStaff } from "../api/client";

export default function StaffLoginCard({ staff, onLoginSuccess, onLogout }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const tokenData = await loginStaff(email, password);
      const profile = await fetchCurrentStaff(tokenData.access_token);
      onLoginSuccess({
        token: tokenData.access_token,
        profile,
      });
      setPassword("");
    } catch (err) {
      setError(err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  }

  if (staff) {
    return (
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <strong>{staff.profile.full_name}</strong>{" "}
          <span className="badge badge-ok">{staff.profile.role}</span>
          <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>
            {staff.profile.email}
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onLogout}>
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <form className="card" onSubmit={handleSubmit}>
      <h2 style={{ marginTop: 0, marginBottom: "0.75rem", fontSize: "1.05rem" }}>
        Staff Sign In
      </h2>
      {error && <div className="alert-err" style={{ marginBottom: "0.85rem" }}>{error}</div>}
      <div className="filters-grid">
        <div className="field">
          <label htmlFor="staff-email">Work Email</label>
          <input
            id="staff-email"
            type="email"
            required
            placeholder="dr.kamau@domainhealthcare.co.ke"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="staff-password">Password</label>
          <input
            id="staff-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </div>
      </div>
    </form>
  );
}