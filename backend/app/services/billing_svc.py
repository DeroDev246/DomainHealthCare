from decimal import Decimal
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.hospital import Appointment, Bill, Payment, Prescription
from app.schemas.hospital import (
    AppointmentStatus,
    CheckoutBillRequest,
    PaymentRecordRequest,
    PrescriptionCreate,
)


def build_prescription_models(items: list[PrescriptionCreate]) -> tuple[list[Prescription], Decimal]:
    models: list[Prescription] = []
    med_total = Decimal("0.00")
    for item in items:
        unit_price = Decimal(str(item.unit_price)).quantize(Decimal("0.01"))
        line_total = (unit_price * item.quantity).quantize(Decimal("0.01"))
        med_total = (med_total + line_total).quantize(Decimal("0.01"))
        models.append(
            Prescription(
                medication_name=item.medication_name,
                dosage=item.dosage,
                frequency=item.frequency,
                duration_days=item.duration_days,
                unit_price=unit_price,
                quantity=item.quantity,
                line_total=line_total,
            )
        )
    return models, med_total


async def create_checkout_bill(db: AsyncSession, payload: CheckoutBillRequest) -> tuple[Appointment, Bill]:
    appt = await db.get(Appointment, payload.appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.status in {AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW}:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot check out {appt.status.value} appointment",
        )
    if appt.bill is not None:
        raise HTTPException(status_code=409, detail="Bill already generated for this appointment")

    if payload.clinical_notes is not None:
        appt.clinical_notes = payload.clinical_notes
    if not appt.clinical_notes:
        raise HTTPException(status_code=400, detail="Clinical notes are required before check-out")

    if payload.prescriptions is not None:
        appt.prescriptions.clear()
        new_rx, med_total = build_prescription_models(payload.prescriptions)
        appt.prescriptions.extend(new_rx)
    else:
        med_total = sum((rx.line_total for rx in appt.prescriptions), Decimal("0.00")).quantize(Decimal("0.01"))

    treatment_fee: Decimal = (
        Decimal(str(payload.treatment_fee)).quantize(Decimal("0.01"))
        if payload.treatment_fee is not None
        else appt.treatment_fee
    )
    consultation_fee = appt.consultation_fee
    penalty_fee = appt.no_show_penalty
    total_amount = (consultation_fee + treatment_fee + med_total + penalty_fee).quantize(Decimal("0.01"))

    appt.treatment_fee = treatment_fee
    appt.status = AppointmentStatus.COMPLETED

    bill = Bill(
        appointment_id=appt.id,
        patient_id=appt.patient_id,
        patient_name=appt.patient_name,
        recipient_email=str(payload.bill_recipient_email),
        consultation_fee=consultation_fee,
        treatment_fee=treatment_fee,
        medication_total=med_total,
        no_show_penalty=penalty_fee,
        total_amount=total_amount,
        amount_paid=Decimal("0.00"),
        balance_due=total_amount,
        is_paid=False,
    )
    db.add(bill)
    await db.commit()
    await db.refresh(bill)
    await db.refresh(appt)
    return appt, bill


async def apply_bill_payment(
    db: AsyncSession,
    bill_id: int,
    payload: PaymentRecordRequest,
) -> Bill:
    bill = await db.get(Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")

    paid_now = Decimal(str(payload.amount_paid)).quantize(Decimal("0.01"))
    payment = Payment(
        bill_id=bill.id,
        amount_paid=paid_now,
        payment_method=payload.payment_method,
        reference_code=payload.reference_code,
    )
    db.add(payment)

    bill.amount_paid = (bill.amount_paid + paid_now).quantize(Decimal("0.01"))
    bill.balance_due = max(Decimal("0.00"), (bill.total_amount - bill.amount_paid).quantize(Decimal("0.01")))
    bill.is_paid = bill.balance_due == Decimal("0.00")

    await db.commit()
    await db.refresh(bill)
    return bill