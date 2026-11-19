-- The two halves of the Manajemen Temuan log.
--
-- Pengujian · Tester  -> RetestStatus, RetestAt, RetestById, RetestNote
-- Tindak Lanjut · Dev -> CheckStatus, CheckAt, CheckById, CheckNote
--
-- RetestStatus drives the log score: a finding still at NOK or Blm Retest costs
-- its Kategori's Pengali, so Nilai Akhir = 100 - SUM(those findings' Pengali).
-- CheckStatus is NULL while no developer has answered the finding yet, which is
-- what the log shows as "Menunggu developer" / "+ Tanggapi".

IF COL_LENGTH('dbo.QaFindings', 'RetestStatus') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD RetestStatus NVARCHAR(16) NULL,
            RetestAt     DATETIME2(3) NULL,
            RetestById   INT          NULL,
            RetestNote   NVARCHAR(MAX) NULL,
            CheckStatus  NVARCHAR(16) NULL,
            CheckAt      DATETIME2(3) NULL,
            CheckById    INT          NULL,
            CheckNote    NVARCHAR(MAX) NULL;
GO

-- Existing rows predate the retest column: read one off the workflow status they
-- were last left in. Nothing is inferred for the developer half, which stays NULL
-- so those findings show as still awaiting a response.
UPDATE dbo.QaFindings
   SET RetestStatus = CASE
                          WHEN [Status] IN ('Resolved', 'Closed') THEN 'OK'
                          WHEN [Status] = 'Reopened'              THEN 'NOK'
                          ELSE                                         'Blm Retest'
                      END
 WHERE RetestStatus IS NULL;
GO

IF EXISTS (
    SELECT 1
      FROM sys.columns
     WHERE object_id = OBJECT_ID('dbo.QaFindings')
       AND name = 'RetestStatus'
       AND is_nullable = 1
)
    ALTER TABLE dbo.QaFindings ALTER COLUMN RetestStatus NVARCHAR(16) NOT NULL;
GO

IF OBJECT_ID('dbo.DF_QaFindings_RetestStatus', 'D') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT DF_QaFindings_RetestStatus
            DEFAULT ('Blm Retest') FOR RetestStatus;
GO

IF OBJECT_ID('dbo.CK_QaFindings_RetestStatus', 'C') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT CK_QaFindings_RetestStatus
            CHECK (RetestStatus IN ('OK', 'NOK', 'Blm Retest', 'Confirm', 'Diluar Lingkup'));
GO

IF OBJECT_ID('dbo.CK_QaFindings_CheckStatus', 'C') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT CK_QaFindings_CheckStatus
            CHECK (CheckStatus IS NULL OR CheckStatus IN ('Done', 'In progress', 'Confirm'));
GO

IF OBJECT_ID('dbo.FK_QaFindings_RetestBy', 'F') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT FK_QaFindings_RetestBy
            FOREIGN KEY (RetestById) REFERENCES dbo.TeamMembers(Id) ON DELETE NO ACTION;
GO

IF OBJECT_ID('dbo.FK_QaFindings_CheckBy', 'F') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT FK_QaFindings_CheckBy
            FOREIGN KEY (CheckById) REFERENCES dbo.TeamMembers(Id) ON DELETE NO ACTION;
GO

-- The log is read per project and scored over the open retest states.
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
     WHERE name = 'IX_QaFindings_Retest'
       AND object_id = OBJECT_ID('dbo.QaFindings')
)
    CREATE INDEX IX_QaFindings_Retest
        ON dbo.QaFindings (ProjectId, RetestStatus) INCLUDE (Pengali);
GO
