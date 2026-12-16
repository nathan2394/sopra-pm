-- Migration 023: tambah environment SIT. Aman dijalankan ulang.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
GO

BEGIN TRANSACTION;

IF OBJECT_ID('dbo.CK_QaFindings_Environment', 'C') IS NOT NULL
    ALTER TABLE dbo.QaFindings DROP CONSTRAINT CK_QaFindings_Environment;
ALTER TABLE dbo.QaFindings ADD CONSTRAINT CK_QaFindings_Environment
    CHECK ([Environment] IN ('SIT', 'Testing', 'Production'));

IF OBJECT_ID('dbo.CK_QaProjectPeriods_Environment', 'C') IS NOT NULL
    ALTER TABLE dbo.QaProjectPeriods DROP CONSTRAINT CK_QaProjectPeriods_Environment;
ALTER TABLE dbo.QaProjectPeriods ADD CONSTRAINT CK_QaProjectPeriods_Environment
    CHECK ([Environment] IN ('SIT', 'Testing', 'Production'));

COMMIT TRANSACTION;
GO

-- Satu SIT aktif per proyek.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.QaProjectPeriods')
                 AND name = 'UQ_QaProjectPeriods_ActiveSIT')
    CREATE UNIQUE INDEX UQ_QaProjectPeriods_ActiveSIT
        ON dbo.QaProjectPeriods (ProjectId)
        WHERE [Environment] = 'SIT' AND [Status] = 'Active';
GO