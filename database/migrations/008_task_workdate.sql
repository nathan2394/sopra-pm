-- =====================================================================
-- SOPRA PM — Migration 008  (Enhancement Phase 2 / priority P0)
-- Daily tasks get an explicit working date, rather than being inferred
-- from CreatedAt/UpdatedAt.
--
--   Tasks.WorkDate     DATE          — the day the work is planned for
--   Tasks.CompletedAt  DATETIME2(3)  — when it was actually finished
--   Tasks.DailyNote    NVARCHAR(MAX) — the person's own note for the day
--
-- Existing rows are backfilled so nothing disappears from the daily view
-- the moment the API switches to WorkDate. No table is added and no
-- existing column changes meaning.
-- Safe to re-run.
-- =====================================================================

SET NOCOUNT ON;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns
               WHERE object_id = OBJECT_ID('dbo.Tasks') AND name = 'WorkDate')
    ALTER TABLE dbo.Tasks ADD WorkDate DATE NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns
               WHERE object_id = OBJECT_ID('dbo.Tasks') AND name = 'CompletedAt')
    ALTER TABLE dbo.Tasks ADD CompletedAt DATETIME2(3) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns
               WHERE object_id = OBJECT_ID('dbo.Tasks') AND name = 'DailyNote')
    ALTER TABLE dbo.Tasks ADD DailyNote NVARCHAR(MAX) NULL;
GO

-- ---------- Backfill ----------
-- WorkDate: the day the task was raised is the best evidence we have of the
-- day it was worked. Without this every existing task would vanish from the
-- daily view as soon as the API stops reading CreatedAt.
UPDATE dbo.Tasks
   SET WorkDate = CAST(CreatedAt AS DATE)
 WHERE WorkDate IS NULL AND CreatedAt IS NOT NULL;
GO

-- CompletedAt: for tasks already finished, the last touch is the closest
-- thing to a completion time. Left NULL for anything still open.
UPDATE dbo.Tasks
   SET CompletedAt = UpdatedAt
 WHERE CompletedAt IS NULL
   AND UpdatedAt IS NOT NULL
   AND LOWER(LTRIM(RTRIM([Status]))) IN ('done', 'complete', 'completed', 'closed');
GO

-- The daily view always filters on WorkDate, usually with an assignee.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.Tasks') AND name = 'IX_Tasks_WorkDate')
    CREATE INDEX IX_Tasks_WorkDate ON dbo.Tasks (WorkDate, AssigneeId);
GO

PRINT 'Migration 008 applied: Tasks.WorkDate / CompletedAt / DailyNote (+backfill).';
GO
