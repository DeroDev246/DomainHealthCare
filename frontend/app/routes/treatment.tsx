import { useEffect, useState } from "react";
import {
  fetchDailySchedule,
  recordTreatment,
  type PrescriptionItemPayload,
  type ScheduleEntry,
  type TreatmentResponse,
} from "../api/client";
import { useStaffSession } from "../root";

const ALLOWED_ROLES = new Set(["admin", "doctor"]);

interface PrescriptionDraft {
  medication_name: string;
  dosage: string;
  frequency: string;
  duration_days: string;
  unit_price: string;
  quantity: string;
}

function createEmptyPrescription(): PrescriptionDraft {
  return {
    medication_name: "",
    dosage: "",
    frequency: "Every 8 hours",
    duration_days: "5",
    unit_price: "0",
    quantity: "1",
  };
}

function statusBadgeClass(status: string): string {
  if (status === "completed" || status === "treated") return "badge badge-ok";
  if (status === "cancelled" || status === "no_show") return "badge badge-err";
  return "badge badge-warn";
}

export default function DoctorTreatmentRoute() {
  const { staff } = useStaffSession();
  const canTreat = Boolean(staff && ALLOWED_ROLES.has(staff.profile.role));

  // Queue filter state
  const [queueDate, setQueueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [filterDoctorId, setFilterDoctorId] = useState("");
  const [queue, setQueue] = useState<ScheduleEntry[]>([]);

  // Clinical form state
  const [appointmentId, setAppointmentId] = useState("");
  const [selectedPatientLabel, setSelectedPatientLabel] = useState("");
  const [doctorId, setDoctorId] = useState("7");
  const [clinicalNotes, setClinicalNotes] = useState("");
  const [treatmentFee, setTreatmentFee] = useState("800");
  const [prescriptions, setPrescriptions] = useState<PrescriptionDraft[]>([
    createEmptyPrescription(),
  ]);

  const [lastTreatment, setLastTreatment] = useState<TreatmentResponse | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function refreshQueue(targetDate = queueDate) {
    if (!staff?.token) return;
    try {
      const rows = await fetchDailySchedule(staff.token, {
        scheduleDate: targetDate,
        doctorId: filterDoctorId ? Number(filterDoctorId) : undefined,
      });
      setQueue(rows);
    } catch {
      setQueue([]);
    }
  }

  useEffect(() => {
    refreshQueue();
  }, [staff?.token, queueDate]);

  function selectVisit(entry: ScheduleEntry) {
    setAppointmentId(String(entry.appointment_id));
    setDoctorId(String(entry.doctor_id));
    setSelectedPatientLabel(
      `${entry.patient_name} (#${entry.patient_id}) — ${entry.department}, ${entry.treatment_room}`
    );
    setBanner(null);
  }

  function updatePrescription(index: number, field: keyof PrescriptionDraft, value: string) {
    setPrescriptions((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  }

  function addPrescriptionRow() {
    setPrescriptions((prev) => [...prev, createEmptyPrescription()]);
  }

  function removePrescriptionRow(index: number) {
    setPrescriptions((prev) => prev.filter((_, idx) => idx !== index));
  }

  const estimatedMedicationTotal = prescriptions.reduce((sum, item) => {
    if (!item.medication_name.trim()) return sum;
    const price = Number(item.unit_price) || 0;
    const qty = Number(item.quantity) || 0;
    return sum + price * qty;
  }, 0);

  const estimatedClinicalSubtotal = (Number(treatmentFee) || 0) + estimatedMedicationTotal;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!staff?.token || !appointmentId) return;
    setBanner(null);
    setSubmitting(true);

    try {
      const cleanedPrescriptions: PrescriptionItemPayload[] = prescriptions
        .filter((item) => item.medication_name.trim() !== "")
        .map((item) => ({
          medication_name: item.medication_name.trim(),
          dosage: item.dosage.trim() || "As directed",
          frequency: item.frequency.trim() || "Daily",
          duration_days: Math.max(1, Number(item.duration_days) || 1),
          unit_price: Math.max(0, Number(item.unit_price) || 0),
          quantity: Math.max(1, Number(item.quantity) || 1),
        }));

      const result = await recordTreatment(staff.token, Number(appointmentId), {
        doctor_id: doctorId ? Number(doctorId) : undefined,
        clinical_notes: clinicalNotes.trim(),
        treatment_fee: Math.max(0, Number(treatmentFee) || 0),
        prescriptions: cleanedPrescriptions,
      });

      setLastTreatment(result);
      setBanner({
        type: "ok",
        text: `Treatment saved for Appointment #${result.appointment_id} (${result.status}). Medication total: KES ${result.medication_total.toLocaleString()}.`,
      });
      setClinicalNotes("");
      setPrescriptions([createEmptyPrescription()]);
      await refreshQueue();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to record treatment";
      setBanner({ type: "err", text: message });
    } finally {
      setSubmitting(false);
    }
  }

  if (!staff?.token) {
    return (
      <section className="card">
        <h1 style={{ marginTop: 0, fontSize: "1.2rem" }}>Doctor Treatment & Prescriptions</h1>
        <p style={{ color: "var(--text-secondary)", marginBottom: 0 }}>
          Sign in above with a doctor or admin account to record clinical notes and prescriptions.
        </p>
      </section>
    );
  }

  if (!canTreat) {
    return (
      <section className="card">
        <h1 style={{ marginTop: 0, fontSize: "1.2rem" }}>Doctor Treatment & Prescriptions</h1>
        <div className="alert-err">
          Signed in as <strong>{staff.profile.role}</strong>. Only doctors and admins can record clinical treatments.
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

      {/* 1. Patient Visit Picker */}
      <section className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "end",
            marginBottom: "0.85rem",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: "1.2rem" }}>Doctor Consultation & Treatment</h1>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
              Click a patient row below to load their appointment before recording clinical notes.
            </p>
          </div>

          <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "end" }}>
            <div className="field">
              <label htmlFor="treat-queue-date">Schedule Date</label>
              <input
                id="treat-queue-date"
                type="date"
                value={queueDate}
                onChange={(e) => setQueueDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="treat-filter-doc">Doctor ID (optional)</label>
              <input
                id="treat-filter-doc"
                type="number"
                min="1"
                placeholder="e.g. 7"
                value={filterDoctorId}
                onChange={(e) => setFilterDoctorId(e.target.value)}
              />
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => refreshQueue()}>
              Filter
            </button>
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
                    No appointments found for {queueDate}.
                  </td>
                </tr>
              ) : (
                queue.map((item) => (
                  <tr
                    key={item.appointment_id}
                    onClick={() => selectVisit(item)}
                    style={{
                      cursor: "pointer",
                      background:
                        String(item.appointment_id) === appointmentId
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
      </section>

      {/* 2. Clinical Notes & Prescriptions Form */}
      <form className="card" onSubmit={handleSubmit}>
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
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Clinical Notes & Medication Order</h2>
          {selectedPatientLabel && (
            <span className="badge badge-ok" style={{ fontSize: "0.82rem" }}>
              Active Visit: {selectedPatientLabel}
            </span>
          )}
        </div>

        <div className="filters-grid" style={{ marginBottom: "1rem" }}>
          <div className="field">
            <label htmlFor="treat-appt-id">Appointment ID</label>
            <input
              id="treat-appt-id"
              type="number"
              min="1"
              required
              placeholder="Select from table above"
              value={appointmentId}
              onChange={(e) => setAppointmentId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="treat-doctor-id">Attending Doctor ID</label>
            <input
              id="treat-doctor-id"
              type="number"
              min="1"
              required
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="treat-fee">Procedure / Treatment Fee (KES)</label>
            <input
              id="treat-fee"
              type="number"
              min="0"
              step="50"
              required
              value={treatmentFee}
              onChange={(e) => setTreatmentFee(e.target.value)}
            />
          </div>
        </div>

        <div className="field" style={{ marginBottom: "1.25rem" }}>
          <label htmlFor="clinical-notes">Clinical Findings, Diagnosis & Treatment Notes</label>
          <textarea
            id="clinical-notes"
            rows={4}
            required
            placeholder="Enter examination findings, diagnosis, and care instructions..."
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
            style={{
              padding: "0.65rem 0.75rem",
              border: "1px solid var(--border-subtle)",
              borderRadius: "8px",
              fontFamily: "inherit",
              fontSize: "0.92rem",
              color: "var(--text-primary)",
              resize: "vertical",
            }}
          />
        </div>

        {/* Dynamic Prescriptions List */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "0.75rem",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "0.98rem" }}>Prescriptions</h3>
          <button type="button" className="btn btn-secondary" onClick={addPrescriptionRow}>
            + Add Medication
          </button>
        </div>

        <div style={{ display: "grid", gap: "0.75rem", marginBottom: "1.25rem" }}>
          {prescriptions.map((item, idx) => (
            <div
              key={idx}
              style={{
                display: "grid",
                gridTemplateColumns: "2fr 1fr 1.2fr 0.8fr 0.9fr 0.8fr auto",
                gap: "0.6rem",
                alignItems: "end",
                padding: "0.75rem",
                background: "var(--bg-canvas)",
                borderRadius: "8px",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div className="field">
                <label>Medication Name</label>
                <input
                  type="text"
                  placeholder="e.g. Amoxicillin 500mg"
                  value={item.medication_name}
                  onChange={(e) => updatePrescription(idx, "medication_name", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Dosage</label>
                <input
                  type="text"
                  placeholder="500mg"
                  value={item.dosage}
                  onChange={(e) => updatePrescription(idx, "dosage", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Frequency</label>
                <input
                  type="text"
                  placeholder="Every 8 hours"
                  value={item.frequency}
                  onChange={(e) => updatePrescription(idx, "frequency", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Days</label>
                <input
                  type="number"
                  min="1"
                  value={item.duration_days}
                  onChange={(e) => updatePrescription(idx, "duration_days", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Unit (KES)</label>
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={item.unit_price}
                  onChange={(e) => updatePrescription(idx, "unit_price", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Qty</label>
                <input
                  type="number"
                  min="1"
                  value={item.quantity}
                  onChange={(e) => updatePrescription(idx, "quantity", e.target.value)}
                />
              </div>
              {prescriptions.length > 1 && (
                <button
                  type="button"
                  className="btn"
                  style={{
                    background: "var(--status-err-bg)",
                    color: "var(--status-err-fg)",
                    padding: "0.55rem 0.7rem",
                  }}
                  onClick={() => removePrescriptionRow(idx)}
                  title="Remove medication"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Live Fee Preview & Submit */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: "0.85rem",
            borderTop: "1px solid var(--border-subtle)",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
            Medication Total:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              KES {estimatedMedicationTotal.toLocaleString()}
            </strong>{" "}
            | Treatment + Meds Subtotal:{" "}
            <strong style={{ color: "var(--brand-primary)" }}>
              KES {estimatedClinicalSubtotal.toLocaleString()}
            </strong>
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Saving Treatment..." : "Save Clinical Notes & Complete Treatment"}
          </button>
        </div>

        {lastTreatment && (
          <div
            style={{
              marginTop: "1rem",
              padding: "0.75rem",
              borderRadius: "8px",
              background: "var(--bg-subtle)",
              fontSize: "0.85rem",
              color: "var(--text-primary)",
            }}
          >
            Recorded on <strong>Appointment #{lastTreatment.appointment_id}</strong> — Status:{" "}
            <strong>{lastTreatment.status}</strong> | Treatment Fee: KES{" "}
            {lastTreatment.treatment_fee.toLocaleString()} | Medication Total: KES{" "}
            {lastTreatment.medication_total.toLocaleString()}
          </div>
        )}
      </form>
    </div>
  );
}