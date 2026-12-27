"""
Migration 006: Approval Workflow

Adds approval workflow support with two tables:

  1. approval_requests — mutable current-state projection
     - At most one active request per (project_id, run_id)
     - Tracks the CURRENT approval status for a verification run
     - Updated in-place via atomic conditional transitions

  2. approval_decisions — immutable append-only decision log
     - Every state transition appends an immutable record
     - NEVER UPDATE, NEVER DELETE
     - Authoritative compliance history

This migration is additive-only. No existing data is modified or destroyed.
"""
from __future__ import annotations

import aiosqlite

MIGRATION_ID = "006"
MIGRATION_NAME = "approval_workflow"


async def up(db: aiosqlite.Connection) -> None:
    """Create approval_requests and approval_decisions tables."""

    # 1. approval_requests — mutable current-state projection
    await db.execute(
        """
        CREATE TABLE IF NOT EXISTS approval_requests (
            project_id TEXT NOT NULL,
            run_id TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'PENDING',
            reason TEXT DEFAULT '',
            submitted_by TEXT NOT NULL,
            submitted_at TEXT NOT NULL,
            decision_by TEXT DEFAULT NULL,
            decision_at TEXT DEFAULT NULL,
            PRIMARY KEY (project_id, run_id)
        )
        """
    )
    await db.execute(
        "CREATE INDEX IF NOT EXISTS idx_appr_proj ON approval_requests (project_id)"
    )
    await db.execute(
        "CREATE INDEX IF NOT EXISTS idx_appr_status ON approval_requests (project_id, status)"
    )

    # 2. approval_decisions — immutable append-only decision log
    await db.execute(
        """
        CREATE TABLE IF NOT EXISTS approval_decisions (
            decision_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            run_id TEXT NOT NULL,
            action TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            reason TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            data_json TEXT DEFAULT '{}'
        )
        """
    )
    await db.execute(
        "CREATE INDEX IF NOT EXISTS idx_apprd_proj_run ON approval_decisions (project_id, run_id)"
    )
    await db.execute(
        "CREATE INDEX IF NOT EXISTS idx_apprd_proj_time ON approval_decisions (project_id, created_at)"
    )

    await db.commit()
