from datetime import date, datetime, time, timezone
from typing import Optional
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.hospital import Appointment
from app.schemas.hospital import AppointmentStatus, DailyScheduleEntry


async def find_slot_conflict(
    db: AsyncSession,
    doctor_id: int,
    treatment_room: str,
    scheduled_for: datetime,
    ignore_appointment_id: Optional[int] = None,
) -> Optional[str]:
    stmt = select(Appointment).where(
        Appointment.scheduled_for == scheduled_for,
        Appointment.status.notin_([AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW]),
        or_(
            Appointment.doctor_id == doctor_id,
            func.lower(Appointment.treatment_room) == treatment_room.lower(),
        ),
    )
    if ignore_appointment_id is not None:
        stmt = stmt.where(Appointment.id != ignore_appointment_id)

    existing = (await db.execute(stmt)).scalars().first()
    if not existing:
        return None
    if existing.doctor_id == doctor_id:
        return f"Doctor {existing.doctor_name} already has an appointment at {scheduled_for.isoformat()}"
    return f"Treatment room {treatment_room} is already occupied at {scheduled_for.isoformat()}"


async def build_daily_schedule(
    db: AsyncSession,
    schedule_date: date,
    doctor_id: Optional[int] = None,
    department: Optional[str] = None,
) -> list[DailyScheduleEntry]:
    tz = timezone.utc
    day_start = datetime.combine(schedule_date, time.min, tzinfo=tz)
    day_end = datetime.combine(schedule_date, time.max, tzinfo=tz)
    active_statuses = [
        AppointmentStatus.BOOKED,
        AppointmentStatus.CHECKED_IN,
        AppointmentStatus.RESCHEDULED,
        AppointmentStatus.TREATED,
        AppointmentStatus.COMPLETED,
    ]
    conditions = [
        Appointment.scheduled_for >= day_start,
        Appointment.scheduled_for <= day_end,
        Appointment.status.in_(active_statuses),
    ]
    if doctor_id is not None:
        conditions.append(Appointment.doctor_id == doctor_id)
    if department is not None:
        conditions.append(func.lower(Appointment.department) == department.lower())

    stmt = select(Appointment).where(and_(*conditions)).order_by(Appointment.scheduled_for.asc())
    rows = (await db.execute(stmt)).scalars().all()
    return [
        DailyScheduleEntry(
            appointment_id=r.id,
            scheduled_for=r.scheduled_for,
            doctor_name=r.doctor_name,
            department=r.department,
            patient_id=r.patient_id,
            patient_name=r.patient_name,
            treatment_room=r.treatment_room,
            appointment_type=r.appointment_type,
            status=r.status,
        )
        for r in rows
    ]