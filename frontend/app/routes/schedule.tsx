import { useEffect, useState } from "react";
import { fetchDailySchedule, type ScheduleEntry } from "../api/client";
import { useStaffSession } from "../root";

function statusBadgeClass(status: string): string {
  if (status === "completed" || status === "treated") return "badge badge-ok";
  if (status === "cancelled" || status === "no_show") return "badge badge-err";
  return "badge badge-warn";
}

export default function DailyScheduleRoute() {
  const { staff } = useStaffSession();
  const today = new Date().toISOString().slice(0, 10);

  const [scheduleDate, setScheduleDate] = useState(today);
  const [doctorId, setDoctorId] = useState("");
  const [department, setDepartment] = useState("");
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadSchedule() {
    if (!staff?.token) return;
    setLoading(true);
    setError("");
    try {
      const rows = await fetchDailySchedule(staff.token, {
        scheduleDate,
        doctorId: doctorId ? Number(doctorId) : undefined,
        department,
      });
      setEntries(rows);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load daily schedule";
      setError(message);
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSchedule();
  }, [staff?.token, scheduleDate]);

  return (
    <section className="card">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "1rem",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "1.2rem" }}>Daily Treatment & Room Schedule</h1>
          <p style={{ margin: "0.25rem 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
            Chronological view of doctors, assigned rooms, and patient visits
          </p>
        </div>
      </div>

      {!staff?.token ? (
        <p style={{ color: "var(--text-secondary)", margin: 0 }}>
          Sign in above with a scheduling receptionist, receptionist, doctor, or admin account to view the schedule.
        </p>
      ) : (
        <>
          <div className="filters-grid" style={{ marginBottom: "1rem" }}>
            <div className="field">
              <label htmlFor="schedule-date">Date</label>
              <input
                id="schedule-date"
                type="date"
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="filter-doctor">Doctor ID (optional)</label>
              <input
                id="filter-doctor"
                type="number"
                min="1"
                placeholder="e.g. 7"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="filter-dept">Department (optional)</label>
              <input
                id="filter-dept"
                type="text"
                placeholder="e.g. Outpatient"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>
            <div>
              <button type="button" className="btn btn-primary" onClick={loadSchedule} disabled={loading}>
                {loading ? "Refreshing..." : "Apply Filters"}
              </button>
            </div>
          </div>

          {error && (
            <div className="alert-err" style={{ marginBottom: "1rem" }}>
              {error}
            </div>
          )}

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Patient</th>
                  <th>Doctor</th>
                  <th>Department</th>
                  <th>Room</th>
                  <th>Type</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ color: "var(--text-secondary)", textAlign: "center" }}>
                      {loading ? "Loading schedule..." : "No active appointments found for this filter."}
                    </td>
                  </tr>
                ) : (
                  entries.map((row) => (
                    <tr key={row.appointment_id}>
                      <td>
                        {new Date(row.scheduled_for).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td>
                        <strong>{row.patient_name}</strong> (#{row.patient_id})
                      </td>
                      <td>{row.doctor_name}</td>
                      <td>{row.department}</td>
                      <td>{row.treatment_room}</td>
                      <td>{row.appointment_type === "walk_in" ? "Walk-In" : "Scheduled"}</td>
                      <td>
                        <span className={statusBadgeClass(row.status)}>
                          {String(row.status).replace("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}