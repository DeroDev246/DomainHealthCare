import { useEffect, useState } from "react";
import {
  checkoutAppointment,
  fetchDailySchedule,
  recordBillPayment,
  type BillResponse,
  type PaymentMethod,
  type PaymentResponse,
  type ScheduleEntry,
} from "../api/client";
import { useStaffSession } from "../root";

const ALLOWED_ROLES = new Set(["admin", "billing_staff"]);

function statusBadgeClass(status: string): string {
  if (status === "completed" || status === "treated") return "badge badge-ok";
  if (status === "cancelled" || status === "no_show") return "badge badge-err";
  return "badge badge-warn";
}

export default function BillingRoute() {
  const { staff } = useStaffSession();
  const canBill = Boolean(staff && ALLOWED_ROLES.has(staff.profile.role));

  // Daily visit picker state
  const [queueDate, setQueueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [queue, setQueue] = useState<ScheduleEntry[]>([]);

  // Check-out & email dispatch form state
  const [appointmentId, setAppointmentId] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");

  // Payment form state (Cash or Card only)
  const [billId, setBillId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [referenceCode, setReferenceCode] = useState("");

  // Active bill summary & payment history
  const [activeBill, setActiveBill] = useState<BillResponse | null>(null);
  const [recordedPayments, setRecordedPayments] = useState<PaymentResponse[]>([]);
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

  function selectAppointmentForCheckout(entry: ScheduleEntry) {
    setAppointmentId(String(entry.appointment_id));
    setBanner(null);
  }

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!staff?.token || !appointmentId) return;
    setBanner(null);
    setSubmitting(true);

    try {
      const email = recipientEmail.trim();
      const bill = await checkoutAppointment(staff.token, {
        appointment_id: Number(appointmentId),
        bill_recipient_email: email,
      });

      const normalizedBill: BillResponse = {
        ...bill,
        bill_recipient_email: bill.bill_recipient_email || bill.patient_email || email,
      };

      setActiveBill(normalizedBill);
      setBillId(String(normalizedBill.id));
      setPaymentAmount(
        normalizedBill.balance_due > 0 ? String(normalizedBill.balance_due) : ""
      );
      setBanner({
        type: "ok",
        text: `Bill #${normalizedBill.id} generated for ${normalizedBill.patient_name} (KES ${normalizedBill.total_amount.toLocaleString()}) and emailed to ${normalizedBill.bill_recipient_email}.`,
      });
      await refreshQueue();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Check-out failed";
      setBanner({ type: "err", text: message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!staff?.token || !billId) return;
    setBanner(null);
    setSubmitting(true);

    try {
      const paidAmt = Number(paymentAmount);
      const payment = await recordBillPayment(staff.token, Number(billId), {
        amount_paid: paidAmt,
        payment_method: paymentMethod,
        reference_code: referenceCode.trim() || undefined,
      });

      const normalizedPayment: PaymentResponse = {
        ...payment,
        amount_paid: payment.amount_paid ?? paidAmt,
        payment_method: payment.payment_method ?? paymentMethod,
        reference_code: payment.reference_code ?? (referenceCode.trim() || null),
      };

      setRecordedPayments((prev) => [normalizedPayment, ...prev]);

      if (normalizedPayment.bill) {
        setActiveBill(normalizedPayment.bill);
        setPaymentAmount(
          normalizedPayment.bill.balance_due > 0
            ? String(normalizedPayment.bill.balance_due)
            : ""
        );
      } else if (activeBill && activeBill.id === Number(billId)) {
        const nextPaid = Number(activeBill.amount_paid) + normalizedPayment.amount_paid;
        const nextBalance = Math.max(0, Number(activeBill.total_amount) - nextPaid);
        setActiveBill({
          ...activeBill,
          amount_paid: nextPaid,
          balance_due: nextBalance,
          is_paid: nextBalance <= 0,
        });
        setPaymentAmount(nextBalance > 0 ? String(nextBalance) : "");
      }

      setReferenceCode("");
      setBanner({
        type: "ok",
        text: `Recorded ${normalizedPayment.payment_method.toUpperCase()} payment of KES ${normalizedPayment.amount_paid.toLocaleString()} on Bill #${normalizedPayment.bill_id}.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Payment could not be recorded";
      setBanner({ type: "err", text: message });
    } finally {
      setSubmitting(false);
    }
  }

  if (!staff?.token) {
    return (
      <section className="card">
        <h1 style={{ marginTop: 0, fontSize: "1.2rem" }}>Patient Check-Out & Billing</h1>
        <p style={{ color: "var(--text-secondary)", marginBottom: 0 }}>
          Sign in above with a billing staff or admin account to generate bills and record cash or card payments.
        </p>
      </section>
    );
  }

  if (!canBill) {
    return (
      <section className="card">
        <h1 style={{ marginTop: 0, fontSize: "1.2rem" }}>Patient Check-Out & Billing</h1>
        <div className="alert-err">
          Signed in as <strong>{staff.profile.role}</strong>. Only billing staff and admins can check out patients and collect payments.
        </div>
      </section>
    );
  }

  const displayedEmail =
    activeBill?.bill_recipient_email || activeBill?.patient_email || recipientEmail;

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

      {/* 1. Check-Out & Collect Payment Side-by-Side */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))",
          gap: "1.25rem",
        }}
      >
        {/* Check-Out & Email Bill */}
        <form className="card" onSubmit={handleCheckoutSubmit}>
          <h1 style={{ marginTop: 0, marginBottom: "0.3rem", fontSize: "1.15rem" }}>
            1. Check-Out & Email Invoice
          </h1>
          <p style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            Generates the itemized visit bill and emails the invoice to the recipient address.
          </p>

          <div style={{ display: "grid", gap: "0.85rem" }}>
            <div className="field">
              <label htmlFor="checkout-appt-id">Appointment ID</label>
              <input
                id="checkout-appt-id"
                type="number"
                min="1"
                required
                placeholder="Select from visits below or enter ID"
                value={appointmentId}
                onChange={(e) => setAppointmentId(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="checkout-email">Bill Recipient Email</label>
              <input
                id="checkout-email"
                type="email"
                required
                placeholder="patient@example.com"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Generating Bill..." : "Generate Bill & Send Email"}
            </button>
          </div>
        </form>

        {/* Record Cash or Card Payment */}
        <form className="card" onSubmit={handlePaymentSubmit}>
          <h2 style={{ marginTop: 0, marginBottom: "0.3rem", fontSize: "1.15rem" }}>
            2. Record Payment (Cash or Card)
          </h2>
          <p style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            Accept full or partial settlement via Cash or POS Card terminal.
          </p>

          <div style={{ display: "grid", gap: "0.85rem" }}>
            <div className="field">
              <label htmlFor="pay-bill-id">Bill ID</label>
              <input
                id="pay-bill-id"
                type="number"
                min="1"
                required
                placeholder="Auto-filled after check-out"
                value={billId}
                onChange={(e) => setBillId(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Payment Method</label>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  className={`btn ${paymentMethod === "cash" ? "btn-primary" : "btn-secondary"}`}
                  style={{ flex: 1 }}
                  onClick={() => setPaymentMethod("cash")}
                >
                  Cash
                </button>
                <button
                  type="button"
                  className={`btn ${paymentMethod === "card" ? "btn-primary" : "btn-secondary"}`}
                  style={{ flex: 1 }}
                  onClick={() => setPaymentMethod("card")}
                >
                  Card (POS)
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="pay-amount">Amount Paid (KES)</label>
              <input
                id="pay-amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pay-ref">
                {paymentMethod === "card"
                  ? "Card Slip / Approval Reference"
                  : "Receipt Reference Code (optional)"}
              </label>
              <input
                id="pay-ref"
                type="text"
                placeholder={
                  paymentMethod === "card" ? "e.g. POS-AUTH-48291" : "e.g. CASH-0014"
                }
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? "Recording..."
                : `Record ${paymentMethod === "card" ? "Card" : "Cash"} Payment`}
            </button>
          </div>
        </form>
      </div>

      {/* 2. Itemized Bill Breakdown Card */}
      {activeBill && (
        <section className="card" style={{ borderColor: "var(--brand-tint)" }}>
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
              <h2 style={{ margin: 0, fontSize: "1.08rem" }}>
                Bill #{activeBill.id} — {activeBill.patient_name} (Appointment #
                {activeBill.appointment_id})
              </h2>
              <p style={{ margin: "0.2rem 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                Emailed to: <strong>{displayedEmail}</strong>
              </p>
            </div>
            <span className={activeBill.is_paid ? "badge badge-ok" : "badge badge-warn"}>
              {activeBill.is_paid
                ? "Paid in Full"
                : `Balance Due: KES ${activeBill.balance_due.toLocaleString()}`}
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Consultation</th>
                  <th>Treatment</th>
                  <th>Medications</th>
                  <th>No-Show Penalty</th>
                  <th>Total Bill</th>
                  <th>Paid</th>
                  <th>Balance Due</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>KES {activeBill.consultation_fee.toLocaleString()}</td>
                  <td>KES {activeBill.treatment_fee.toLocaleString()}</td>
                  <td>KES {activeBill.medication_total.toLocaleString()}</td>
                  <td>KES {activeBill.no_show_penalty.toLocaleString()}</td>
                  <td>
                    <strong>KES {activeBill.total_amount.toLocaleString()}</strong>
                  </td>
                  <td style={{ color: "var(--status-ok-fg)", fontWeight: 600 }}>
                    KES {activeBill.amount_paid.toLocaleString()}
                  </td>
                  <td
                    style={{
                      color:
                        activeBill.balance_due > 0
                          ? "var(--status-warn-fg)"
                          : "var(--status-ok-fg)",
                      fontWeight: 700,
                    }}
                  >
                    KES {activeBill.balance_due.toLocaleString()}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {recordedPayments.length > 0 && (
            <div style={{ marginTop: "1rem" }}>
              <h3 style={{ fontSize: "0.92rem", marginBottom: "0.5rem" }}>
                Payments Recorded This Session
              </h3>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: "1.2rem",
                  fontSize: "0.86rem",
                  color: "var(--text-secondary)",
                }}
              >
                {recordedPayments.map((p) => (
                  <li key={p.id}>
                    <strong>{p.payment_method.toUpperCase()}</strong> — KES{" "}
                    {p.amount_paid.toLocaleString()} on Bill #{p.bill_id}
                    {p.reference_code ? ` (Ref: ${p.reference_code})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 3. Visits Ready for Check-Out */}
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
            <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Daily Visits (Click to Check Out)</h2>
            <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
              Click a visit row to load its Appointment ID into the Check-Out form above.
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
                <th>Department</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {queue.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", color: "var(--text-secondary)" }}>
                    No visits found for {queueDate}.
                  </td>
                </tr>
              ) : (
                queue.map((item) => (
                  <tr
                    key={item.appointment_id}
                    onClick={() => selectAppointmentForCheckout(item)}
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
                    <td>{item.department}</td>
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
    </div>
  );
}