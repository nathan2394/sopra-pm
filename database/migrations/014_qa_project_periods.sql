-- Adds explicit UAT periods and one lifetime Production period per project.

IF OBJECT_ID('dbo.QaProjectPeriods', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.QaProjectPeriods (
        Id          INT             IDENTITY(1,1) NOT NULL,
        ProjectId   INT             NOT NULL,
        [Environment] NVARCHAR(20)  NOT NULL,
        Name        NVARCHAR(100)   NULL,
        StartDate   DATE            NOT NULL DEFAULT (CONVERT(date, SYSUTCDATETIME())),
        EndDate     DATE            NULL,
        [Status]    NVARCHAR(20)    NOT NULL DEFAULT ('Active'),
        ClosedAt    DATETIME2(3)    NULL,
        CreatedAt   DATETIME2(3)    NOT NULL DEFAULT (SYSUTCDATETIME()),
        UpdatedAt   DATETIME2(3)    NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_QaProjectPeriods PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT FK_QaProjectPeriods_Project
            FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
        CONSTRAINT CK_QaProjectPeriods_Environment
            CHECK ([Environment] IN ('Testing', 'Production')),
        CONSTRAINT CK_QaProjectPeriods_Status
            CHECK ([Status] IN ('Active', 'Closed'))
    );

    CREATE INDEX IX_QaProjectPeriods_Project_Environment
        ON dbo.QaProjectPeriods (ProjectId, [Environment], [Status]);
    CREATE UNIQUE INDEX UQ_QaProjectPeriods_ActiveTesting
        ON dbo.QaProjectPeriods (ProjectId)
        WHERE [Environment] = 'Testing' AND [Status] = 'Active';
    CREATE UNIQUE INDEX UQ_QaProjectPeriods_Production
        ON dbo.QaProjectPeriods (ProjectId)
        WHERE [Environment] = 'Production';
END;
GO

IF COL_LENGTH('dbo.QaFindings', 'QaPeriodId') IS NULL
BEGIN
    ALTER TABLE dbo.QaFindings ADD QaPeriodId INT NULL;
END;
GO

IF NOT EXISTS (
    SELECT 1
      FROM sys.foreign_keys
     WHERE name = 'FK_QaFindings_QaPeriod'
)
BEGIN
    ALTER TABLE dbo.QaFindings
        WITH CHECK
        ADD CONSTRAINT FK_QaFindings_QaPeriod
        FOREIGN KEY (QaPeriodId)
        REFERENCES dbo.QaProjectPeriods(Id)
        ON DELETE NO ACTION;
END;
GO

IF NOT EXISTS (
    SELECT 1
      FROM sys.indexes
     WHERE name = 'IX_QaFindings_QaPeriod'
       AND object_id = OBJECT_ID('dbo.QaFindings')
)
BEGIN
    CREATE INDEX IX_QaFindings_QaPeriod ON dbo.QaFindings (QaPeriodId);
END;
GO

-- Production is always available and never time-boxed.
INSERT INTO dbo.QaProjectPeriods (ProjectId, [Environment], Name, StartDate, [Status])
SELECT p.Id, 'Production', 'Production lifetime', CONVERT(date, SYSUTCDATETIME()), 'Active'
  FROM dbo.Projects p
 WHERE NOT EXISTS (
           SELECT 1
             FROM dbo.QaProjectPeriods q
            WHERE q.ProjectId = p.Id
              AND q.[Environment] = 'Production'
       );
GO
