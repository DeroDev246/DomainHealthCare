import { useEffect, useState } from "react";
import {
  cancelAppointment,
  createAppointment,
  fetchDailySchedule,
  rescheduleAppointment,
  type AppointmentResponse,
  type ScheduleEntry,
} from "../api/client";
import { useStaffSession } from "../root";

const formatKES = (value?: number | string | null): string =>
  Number(value ?? 0).toLocaleString();

const ALLOWED_ROLES = new Set(["admin", "receptionist", "scheduling_receptionist"]);

function toLocalDateTimeInput(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function statusBadgeClass(status: string): string {
  if (status === "completed" || status === "treated") return "badge badge-ok";
  if (status === "cancelled" || status === "no_show") return "badge badge-err";
  return "badge badge-warn";
}

export default function AppointmentsRoute() {
  const { staff } = useStaffSession();
  const canManage = Boolean(staff && ALLOWED_ROLES.has(staff.profile.role));

  // Book / Walk-in form state
  const [appointmentType, setAppointmentType] = useState<"scheduled" | "walk_in">("scheduled");
  const [patientId, setPatientId] = useState("101");
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("+2547");
  const [doctorId, setDoctorId] = useState("7");
  const [doctorName, setDoctorName] = useState("Dr. Samuel Kamau");
  const [department, setDepartment] = useState("Outpatient");
  const [treatmentRoom, setTreatmentRoom] = useState("Room A");
  const [scheduledFor, setScheduledFor] = useState(() => toLocalDateTimeInput(new Date()));
  const [consultationFee, setConsultationFee] = useState("1500");

  // Reschedule form state
  const [rescheduleId, setRescheduleId] = useState("");
  const [newScheduledFor, setNewScheduledFor] = useState(() => toLocalDateTimeInput(new Date()));
  const [newRoom, setNewRoom] = useState("");

  // Cancel / No-show form state
  const [cancelId, setCancelId] = useState("");
  const [cancelReason, setCancelReason] = useState("Patient requested cancellation");
  const [applyPenalty, setApplyPenalty] = useState(false);

  // Feedback & quick queue state
  const [queueDate, setQueueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [queue, setQueue] = useState<ScheduleEntry[]>([]);
  const [lastResult, setLastResult] = useState<AppointmentResponse | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function refreshQueue(targetDate = queueDate) {
    if (!staff?.token) return;
    try {
      const rows = await fetchDailySchedule(staff.token, { scheduleDate: targetDate });
      setQueue(rows);
    } catch {
      setQueue([]);
    }
  }

  useEffect(() => {
    refreshQueue();
  }, [staff?.token, queueDate]);

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!staff?.token) return;
    setBanner(null);
    setSubmitting(true);

    try {
      const isoDateTime = new Date(scheduledFor).toISOString();
      const created = await createAppointment(staff.token, {
        patient_id: Number(patientId),
        patient_name: patientName.trim(),
        patient_phone: patientPhone.trim(),
        doctor_id: Number(doctorId),
        doctor_name: doctorName.trim(),
        department: department.trim(),
        treatment_room: treatmentRoom.trim(),
        scheduled_for: isoDateTime,
        appointment_type: appointmentType,
        consultation_fee: Number(consultationFee),
      });

      setLastResult(created);
      setBanner({
        type: "ok",
        text: `${
          created.appointment_type === "walk_in" ? "Walk-in" : "Appointment"
        } #${created.id} created for ${created.patient_name} (${created.status}).`,
      });
      setPatientName("");
      const createdDate = isoDateTime.slice(0, 10);
      setQueueDate(createdDate);
      await refreshQueue(createdDate);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not create appointment";
      setBanner({ type: "err", text: message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRescheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!staff?.token || !rescheduleId) return;
    setBanner(null);
    setSubmitting(true);

    try {
      const updated = await rescheduleAppointment(staff.token, Number(rescheduleId), {
        new_scheduled_for: new Date(newScheduledFor).toISOString(),
        new_treatment_room: newRoom.trim() || undefined,
      });

      setLastResult(updated);
      setBanner({
        type: "ok",
        text: `Appointment #${updated.id} rescheduled to ${new Date(
          updated.scheduled_for
        ).toLocaleString()} (${updated.treatment_room}).`,
      });
      await refreshQueue();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Reschedule failed";
      setBanner({ type: "err", text: message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!staff?.token || !cancelId) return;
    setBanner(null);
    setSubmitting(true);

    try {
      const cancelled = await cancelAppointment(staff.token, Number(cancelId), {
        reason: cancelReason.trim(),
        apply_no_show_penalty: applyPenalty,
      });

      setLastResult(cancelled);
      setBanner({
        type: "ok",
        text: `Appointment #${cancelled.id} marked ${cancelled.status}${
          cancelled.no_show_penalty > 0
            ? ` (No-show penalty: KES ${formatKES(cancelled.no_show_penalty)})`
            : ""
        }.`,
      });
      await refreshQueue();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Cancellation failed";
      setBanner({ type: "err", text: message });
    } finally {
      setSubmitting(false);
    }
  }

  function selectAppointmentForAction(entry: ScheduleEntry) {
    const idStr = String(entry.appointment_id);
    setRescheduleId(idStr);
    setNewRoom(entry.treatment_room);
    setNewScheduledFor(toLocalDateTimeInput(new Date(entry.scheduled_for)));
    setCancelId(idStr);
  }

  if (!staff?.token) {
    return (
      <section className="card">
        <h1 style={{ marginTop: 0, fontSize: "1.2rem" }}>Appointments & Walk-Ins</h1>
        <p style={{ color: "var(--text-secondary)", marginBottom: 0 }}>
          Sign in above with a receptionist, scheduling receptionist, or admin account to book or manage visits.
        </p>
      </section>
    );
  }

  if (!canManage) {
    return (
      <section className="card">
        <h1 style={{ marginTop: 0, fontSize: "1.2rem" }}>Appointments & Walk-Ins</h1>
        <div className="alert-err">
          Signed in as <strong>{staff.profile.role}</strong>. Only receptionists, scheduling receptionists, and admins can create or modify appointments.
        </div>
      </section>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      {banner && (
        <div
          className={banner.type === "err" ? "alert-err" : "card"}
          style={
            banner.type === "ok"
              ? {
                  background: "var(--status-ok-bg)",
                  color: "var(--status-ok-fg)",
                  borderColor: "var(--status-ok-fg)",
                  fontWeight: 600,
                }
              : undefined
          }
        >
          {banner.text}
        </div>
      )}

      {/* 1. Book Scheduled Visit or Register Walk-In */}
      <form className="card" onSubmit={handleCreateSubmit}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "1rem",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: "1.2rem" }}>New Appointment / Walk-In</h1>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
              Scheduled visits start as <strong>booked</strong>; walk-ins start immediately as{" "}
              <strong>checked_in</strong>.
            </p>
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              type="button"
              className={`btn ${appointmentType === "scheduled" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setAppointmentType("scheduled")}
            >
              Scheduled Visit
            </button>
            <button
              type="button"
              className={`btn ${appointmentType === "walk_in" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => {
                setAppointmentType("walk_in");
                setScheduledFor(toLocalDateTimeInput(new Date()));
              }}
            >
              Walk-In Patient
            </button>
          </div>
        </div>

        <div className="filters-grid">
          <div className="field">
            <label htmlFor="appt-patient-id">Patient ID</label>
            <input
              id="appt-patient-id"
              type="number"
              min="1"
              required
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-patient-name">Patient Full Name</label>
            <input
              id="appt-patient-name"
              type="text"
              required
              placeholder="e.g. Brian Mutua"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-patient-phone">Patient Phone</label>
            <input
              id="appt-patient-phone"
              type="text"
              required
              placeholder="+254711000101"
              value={patientPhone}
              onChange={(e) => setPatientPhone(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-doctor-id">Doctor ID</label>
            <input
              id="appt-doctor-id"
              type="number"
              min="1"
              required
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-doctor-name">Doctor Name</label>
            <input
              id="appt-doctor-name"
              type="text"
              required
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-dept">Department</label>
            <input
              id="appt-dept"
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-room">Treatment Room</label>
            <input
              id="appt-room"
              type="text"
              required
              value={treatmentRoom}
              onChange={(e) => setTreatmentRoom(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-datetime">Date & Time</label>
            <input
              id="appt-datetime"
              type="datetime-local"
              required
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="appt-fee">Consultation Fee (KES)</label>
            <input
              id="appt-fee"
              type="number"
              min="0"
              step="50"
              required
              value={consultationFee}
              onChange={(e) => setConsultationFee(e.target.value)}
            />
          </div>
        </div>

        <div style={{ marginTop: "1rem", display: "flex", justifyContent: "flex-end" }}>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? "Saving..."
              : appointmentType === "walk_in"
              ? "Check In Walk-In"
              : "Book Appointment"}
          </button>
        </div>
      </form>

      {/* 2. Reschedule & Cancel / No-Show Side-by-Side */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "1.25rem",
        }}
      >
        <form className="card" onSubmit={handleRescheduleSubmit}>
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Reschedule Appointment</h2>
          <div style={{ display: "grid", gap: "0.85rem" }}>
            <div className="field">
              <label htmlFor="resched-id">Appointment ID</label>
              <input
                id="resched-id"
                type="number"
                min="1"
                required
                placeholder="Click a row below or enter ID"
                value={rescheduleId}
                onChange={(e) => setRescheduleId(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="resched-dt">New Date & Time</label>
              <input
                id="resched-dt"
                type="datetime-local"
                required
                value={newScheduledFor}
                onChange={(e) => setNewScheduledFor(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="resched-room">New Treatment Room (optional)</label>
              <input
                id="resched-room"
                type="text"
                placeholder="Leave blank to keep current room"
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              Reschedule Visit
            </button>
          </div>
        </form>

        <form className="card" onSubmit={handleCancelSubmit}>
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Cancel / Mark No-Show</h2>
          <div style={{ display: "grid", gap: "0.85rem" }}>
            <div className="field">
              <label htmlFor="cancel-id">Appointment ID</label>
              <input
                id="cancel-id"
                type="number"
                min="1"
                required
                placeholder="Click a row below or enter ID"
                value={cancelId}
                onChange={(e) => setCancelId(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cancel-reason">Reason</label>
              <input
                id="cancel-reason"
                type="text"
                required
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                fontSize: "0.88rem",
                color: "var(--text-primary)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={applyPenalty}
                onChange={(e) => setApplyPenalty(e.target.checked)}
              />
              Apply late cancellation / no-show penalty (KES 500)
            </label>
            <button
              type="submit"
              className="btn"
              style={{ background: "var(--status-err-fg)", color: "#ffffff" }}
              disabled={submitting}
            >
              Confirm Cancellation
            </button>
          </div>
        </form>
      </div>

      {/* 3. Quick Queue Picker for Rescheduling / Cancelling */}
      <section className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "0.85rem",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Appointments Queue (Click to Select)</h2>
            <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
              Selecting an appointment fills its ID into the Reschedule and Cancel panels above.
            </p>
          </div>
          <div className="field">
            <input
              type="date"
              value={queueDate}
              onChange={(e) => setQueueDate(e.target.value)}
            />
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Time</th>
                <th>Patient</th>
                <th>Doctor</th>
                <th>Room</th>
                <th>Type</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {queue.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", color: "var(--text-secondary)" }}>
                    No appointments scheduled for {queueDate}.
                  </td>
                </tr>
              ) : (
                queue.map((item) => (
                  <tr
                    key={item.appointment_id}
                    onClick={() => selectAppointmentForAction(item)}
                    style={{
                      cursor: "pointer",
                      background:
                        String(item.appointment_id) === rescheduleId
                          ? "var(--bg-subtle)"
                          : undefined,
                    }}
                  >
                    <td>
                      <strong>#{item.appointment_id}</strong>
                    </td>
                    <td>
                      {new Date(item.scheduled_for).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td>{item.patient_name}</td>
                    <td>{item.doctor_name}</td>
                    <td>{item.treatment_room}</td>
                    <td>{item.appointment_type === "walk_in" ? "Walk-In" : "Scheduled"}</td>
                    <td>
                      <span className={statusBadgeClass(item.status)}>
                        {String(item.status).replace("_", " ")}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {lastResult && (
          <div
            style={{
              marginTop: "0.85rem",
              padding: "0.75rem",
              borderRadius: "8px",
              background: "var(--bg-canvas)",
              fontSize: "0.85rem",
              color: "var(--text-secondary)",
            }}
          >
            Last updated: <strong>Appointment #{lastResult.id}</strong> — {lastResult.patient_name} |
            Consultation: KES {formatKES(lastResult.consultation_fee)} | Penalty: KES{" "}
            {formatKES(lastResult.no_show_penalty)}
          </div>
        )}
      </section>
    </div>
  );
}