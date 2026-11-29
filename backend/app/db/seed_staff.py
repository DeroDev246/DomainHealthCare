import asyncio
import os

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.db.session import AsyncSessionLocal, engine
from app.models.hospital import StaffUser
from app.schemas.hospital import StaffRole

INITIAL_STAFF_USERS: list[dict[str, object]] = [
    {
        "email": "admin@domainhealthcare.co.ke",
        "full_name": "System Administrator",
        "password": os.getenv("SEED_ADMIN_PASSWORD", "Admin@Domain2026!"),
        "role": StaffRole.ADMIN,
    },
    {
        "email": "reception@domainhealthcare.co.ke",
        "full_name": "Grace Wanjiku",
        "password": os.getenv("SEED_RECEPTION_PASSWORD", "Reception@Domain2026!"),
        "role": StaffRole.RECEPTIONIST,
    },
    {
        "email": "scheduler@domainhealthcare.co.ke",
        "full_name": "David Otieno",
        "password": os.getenv("SEED_SCHEDULER_PASSWORD", "Scheduler@Domain2026!"),
        "role": StaffRole.SCHEDULING_RECEPTIONIST,
    },
    {
        "email": "dr.kamau@domainhealthcare.co.ke",
        "full_name": "Dr. Samuel Kamau",
        "password": os.getenv("SEED_DOCTOR_PASSWORD", "Doctor@Domain2026!"),
        "role": StaffRole.DOCTOR,
    },
    {
        "email": "billing@domainhealthcare.co.ke",
        "full_name": "Amina Hassan",
        "password": os.getenv("SEED_BILLING_PASSWORD", "Billing@Domain2026!"),
        "role": StaffRole.BILLING_STAFF,
    },
]


async def seed_staff_users(session: AsyncSession) -> dict[str, int]:
    created_count = 0
    skipped_count = 0

    for item in INITIAL_STAFF_USERS:
        normalized_email = str(item["email"]).strip().lower()
        existing = (
            await session.execute(select(StaffUser).where(StaffUser.email == normalized_email))
        ).scalars().first()

        if existing is not None:
            skipped_count += 1
            continue

        user = StaffUser(
            email=normalized_email,
            full_name=str(item["full_name"]),
            password_hash=hash_password(str(item["password"])),
            role=item["role"],  # type: ignore[arg-type]
            is_active=True,
        )
        session.add(user)
        created_count += 1

    await session.commit()
    return {"created": created_count, "skipped": skipped_count}


async def main() -> None:
    try:
        async with AsyncSessionLocal() as session:
            summary = await seed_staff_users(session)
        print(
            f"Staff seeding complete: created={summary['created']}, "
            f"already_present={summary['skipped']}"
        )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())