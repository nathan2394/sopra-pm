-- Migration 021: user eksternal (terpisah dari TeamMembers).
-- Aman dijalankan ulang.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.ExternalUsers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ExternalUsers (
        Id           INT IDENTITY(1,1) NOT NULL,
        Name         NVARCHAR(120) NOT NULL,
        Email        NVARCHAR(200) NOT NULL,
        PasswordHash NVARCHAR(255) NOT NULL,
        TelegramId   BIGINT        NULL,    
        CONSTRAINT PK_ExternalUsers PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT UQ_ExternalUsers_Email UNIQUE (Email)
    );
    PRINT 'created dbo.ExternalUsers';
END
GO

-- Satu akun Telegram hanya untuk satu user; boleh banyak yang masih kosong.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.ExternalUsers')
                 AND name = 'UX_ExternalUsers_TelegramId')
    CREATE UNIQUE INDEX UX_ExternalUsers_TelegramId
        ON dbo.ExternalUsers (TelegramId) WHERE TelegramId IS NOT NULL;
GO

-- Proyek yang boleh dilihat user eksternal.
IF OBJECT_ID('dbo.ProjectMembers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectMembers (
        ProjectId      INT NOT NULL,
        ExternalUserId INT NOT NULL,
        CONSTRAINT PK_ProjectMembers PRIMARY KEY CLUSTERED (ProjectId, ExternalUserId),
        CONSTRAINT FK_ProjectMembers_Project
            FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ProjectMembers_ExternalUser
            FOREIGN KEY (ExternalUserId) REFERENCES dbo.ExternalUsers(Id) ON DELETE CASCADE
    );
    PRINT 'created dbo.ProjectMembers';
END
GO

IF COL_LENGTH('dbo.QaFindings', 'ReportedByExternalId') IS NULL
    ALTER TABLE dbo.QaFindings ADD ReportedByExternalId INT NULL;
GO

IF OBJECT_ID('dbo.FK_QaFindings_ReportedByExternal', 'F') IS NULL
    ALTER TABLE dbo.QaFindings ADD CONSTRAINT FK_QaFindings_ReportedByExternal
        FOREIGN KEY (ReportedByExternalId) REFERENCES dbo.ExternalUsers(Id) ON DELETE SET NULL;
GO

PRINT 'Migration 021 selesai.';
GO
