from datetime import datetime
from enum import Enum
from typing import Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class StaffRole(str, Enum):
    ADMIN = "admin"
    RECEPTIONIST = "receptionist"
    SCHEDULING_RECEPTIONIST = "scheduling_receptionist"
    DOCTOR = "doctor"
    BILLING_STAFF = "billing_staff"

class StaffProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    role: StaffRole
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: StaffRole


class AppointmentType(str, Enum):
    SCHEDULED = "scheduled"
    WALK_IN = "walk_in"


class AppointmentStatus(str, Enum):
    BOOKED = "booked"
    CHECKED_IN = "checked_in"
    RESCHEDULED = "rescheduled"
    TREATED = "treated"
    CANCELLED = "cancelled"
    NO_SHOW = "no_show"
    COMPLETED = "completed"


class AppointmentCreate(BaseModel):
    patient_id: int
    patient_name: str = Field(min_length=1, max_length=150)
    patient_phone: str = Field(min_length=5, max_length=30)
    doctor_id: int
    doctor_name: str = Field(min_length=1, max_length=150)
    department: str = Field(min_length=1, max_length=100)
    treatment_room: str = Field(min_length=1, max_length=50)
    scheduled_for: datetime
    appointment_type: AppointmentType = AppointmentType.SCHEDULED
    consultation_fee: float = Field(default=1500.0, ge=0)


class AppointmentReschedule(BaseModel):
    new_scheduled_for: datetime
    new_treatment_room: Optional[str] = Field(default=None, max_length=50)


class AppointmentCancel(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=250)
    apply_no_show_penalty: bool = False


class PrescriptionCreate(BaseModel):
    medication_name: str = Field(min_length=1, max_length=150)
    dosage: str = Field(min_length=1, max_length=100)
    frequency: str = Field(min_length=1, max_length=100)
    duration_days: int = Field(ge=1, le=365)
    unit_price: float = Field(default=0.0, ge=0)
    quantity: int = Field(default=1, ge=1)


class TreatmentRecordRequest(BaseModel):
    doctor_id: Optional[int] = None
    clinical_notes: str = Field(min_length=1, max_length=2000)
    treatment_fee: float = Field(default=0.0, ge=0)
    prescriptions: list[PrescriptionCreate] = []


class CheckoutBillRequest(BaseModel):
    appointment_id: int
    clinical_notes: Optional[str] = Field(default=None, min_length=1, max_length=2000)
    treatment_fee: Optional[float] = Field(default=None, ge=0)
    prescriptions: Optional[list[PrescriptionCreate]] = None
    bill_recipient_email: EmailStr


class PaymentRecordRequest(BaseModel):
    amount_paid: float = Field(gt=0)
    payment_method: str = Field(default="cash", max_length=50)
    reference_code: Optional[str] = Field(default=None, max_length=100)


class DailyScheduleEntry(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    appointment_id: int
    scheduled_for: datetime
    doctor_name: str
    department: str
    patient_id: int
    patient_name: str
    treatment_room: str
    appointment_type: AppointmentType
    status: AppointmentStatus