-- Lampiran: the screenshots and recordings a temuan carries.
--
-- Same shape as dbo.BacklogAttachments from migration 004, for the same reason:
-- the bytes live in the row so there is nothing to configure on the IIS app pool
-- and the files are covered by the existing database backup. That only holds
-- while attachments stay small, which the API's 10 MB per-file cap enforces.

IF OBJECT_ID('dbo.QaFindingAttachments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.QaFindingAttachments (
        Id          INT             IDENTITY(1,1) NOT NULL,
        FindingId   INT             NOT NULL,
        [Name]      NVARCHAR(260)   NOT NULL,
        ContentType NVARCHAR(100)   NOT NULL,   -- image/png, image/jpeg, application/pdf, ...
        [Size]      INT             NOT NULL,
        [Data]      VARBINARY(MAX)  NOT NULL,
        CreatedBy   INT             NULL,       -- FK -> TeamMembers.Id
        CreatedAt   DATETIME2(3)    NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_QaFindingAttachments PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT FK_QaFindingAttachments_Finding
            FOREIGN KEY (FindingId) REFERENCES dbo.QaFindings(Id)  ON DELETE CASCADE,
        CONSTRAINT FK_QaFindingAttachments_Actor
            FOREIGN KEY (CreatedBy) REFERENCES dbo.TeamMembers(Id) ON DELETE SET NULL
    );
END
GO

-- The log reads a temuan's lampiran in upload order.
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
     WHERE object_id = OBJECT_ID('dbo.QaFindingAttachments')
       AND name = 'IX_QaFindingAttachments_Finding'
)
    CREATE INDEX IX_QaFindingAttachments_Finding
        ON dbo.QaFindingAttachments (FindingId, CreatedAt);
GO
