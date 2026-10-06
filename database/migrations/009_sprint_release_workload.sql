-- =====================================================================
-- SOPRA PM — Migration 009  (Enhancement phases P1–P3)
-- Columns only: no new tables, no existing column changes meaning.
--
--   BacklogItems.PhaseOrder             roadmap ordering of phases
--   BacklogItems.ReleaseCode            lightweight release grouping
--   BacklogItems.DeploymentEnvironment  Dev | UAT | Production
--   BacklogItems.DeploymentStatus       Not Ready | Ready | Deployed | Rolled Back
--   BacklogItems.DeploymentDate         when it actually went out
--   Tasks.EstimatedHours / ActualHours  optional effort tracking (P3)
--   Projects.StartDate / TargetDate     project-level roadmap dates
--
-- Safe to re-run.
-- =====================================================================

SET NOCOUNT ON;
GO

-- ---------- BacklogItems: phase ordering + release/deployment ----------
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BacklogItems') AND name = 'PhaseOrder')
    ALTER TABLE dbo.BacklogItems ADD PhaseOrder INT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BacklogItems') AND name = 'ReleaseCode')
    ALTER TABLE dbo.BacklogItems ADD ReleaseCode NVARCHAR(50) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BacklogItems') AND name = 'DeploymentEnvironment')
    ALTER TABLE dbo.BacklogItems ADD DeploymentEnvironment NVARCHAR(30) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BacklogItems') AND name = 'DeploymentStatus')
    ALTER TABLE dbo.BacklogItems ADD DeploymentStatus NVARCHAR(30) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BacklogItems') AND name = 'DeploymentDate')
    ALTER TABLE dbo.BacklogItems ADD DeploymentDate DATETIME2(3) NULL;
GO

-- Derive PhaseOrder from the trailing number in "Phase 1", "Phase 2"... so the
-- roadmap has a sane default order without anyone retyping the phases.
UPDATE dbo.BacklogItems
   SET PhaseOrder = TRY_CAST(
         LTRIM(RTRIM(SUBSTRING(Phase, PATINDEX('%[0-9]%', Phase),
               LEN(Phase) - PATINDEX('%[0-9]%', Phase) + 1))) AS INT)
 WHERE PhaseOrder IS NULL
   AND Phase IS NOT NULL
   AND PATINDEX('%[0-9]%', Phase) > 0;
GO

-- ---------- Tasks: optional effort tracking ----------
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Tasks') AND name = 'EstimatedHours')
    ALTER TABLE dbo.Tasks ADD EstimatedHours DECIMAL(5,2) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Tasks') AND name = 'ActualHours')
    ALTER TABLE dbo.Tasks ADD ActualHours DECIMAL(5,2) NULL;
GO

-- ---------- Projects: roadmap dates ----------
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'StartDate')
    ALTER TABLE dbo.Projects ADD StartDate DATE NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'TargetDate')
    ALTER TABLE dbo.Projects ADD TargetDate DATE NULL;
GO

-- Release planning always groups by code; deployment views filter by status.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.BacklogItems') AND name = 'IX_BacklogItems_Release')
    CREATE INDEX IX_BacklogItems_Release ON dbo.BacklogItems (ReleaseCode, DeploymentStatus);
GO

PRINT 'Migration 009 applied: phase order, release/deployment, effort, project dates.';
GO
