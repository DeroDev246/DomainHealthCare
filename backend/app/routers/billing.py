from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.security import require_roles
from app.db.session import get_db
from app.models.hospital import StaffUser
from app.schemas.hospital import CheckoutBillRequest, PaymentRecordRequest, StaffRole
from app.services.billing_svc import apply_bill_payment, create_checkout_bill
from app.services.email_svc import dispatch_bill_email

router = APIRouter(prefix="/api/v1/billing", tags=["Billing & Payments"])


@router.post("/checkout", status_code=201)
async def checkout_patient(
    payload: CheckoutBillRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    _: StaffUser = Depends(require_roles(StaffRole.RECEPTIONIST, StaffRole.BILLING_STAFF, StaffRole.ADMIN)),
):
    appt, bill = await create_checkout_bill(db=db, payload=payload)
    background_tasks.add_task(
        dispatch_bill_email,
        bill.recipient_email,
        bill.id,
        f"{bill.total_amount:.2f}",
        bill.is_paid,
    )
    return {
        "bill_id": bill.id,
        "appointment_id": appt.id,
        "total_amount": float(bill.total_amount),
        "balance_due": float(bill.balance_due),
        "is_paid": bill.is_paid,
    }


@router.post("/bills/{bill_id}/payments")
async def record_bill_payment(
    bill_id: int,
    payload: PaymentRecordRequest,
    db: AsyncSession = Depends(get_db),
    _: StaffUser = Depends(require_roles(StaffRole.RECEPTIONIST, StaffRole.BILLING_STAFF, StaffRole.ADMIN)),
):
    bill = await apply_bill_payment(db=db, bill_id=bill_id, payload=payload)
    return {
        "bill_id": bill.id,
        "total_amount": float(bill.total_amount),
        "amount_paid": float(bill.amount_paid),
        "balance_due": float(bill.balance_due),
        "is_paid": bill.is_paid,
    }