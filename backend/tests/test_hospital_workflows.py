# tests/test_hospital_workflows.py
from datetime import datetime, timezone
import pytest
from httpx import AsyncClient

from tests.conftest import login_and_get_headers


@pytest.mark.asyncio
async def test_jwt_login_and_role_permissions(
    client: AsyncClient,
    seeded_staff: dict[str, dict[str, str]],
) -> None:
    # Invalid credentials return 401
    bad_login = await client.post(
        "/api/v1/auth/token",
        data={"username": seeded_staff["receptionist"]["username"], "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    reception_headers = await login_and_get_headers(
        client,
        seeded_staff["receptionist"]["username"],
        seeded_staff["receptionist"]["password"],
    )
    doctor_headers = await login_and_get_headers(
        client,
        seeded_staff["doctor"]["username"],
        seeded_staff["doctor"]["password"],
    )

    # Receptionist cannot record doctor treatments (403)
    forbidden_treatment = await client.post(
        "/api/v1/appointments/999/treatment",
        headers=reception_headers,
        json={"clinical_notes": "Attempted by receptionist", "treatment_fee": 500.0, "prescriptions": []},
    )
    assert forbidden_treatment.status_code == 403

    # Doctor cannot create appointments (403)
    forbidden_create = await client.post(
        "/api/v1/appointments",
        headers=doctor_headers,
        json={
            "patient_id": 10,
            "patient_name": "Jane Doe",
            "patient_phone": "+254700000001",
            "doctor_id": 1,
            "doctor_name": "Dr. Samuel Kamau",
            "department": "General Medicine",
            "treatment_room": "Room 1",
            "scheduled_for": "2026-12-01T09:00:00Z",
            "appointment_type": "scheduled",
            "consultation_fee": 1500.0,
        },
    )
    assert forbidden_create.status_code == 403


@pytest.mark.asyncio
async def test_appointments_walk_in_schedule_treatment_and_billing(
    client: AsyncClient,
    seeded_staff: dict[str, dict[str, str]],
) -> None:
    reception_headers = await login_and_get_headers(
        client,
        seeded_staff["receptionist"]["username"],
        seeded_staff["receptionist"]["password"],
    )
    scheduler_headers = await login_and_get_headers(
        client,
        seeded_staff["scheduler"]["username"],
        seeded_staff["scheduler"]["password"],
    )
    doctor_headers = await login_and_get_headers(
        client,
        seeded_staff["doctor"]["username"],
        seeded_staff["doctor"]["password"],
    )
    billing_headers = await login_and_get_headers(
        client,
        seeded_staff["billing"]["username"],
        seeded_staff["billing"]["password"],
    )

    # 1. Book a scheduled appointment and a walk-in appointment
    scheduled_resp = await client.post(
        "/api/v1/appointments",
        headers=reception_headers,
        json={
            "patient_id": 101,
            "patient_name": "Brian Mutua",
            "patient_phone": "+254711000101",
            "doctor_id": 7,
            "doctor_name": "Dr. Samuel Kamau",
            "department": "Outpatient",
            "treatment_room": "Room A",
            "scheduled_for": "2026-12-10T08:30:00Z",
            "appointment_type": "scheduled",
            "consultation_fee": 1500.0,
        },
    )
    assert scheduled_resp.status_code == 201
    scheduled_appt = scheduled_resp.json()
    assert scheduled_appt["status"] == "booked"

    walk_in_resp = await client.post(
        "/api/v1/appointments",
        headers=reception_headers,
        json={
            "patient_id": 102,
            "patient_name": "Faith Njeri",
            "patient_phone": "+254711000102",
            "doctor_id": 7,
            "doctor_name": "Dr. Samuel Kamau",
            "department": "Outpatient",
            "treatment_room": "Room B",
            "scheduled_for": "2026-12-10T10:00:00Z",
            "appointment_type": "walk_in",
            "consultation_fee": 1500.0,
        },
    )
    assert walk_in_resp.status_code == 201
    walk_in_appt = walk_in_resp.json()
    assert walk_in_appt["status"] == "checked_in"

    # 2. Reschedule first appointment to an occupied slot -> 409 conflict
    conflict_reschedule = await client.patch(
        f"/api/v1/appointments/{scheduled_appt['id']}/reschedule",
        headers=reception_headers,
        json={"new_scheduled_for": "2026-12-10T10:00:00Z"},
    )
    assert conflict_reschedule.status_code == 409

    # Reschedule to a free slot -> 200
    valid_reschedule = await client.patch(
        f"/api/v1/appointments/{scheduled_appt['id']}/reschedule",
        headers=reception_headers,
        json={"new_scheduled_for": "2026-12-10T09:00:00Z", "new_treatment_room": "Room A"},
    )
    assert valid_reschedule.status_code == 200
    assert valid_reschedule.json()["status"] == "rescheduled"

    # 3. Daily treatment schedule shows doctor name, patient info, and treatment room in chronological order
    schedule_resp = await client.get(
        "/api/v1/schedules/daily",
        headers=scheduler_headers,
        params={"schedule_date": "2026-12-10", "doctor_id": 7},
    )
    assert schedule_resp.status_code == 200
    schedule_items = schedule_resp.json()
    assert len(schedule_items) == 2
    assert schedule_items[0]["patient_name"] == "Brian Mutua"
    assert schedule_items[0]["doctor_name"] == "Dr. Samuel Kamau"
    assert schedule_items[0]["treatment_room"] == "Room A"
    assert schedule_items[1]["patient_name"] == "Faith Njeri"
    assert schedule_items[1]["treatment_room"] == "Room B"

    # 4. Doctor records clinical notes and prescriptions before check-out
    treatment_resp = await client.post(
        f"/api/v1/appointments/{scheduled_appt['id']}/treatment",
        headers=doctor_headers,
        json={
            "doctor_id": 7,
            "clinical_notes": "Acute bronchitis; chest clear on auscultation.",
            "treatment_fee": 800.0,
            "prescriptions": [
                {
                    "medication_name": "Amoxicillin 500mg",
                    "dosage": "500mg",
                    "frequency": "Every 8 hours",
                    "duration_days": 5,
                    "unit_price": 25.0,
                    "quantity": 15,
                }
            ],
        },
    )
    assert treatment_resp.status_code == 200
    assert treatment_resp.json()["status"] == "treated"
    assert treatment_resp.json()["medication_total"] == 375.0

    # 5. Check-out calculates total fee (1500 + 800 + 375 + 0 = 2675.0) and queues bill email
    checkout_resp = await client.post(
        "/api/v1/billing/checkout",
        headers=billing_headers,
        json={
            "appointment_id": scheduled_appt["id"],
            "bill_recipient_email": "brian.mutua@example.com",
        },
    )
    assert checkout_resp.status_code == 201
    bill = checkout_resp.json()
    assert bill["total_amount"] == 2675.0
    assert bill["balance_due"] == 2675.0
    assert bill["is_paid"] is False
    assert len(client.sent_emails) == 1  # type: ignore[attr-defined]
    assert client.sent_emails[0]["recipient_email"] == "brian.mutua@example.com"  # type: ignore[attr-defined]

    # 6. Record partial payment, then settle remaining balance
    partial_pay = await client.post(
        f"/api/v1/billing/bills/{bill['bill_id']}/payments",
        headers=billing_headers,
        json={"amount_paid": 1000.0, "payment_method": "mpesa", "reference_code": "TKL998877"},
    )
    assert partial_pay.status_code == 200
    assert partial_pay.json()["balance_due"] == 1675.0
    assert partial_pay.json()["is_paid"] is False

    final_pay = await client.post(
        f"/api/v1/billing/bills/{bill['bill_id']}/payments",
        headers=billing_headers,
        json={"amount_paid": 1675.0, "payment_method": "cash"},
    )
    assert final_pay.status_code == 200
    assert final_pay.json()["balance_due"] == 0.0
    assert final_pay.json()["is_paid"] is True


@pytest.mark.asyncio
async def test_no_show_penalty_included_at_checkout(
    client: AsyncClient,
    seeded_staff: dict[str, dict[str, str]],
) -> None:
    reception_headers = await login_and_get_headers(
        client,
        seeded_staff["receptionist"]["username"],
        seeded_staff["receptionist"]["password"],
    )
    billing_headers = await login_and_get_headers(
        client,
        seeded_staff["billing"]["username"],
        seeded_staff["billing"]["password"],
    )

    appt_resp = await client.post(
        "/api/v1/appointments",
        headers=reception_headers,
        json={
            "patient_id": 205,
            "patient_name": "Kevin Kariuki",
            "patient_phone": "+254722000205",
            "doctor_id": 9,
            "doctor_name": "Dr. Lucy Mwangi",
            "department": "Dermatology",
            "treatment_room": "Room C",
            "scheduled_for": datetime(2026, 12, 15, 11, 0, tzinfo=timezone.utc).isoformat(),
            "appointment_type": "scheduled",
            "consultation_fee": 2000.0,
        },
    )
    assert appt_resp.status_code == 201
    appt_id = appt_resp.json()["id"]

    cancel_resp = await client.post(
        f"/api/v1/appointments/{appt_id}/cancel",
        headers=reception_headers,
        json={"reason": "Late cancellation / no-show", "apply_no_show_penalty": True},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["no_show_penalty"] == 500.0