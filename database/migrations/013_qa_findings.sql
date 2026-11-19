-- Adds project-level QA ownership and Agile bug tracking for test and production.

IF OBJECT_ID('dbo.ProjectQaControllers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectQaControllers (
        ProjectId  INT             NOT NULL,
        MemberId   INT             NOT NULL,
        CreatedAt  DATETIME2(3)    NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_ProjectQaControllers PRIMARY KEY CLUSTERED (ProjectId, MemberId),
        CONSTRAINT FK_ProjectQaControllers_Project
            FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ProjectQaControllers_Member
            FOREIGN KEY (MemberId) REFERENCES dbo.TeamMembers(Id) ON DELETE NO ACTION
    );
END;
GO

IF OBJECT_ID('dbo.QaFindings', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.QaFindings (
        Id             INT             IDENTITY(1,1) NOT NULL,
        BugRef         NVARCHAR(24)    NOT NULL,
        ProjectId      INT             NOT NULL,
        SprintId       INT             NULL,
        BacklogItemId  INT             NULL,
        [Environment]  NVARCHAR(20)    NOT NULL DEFAULT ('Testing'),
        Title          NVARCHAR(240)   NOT NULL,
        [Description]  NVARCHAR(MAX)   NULL,
        StepsToReproduce NVARCHAR(MAX) NULL,
        ExpectedResult NVARCHAR(MAX)   NULL,
        ActualResult   NVARCHAR(MAX)   NULL,
        Severity       NVARCHAR(20)    NOT NULL DEFAULT ('Medium'),
        Priority       NVARCHAR(4)     NOT NULL DEFAULT ('P3'),
        [Status]       NVARCHAR(24)    NOT NULL DEFAULT ('Open'),
        QaPeriodId     INT             NULL,
        QaControllerId INT             NOT NULL,
        ReportedById   INT             NULL,
        AssignedToId   INT             NULL,
        FoundAt        DATETIME2(3)    NOT NULL DEFAULT (SYSUTCDATETIME()),
        TargetDate     DATE            NULL,
        ResolvedAt     DATETIME2(3)    NULL,
        CreatedAt      DATETIME2(3)    NOT NULL DEFAULT (SYSUTCDATETIME()),
        UpdatedAt      DATETIME2(3)    NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_QaFindings PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT UQ_QaFindings_BugRef UNIQUE (BugRef),
        CONSTRAINT FK_QaFindings_Project
            FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
        CONSTRAINT FK_QaFindings_Sprint
            FOREIGN KEY (SprintId) REFERENCES dbo.Sprints(Id) ON DELETE SET NULL,
        CONSTRAINT FK_QaFindings_Backlog
            FOREIGN KEY (BacklogItemId) REFERENCES dbo.BacklogItems(Id) ON DELETE SET NULL,
        CONSTRAINT FK_QaFindings_Controller
            FOREIGN KEY (QaControllerId) REFERENCES dbo.TeamMembers(Id) ON DELETE NO ACTION,
        CONSTRAINT FK_QaFindings_ReportedBy
            FOREIGN KEY (ReportedById) REFERENCES dbo.TeamMembers(Id) ON DELETE SET NULL,
        CONSTRAINT CK_QaFindings_Environment
            CHECK ([Environment] IN ('Testing', 'Production')),
        CONSTRAINT CK_QaFindings_Severity
            CHECK (Severity IN ('Critical', 'High', 'Medium', 'Low')),
        CONSTRAINT CK_QaFindings_Priority
            CHECK (Priority IN ('P1', 'P2', 'P3', 'P4')),
        CONSTRAINT CK_QaFindings_Status
            CHECK ([Status] IN ('Open', 'In Progress', 'Ready for Retest', 'Resolved', 'Closed', 'Reopened'))
    );

    CREATE INDEX IX_QaFindings_Project_Status
        ON dbo.QaFindings (ProjectId, [Status]);
    CREATE INDEX IX_QaFindings_Environment
        ON dbo.QaFindings ([Environment]);
    CREATE INDEX IX_QaFindings_Controller
        ON dbo.QaFindings (QaControllerId);
END;
GO

-- Guarantee existing projects receive a QA owner without overwriting explicit assignments.
DECLARE @FallbackQaMemberId INT =
    (SELECT TOP 1 Id FROM dbo.TeamMembers WHERE LOWER(Role) = 'qa' AND ISNULL(IsActive, 1) = 1 ORDER BY Id);

IF @FallbackQaMemberId IS NOT NULL
BEGIN
    INSERT INTO dbo.ProjectQaControllers (ProjectId, MemberId)
    SELECT p.Id, @FallbackQaMemberId
      FROM dbo.Projects p
     WHERE p.[Status] <> 'Archived'
       AND NOT EXISTS (
           SELECT 1
             FROM dbo.ProjectQaControllers pqc
            WHERE pqc.ProjectId = p.Id
       );
END;
GO

IF OBJECT_ID('dbo.TR_QaFindings_UpdatedAt', 'TR') IS NOT NULL
    DROP TRIGGER dbo.TR_QaFindings_UpdatedAt;
GO

CREATE TRIGGER dbo.TR_QaFindings_UpdatedAt
ON dbo.QaFindings
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE f
       SET UpdatedAt = SYSUTCDATETIME()
      FROM dbo.QaFindings f
     INNER JOIN inserted i ON i.Id = f.Id;
END;
GO
