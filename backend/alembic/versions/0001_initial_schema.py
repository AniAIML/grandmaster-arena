"""Initial normalized 17-table Grandmaster Arena schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-01 19:35:00
"""
from __future__ import annotations

from alembic import op
from app.database import Base
import app.models  # noqa: F401

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
