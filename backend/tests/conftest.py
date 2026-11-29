# tests/conftest.py
from collections.abc import AsyncGenerator
import os

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.security import hash_password
from app.db.session import Base, get_db
from app.main import app
from app.models.hospital import StaffUser
from app.routers import billing as billing_router
from app.schemas.hospital import StaffRole

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "sqlite+aiosqlite:///:memory:",
)

test_engine = create_async_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False} if TEST_DATABASE_URL.startswith("sqlite") else {},
)

TestSessionLocal = async_sessionmaker(
    bind=test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


@pytest_asyncio.fixture(autouse=True)
async def prepare_database() -> AsyncGenerator[None, None]:
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    async with TestSessionLocal() as session:
        yield session


@pytest_asyncio.fixture
async def seeded_staff(db_session: AsyncSession) -> dict[str, dict[str, str]]:
    credentials = {
        "admin": ("admin@domainhealthcare.co.ke", "AdminPass123!", StaffRole.ADMIN),
        "receptionist": ("reception@domainhealthcare.co.ke", "ReceptionPass123!", StaffRole.RECEPTIONIST),
        "scheduler": ("scheduler@domainhealthcare.co.ke", "SchedulerPass123!", StaffRole.SCHEDULING_RECEPTIONIST),
        "doctor": ("dr.kamau@domainhealthcare.co.ke", "DoctorPass123!", StaffRole.DOCTOR),
        "billing": ("billing@domainhealthcare.co.ke", "BillingPass123!", StaffRole.BILLING_STAFF),
    }

    for _, (email, raw_password, role) in credentials.items():
        user = StaffUser(
            email=email,
            full_name=f"Test {role.value}",
            password_hash=hash_password(raw_password),
            role=role,
            is_active=True,
        )
        db_session.add(user)

    await db_session.commit()
    return {
        key: {"username": email, "password": raw_password}
        for key, (email, raw_password, _) in credentials.items()
    }


@pytest_asyncio.fixture
async def client(db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch) -> AsyncGenerator[AsyncClient, None]:
    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    sent_emails: list[dict[str, object]] = []

    def fake_dispatch_bill_email(recipient_email: str, bill_id: int, total_amount: str, is_paid: bool) -> None:
        sent_emails.append(
            {
                "recipient_email": recipient_email,
                "bill_id": bill_id,
                "total_amount": total_amount,
                "is_paid": is_paid,
            }
        )

    monkeypatch.setattr(billing_router, "dispatch_bill_email", fake_dispatch_bill_email)
    app.dependency_overrides[get_db] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        async_client.sent_emails = sent_emails  # type: ignore[attr-defined]
        yield async_client

    app.dependency_overrides.clear()


async def login_and_get_headers(client: AsyncClient, username: str, password: str) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/token",
        data={"username": username, "password": password},
    )
    assert response.status_code == 200
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}