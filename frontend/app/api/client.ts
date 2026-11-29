const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

export type StaffRole =
  | "admin"
  | "receptionist"
  | "scheduling_receptionist"
  | "doctor"
  | "billing_staff";

export interface StaffProfile {
  id: number;
  email: string;
  full_name: string;
  role: StaffRole;
  is_active: boolean;
}

export interface StaffSession {
  token: string;
  profile: StaffProfile;
}

export interface ScheduleEntry {
  appointment_id: number;
  patient_id: number;
  patient_name: string;
  doctor_id: number;
  doctor_name: string;
  department: string;
  treatment_room: string;
  scheduled_for: string;
  appointment_type: "scheduled" | "walk_in";
  status: string;
}

interface RequestOptions {
  method?: string;
  token?: string;
  body?: unknown;
  formUrlEncoded?: boolean;
}

export async function apiRequest<T>(
  path: string,
  { method = "GET", token, body, formUrlEncoded }: RequestOptions = {}
): Promise<T> {
  const headers: Record<string, string> = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let payload: string | undefined;
  if (formUrlEncoded && body && typeof body === "object") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    payload = new URLSearchParams(body as Record<string, string>).toString();
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: payload,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof data.detail === "string"
        ? data.detail
        : `Request failed (${response.status})`;
    const error = new Error(detail) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }

  return data as T;
}

export function loginStaff(email: string, password: string) {
  return apiRequest<{ access_token: string; token_type: string; role: StaffRole }>(
    "/api/v1/auth/token",
    {
      method: "POST",
      formUrlEncoded: true,
      body: { username: email, password },
    }
  );
}

export function fetchCurrentStaff(token: string) {
  return apiRequest<StaffProfile>("/api/v1/auth/me", { token });
}

export function fetchDailySchedule(
  token: string,
  {
    scheduleDate,
    doctorId,
    department,
  }: { scheduleDate: string; doctorId?: number; department?: string }
) {
  const params = new URLSearchParams({ schedule_date: scheduleDate });
  if (doctorId) params.set("doctor_id", String(doctorId));
  if (department && department.trim()) params.set("department", department.trim());
  return apiRequest<ScheduleEntry[]>(`/api/v1/schedules/daily?${params.toString()}`, {
    token,
  });
}

export interface AppointmentResponse {
  id: number;
  patient_id: number;
  patient_name: string;
  patient_phone: string;
  doctor_id: number;
  doctor_name: string;
  department: string;
  treatment_room: string;
  scheduled_for: string;
  appointment_type: "scheduled" | "walk_in";
  status: string;
  consultation_fee: number;
  no_show_penalty: number;
}

export interface CreateAppointmentPayload {
  patient_id: number;
  patient_name: string;
  patient_phone: string;
  doctor_id: number;
  doctor_name: string;
  department: string;
  treatment_room: string;
  scheduled_for: string;
  appointment_type: "scheduled" | "walk_in";
  consultation_fee: number;
}

export interface RescheduleAppointmentPayload {
  new_scheduled_for: string;
  new_treatment_room?: string;
}

export interface CancelAppointmentPayload {
  reason: string;
  apply_no_show_penalty: boolean;
}

export function createAppointment(token: string, payload: CreateAppointmentPayload) {
  return apiRequest<AppointmentResponse>("/api/v1/appointments", {
    method: "POST",
    token,
    body: payload,
  });
}

export function rescheduleAppointment(
  token: string,
  appointmentId: number,
  payload: RescheduleAppointmentPayload
) {
  return apiRequest<AppointmentResponse>(`/api/v1/appointments/${appointmentId}/reschedule`, {
    method: "PATCH",
    token,
    body: payload,
  });
}

export function cancelAppointment(
  token: string,
  appointmentId: number,
  payload: CancelAppointmentPayload
) {
  return apiRequest<AppointmentResponse>(`/api/v1/appointments/${appointmentId}/cancel`, {
    method: "POST",
    token,
    body: payload,
  });
}

export interface PrescriptionItemPayload {
  medication_name: string;
  dosage: string;
  frequency: string;
  duration_days: number;
  unit_price: number;
  quantity: number;
}

export interface RecordTreatmentPayload {
  doctor_id?: number;
  clinical_notes: string;
  treatment_fee: number;
  prescriptions: PrescriptionItemPayload[];
}

export interface TreatmentResponse {
  appointment_id: number;
  status: string;
  clinical_notes: string;
  treatment_fee: number;
  medication_total: number;
  prescriptions_count: number;
}

export function recordTreatment(
  token: string,
  appointmentId: number,
  payload: RecordTreatmentPayload
) {
  return apiRequest<TreatmentResponse>(`/api/v1/appointments/${appointmentId}/treatment`, {
    method: "POST",
    token,
    body: payload,
  });
}

export type PaymentMethod = "cash" | "card";

export interface CheckoutPayload {
  appointment_id: number;
  bill_recipient_email: string;
}

export interface BillResponse {
  id: number;
  appointment_id: number;
  patient_id: number;
  patient_name: string;
  bill_recipient_email?: string;
  patient_email?: string;
  consultation_fee: number;
  treatment_fee: number;
  medication_total: number;
  no_show_penalty: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  is_paid: boolean;
}

export interface RecordPaymentPayload {
  amount_paid: number;
  payment_method: PaymentMethod;
  reference_code?: string;
}

export interface PaymentResponse {
  id: number;
  bill_id: number;
  amount_paid: number;
  payment_method: PaymentMethod;
  reference_code: string | null;
  paid_at: string;
  bill?: BillResponse;
}

export function checkoutAppointment(token: string, payload: CheckoutPayload) {
  return apiRequest<BillResponse>("/api/v1/billing/checkout", {
    method: "POST",
    token,
    body: payload,
  });
}

export function recordBillPayment(
  token: string,
  billId: number,
  payload: RecordPaymentPayload
) {
  return apiRequest<PaymentResponse>(`/api/v1/billing/bills/${billId}/payments`, {
    method: "POST",
    token,
    body: payload,
  });
}