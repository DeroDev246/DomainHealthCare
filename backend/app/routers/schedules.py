from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.security import require_roles
from app.db.session import get_db
from app.models.hospital import StaffUser
from app.schemas.hospital import DailyScheduleEntry, StaffRole
from app.services.scheduling_svc import build_daily_schedule

router = APIRouter(prefix="/api/v1/schedules", tags=["Daily Schedules"])


@router.get("/daily", response_model=list[DailyScheduleEntry])
async def get_daily_schedule(
    schedule_date: date = Query(...),
    doctor_id: Optional[int] = Query(default=None),
    department: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: StaffUser = Depends(
        require_roles(
            StaffRole.SCHEDULING_RECEPTIONIST,
            StaffRole.RECEPTIONIST,
            StaffRole.DOCTOR,
            StaffRole.ADMIN,
        )
    ),
):
    return await build_daily_schedule(
        db=db,
        schedule_date=schedule_date,
        doctor_id=doctor_id,
        department=department,
    )