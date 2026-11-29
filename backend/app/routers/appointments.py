from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.core.security import require_roles
from app.db.session import get_db
from app.models.hospital import Appointment, StaffUser
from app.schemas.hospital import (
    AppointmentCancel,
    AppointmentCreate,
    AppointmentReschedule,
    AppointmentStatus,
    AppointmentType,
    StaffRole,
    TreatmentRecordRequest,
)
from app.services.billing_svc import build_prescription_models
from app.services.scheduling_svc import find_slot_conflict

router = APIRouter(prefix="/api/v1/appointments", tags=["Appointments & Treatments"])


@router.post("", status_code=201)
async def create_appointment(
    payload: AppointmentCreate,
    db: AsyncSession = Depends(get_db),
    _: StaffUser = Depends(
        require_roles(StaffRole.RECEPTIONIST, StaffRole.SCHEDULING_RECEPTIONIST, StaffRole.ADMIN)
    ),
):
    conflict = await find_slot_conflict(
        db=db,
        doctor_id=payload.doctor_id,
        treatment_room=payload.treatment_room,
        scheduled_for=payload.scheduled_for,
    )
    if conflict:
        raise HTTPException(status_code=409, detail=conflict)

    initial_status = (
        AppointmentStatus.CHECKED_IN
        if payload.appointment_type == AppointmentType.WALK_IN
        else AppointmentStatus.BOOKED
    )
    appt = Appointment(
        patient_id=payload.patient_id,
        patient_name=payload.patient_name,
        patient_phone=payload.patient_phone,
        doctor_id=payload.doctor_id,
        doctor_name=payload.doctor_name,
        department=payload.department,
        treatment_room=payload.treatment_room,
        scheduled_for=payload.scheduled_for,
        appointment_type=payload.appointment_type,
        status=initial_status,
        consultation_fee=Decimal(str(payload.consultation_fee)).quantize(Decimal("0.01")),
    )
    db.add(appt)
    await db.commit()
    await db.refresh(appt)
    return {
        "id": appt.id,
        "patient_id": appt.patient_id,
        "patient_name": appt.patient_name,
        "doctor_id": appt.doctor_id,
        "doctor_name": appt.doctor_name,
        "department": appt.department,
        "treatment_room": appt.treatment_room,
        "scheduled_for": appt.scheduled_for.isoformat(),
        "appointment_type": appt.appointment_type,
        "status": appt.status,
        "consultation_fee": float(appt.consultation_fee),
    }


@router.patch("/{appointment_id}/reschedule")
async def reschedule_appointment(
    appointment_id: int,
    payload: AppointmentReschedule,
    db: AsyncSession = Depends(get_db),
    _: StaffUser = Depends(
        require_roles(StaffRole.RECEPTIONIST, StaffRole.SCHEDULING_RECEPTIONIST, StaffRole.ADMIN)
    ),
):
    appt = await db.get(Appointment, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.status in {AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED}:
        raise HTTPException(status_code=400, detail=f"Cannot reschedule {appt.status.value} appointment")

    target_room = payload.new_treatment_room or appt.treatment_room
    conflict = await find_slot_conflict(
        db=db,
        doctor_id=appt.doctor_id,
        treatment_room=target_room,
        scheduled_for=payload.new_scheduled_for,
        ignore_appointment_id=appointment_id,
    )
    if conflict:
        raise HTTPException(status_code=409, detail=conflict)

    appt.scheduled_for = payload.new_scheduled_for
    appt.treatment_room = target_room
    appt.status = AppointmentStatus.RESCHEDULED
    await db.commit()
    await db.refresh(appt)
    return {
        "id": appt.id,
        "scheduled_for": appt.scheduled_for.isoformat(),
        "treatment_room": appt.treatment_room,
        "status": appt.status,
    }


@router.post("/{appointment_id}/cancel")
async def cancel_appointment(
    appointment_id: int,
    payload: AppointmentCancel,
    db: AsyncSession = Depends(get_db),
    _: StaffUser = Depends(
        require_roles(StaffRole.RECEPTIONIST, StaffRole.SCHEDULING_RECEPTIONIST, StaffRole.ADMIN)
    ),
):
    appt = await db.get(Appointment, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.status == AppointmentStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Completed appointments cannot be cancelled")

    penalty = (
        Decimal(str(settings.DEFAULT_NO_SHOW_PENALTY)).quantize(Decimal("0.01"))
        if payload.apply_no_show_penalty
        else Decimal("0.00")
    )
    appt.status = AppointmentStatus.NO_SHOW if payload.apply_no_show_penalty else AppointmentStatus.CANCELLED
    appt.no_show_penalty = penalty
    appt.cancellation_reason = payload.reason
    await db.commit()
    return {"appointment_id": appt.id, "status": appt.status, "no_show_penalty": float(penalty)}


@router.post("/{appointment_id}/treatment")
async def record_doctor_treatment(
    appointment_id: int,
    payload: TreatmentRecordRequest,
    db: AsyncSession = Depends(get_db),
    _: StaffUser = Depends(require_roles(StaffRole.DOCTOR, StaffRole.ADMIN)),
):
    appt = await db.get(Appointment, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.status in {AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW, AppointmentStatus.COMPLETED}:
        raise HTTPException(status_code=400, detail=f"Cannot record treatment for {appt.status.value} appointment")
    if payload.doctor_id is not None and payload.doctor_id != appt.doctor_id:
        raise HTTPException(status_code=403, detail="Only the assigned doctor can record treatment")

    appt.prescriptions.clear()
    new_rx, med_total = build_prescription_models(payload.prescriptions)
    appt.prescriptions.extend(new_rx)
    appt.clinical_notes = payload.clinical_notes
    appt.treatment_fee = Decimal(str(payload.treatment_fee)).quantize(Decimal("0.01"))
    appt.status = AppointmentStatus.TREATED

    await db.commit()
    await db.refresh(appt)
    return {
        "appointment_id": appt.id,
        "status": appt.status,
        "treatment_fee": float(appt.treatment_fee),
        "medication_total": float(med_total),
        "prescriptions_count": len(appt.prescriptions),
    }