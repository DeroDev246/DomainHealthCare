"""create initial hospital tables

Revision ID: 0001_initial_hospital
Revises:
Create Date: 2026-11-25 13:13:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial_hospital"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "staff_users",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column(
            "role",
            sa.Enum(
                "ADMIN",
                "RECEPTIONIST",
                "SCHEDULING_RECEPTIONIST",
                "DOCTOR",
                "BILLING_STAFF",
                name="staff_role_enum",
            ),
            nullable=False,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False),
    )
    op.create_index("ix_staff_users_id", "staff_users", ["id"])
    op.create_index("ix_staff_users_email", "staff_users", ["email"], unique=True)
    op.create_index("ix_staff_users_role", "staff_users", ["role"])

    op.create_table(
        "appointments",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("patient_id", sa.Integer(), nullable=False),
        sa.Column("patient_name", sa.String(length=150), nullable=False),
        sa.Column("patient_phone", sa.String(length=30), nullable=False),
        sa.Column("doctor_id", sa.Integer(), nullable=False),
        sa.Column("doctor_name", sa.String(length=150), nullable=False),
        sa.Column("department", sa.String(length=100), nullable=False),
        sa.Column("treatment_room", sa.String(length=50), nullable=False),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "appointment_type",
            sa.Enum("SCHEDULED", "WALK_IN", name="appointment_type_enum"),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum(
                "BOOKED",
                "CHECKED_IN",
                "RESCHEDULED",
                "TREATED",
                "CANCELLED",
                "NO_SHOW",
                "COMPLETED",
                name="appointment_status_enum",
            ),
            nullable=False,
        ),
        sa.Column("consultation_fee", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("treatment_fee", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("no_show_penalty", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("cancellation_reason", sa.String(length=250), nullable=True),
        sa.Column("clinical_notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index("ix_appointments_id", "appointments", ["id"])
    op.create_index("ix_appointments_patient_id", "appointments", ["patient_id"])
    op.create_index("ix_appointments_doctor_id", "appointments", ["doctor_id"])
    op.create_index("ix_appointments_department", "appointments", ["department"])
    op.create_index("ix_appointments_scheduled_for", "appointments", ["scheduled_for"])
    op.create_index("ix_appointments_status", "appointments", ["status"])

    op.create_table(
        "prescriptions",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("appointment_id", sa.Integer(), nullable=False),
        sa.Column("medication_name", sa.String(length=150), nullable=False),
        sa.Column("dosage", sa.String(length=100), nullable=False),
        sa.Column("frequency", sa.String(length=100), nullable=False),
        sa.Column("duration_days", sa.Integer(), nullable=False),
        sa.Column("unit_price", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("line_total", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.ForeignKeyConstraint(
            ["appointment_id"],
            ["appointments.id"],
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_prescriptions_id", "prescriptions", ["id"])
    op.create_index("ix_prescriptions_appointment_id", "prescriptions", ["appointment_id"])

    op.create_table(
        "bills",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("appointment_id", sa.Integer(), nullable=False),
        sa.Column("patient_id", sa.Integer(), nullable=False),
        sa.Column("patient_name", sa.String(length=150), nullable=False),
        sa.Column("recipient_email", sa.String(length=255), nullable=False),
        sa.Column("consultation_fee", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("treatment_fee", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("medication_total", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("no_show_penalty", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("total_amount", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("amount_paid", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("balance_due", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("is_paid", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["appointment_id"],
            ["appointments.id"],
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("appointment_id"),
    )
    op.create_index("ix_bills_id", "bills", ["id"])
    op.create_index("ix_bills_appointment_id", "bills", ["appointment_id"])
    op.create_index("ix_bills_patient_id", "bills", ["patient_id"])

    op.create_table(
        "payments",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("bill_id", sa.Integer(), nullable=False),
        sa.Column("amount_paid", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("payment_method", sa.String(length=50), nullable=False),
        sa.Column("reference_code", sa.String(length=100), nullable=True),
        sa.Column(
            "paid_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["bill_id"],
            ["bills.id"],
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_payments_id", "payments", ["id"])
    op.create_index("ix_payments_bill_id", "payments", ["bill_id"])


def downgrade() -> None:
    op.drop_index("ix_payments_bill_id", table_name="payments")
    op.drop_index("ix_payments_id", table_name="payments")
    op.drop_table("payments")

    op.drop_index("ix_bills_patient_id", table_name="bills")
    op.drop_index("ix_bills_appointment_id", table_name="bills")
    op.drop_index("ix_bills_id", table_name="bills")
    op.drop_table("bills")

    op.drop_index("ix_prescriptions_appointment_id", table_name="prescriptions")
    op.drop_index("ix_prescriptions_id", table_name="prescriptions")
    op.drop_table("prescriptions")

    op.drop_index("ix_appointments_status", table_name="appointments")
    op.drop_index("ix_appointments_scheduled_for", table_name="appointments")
    op.drop_index("ix_appointments_department", table_name="appointments")
    op.drop_index("ix_appointments_doctor_id", table_name="appointments")
    op.drop_index("ix_appointments_patient_id", table_name="appointments")
    op.drop_index("ix_appointments_id", table_name="appointments")
    op.drop_table("appointments")

    op.drop_index("ix_staff_users_role", table_name="staff_users")
    op.drop_index("ix_staff_users_email", table_name="staff_users")
    op.drop_index("ix_staff_users_id", table_name="staff_users")
    op.drop_table("staff_users")

    sa.Enum(name="appointment_status_enum").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="appointment_type_enum").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="staff_role_enum").drop(op.get_bind(), checkfirst=True)