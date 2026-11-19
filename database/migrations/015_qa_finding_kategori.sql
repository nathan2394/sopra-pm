-- Adds the UAT finding category (Kategori) and its score multiplier (Pengali).
-- Kategori is the taxonomy the Manajemen Temuan log is built on; Pengali is the
-- weight it contributes to the log score, Nilai Akhir = 100 - SUM(open * Pengali),
-- where "open" means a finding still sitting at NOK or Blm Retest.
--
-- Severity (Critical/High/Medium/Low) stays on the row and is kept in step with
-- Kategori by the API, so the existing severity filters and metrics keep working.

IF COL_LENGTH('dbo.QaFindings', 'Kategori') IS NULL
    ALTER TABLE dbo.QaFindings ADD Kategori NVARCHAR(12) NULL;
GO

IF COL_LENGTH('dbo.QaFindings', 'Pengali') IS NULL
    ALTER TABLE dbo.QaFindings ADD Pengali INT NULL;
GO

-- Existing rows predate Kategori: derive one from the severity they were logged with.
UPDATE dbo.QaFindings
   SET Kategori = CASE Severity
                      WHEN 'Critical' THEN 'Fatal'
                      WHEN 'High'     THEN 'Mayor'
                      WHEN 'Medium'   THEN 'Minor'
                      ELSE                 'Kosmetik'
                  END
 WHERE Kategori IS NULL;
GO

UPDATE dbo.QaFindings
   SET Pengali = CASE Kategori
                     WHEN 'Fatal'    THEN 30
                     WHEN 'Mayor'    THEN 10
                     WHEN 'Minor'    THEN 2
                     WHEN 'Kosmetik' THEN 1
                     ELSE                 0
                 END
 WHERE Pengali IS NULL;
GO

IF EXISTS (
    SELECT 1
      FROM sys.columns
     WHERE object_id = OBJECT_ID('dbo.QaFindings')
       AND name = 'Kategori'
       AND is_nullable = 1
)
    ALTER TABLE dbo.QaFindings ALTER COLUMN Kategori NVARCHAR(12) NOT NULL;
GO

IF EXISTS (
    SELECT 1
      FROM sys.columns
     WHERE object_id = OBJECT_ID('dbo.QaFindings')
       AND name = 'Pengali'
       AND is_nullable = 1
)
    ALTER TABLE dbo.QaFindings ALTER COLUMN Pengali INT NOT NULL;
GO

IF OBJECT_ID('dbo.DF_QaFindings_Kategori', 'D') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT DF_QaFindings_Kategori DEFAULT ('Minor') FOR Kategori;
GO

IF OBJECT_ID('dbo.DF_QaFindings_Pengali', 'D') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT DF_QaFindings_Pengali DEFAULT (2) FOR Pengali;
GO

IF OBJECT_ID('dbo.CK_QaFindings_Kategori', 'C') IS NULL
    ALTER TABLE dbo.QaFindings
        ADD CONSTRAINT CK_QaFindings_Kategori
            CHECK (Kategori IN ('Kosmetik', 'Minor', 'Mayor', 'Fatal', 'Usulan', 'Data'));
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
     WHERE name = 'IX_QaFindings_Kategori'
       AND object_id = OBJECT_ID('dbo.QaFindings')
)
    CREATE INDEX IX_QaFindings_Kategori ON dbo.QaFindings (ProjectId, Kategori);
GO
