-- Migration 024: usulan ide bulanan dari pelapor eksternal.
-- Aman dijalankan ulang.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.IdeaSubmissions', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.IdeaSubmissions (
        Id             INT IDENTITY(1,1) NOT NULL,
        ProjectId      INT            NOT NULL,
        ExternalUserId INT            NOT NULL,
        IdeaText       NVARCHAR(2000) NOT NULL,
        ImpactRating   TINYINT        NOT NULL,
        Period         CHAR(7)        NOT NULL,   -- contoh: 2026-12
        CreatedAt      DATETIME2      NOT NULL
            CONSTRAINT DF_IdeaSubmissions_CreatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_IdeaSubmissions PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT CK_IdeaSubmissions_Rating CHECK (ImpactRating BETWEEN 1 AND 10),
        CONSTRAINT UQ_IdeaSubmissions_OnePerMonth UNIQUE (ProjectId, ExternalUserId, Period),
        CONSTRAINT FK_IdeaSubmissions_Project
            FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
        CONSTRAINT FK_IdeaSubmissions_ExternalUser
            FOREIGN KEY (ExternalUserId) REFERENCES dbo.ExternalUsers(Id) ON DELETE CASCADE
    );
    CREATE INDEX IX_IdeaSubmissions_Period ON dbo.IdeaSubmissions (Period, ProjectId);
    PRINT 'created dbo.IdeaSubmissions';
END
GO

-- Migration rangkuman ide bulanan dari tim AI.
-- Aman dijalankan ulang.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.IdeaSummaries', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.IdeaSummaries (
        Id                    INT IDENTITY(1,1) NOT NULL,
        Period                CHAR(7)       NOT NULL,            -- contoh: 2026-11
        Status                NVARCHAR(20)  NOT NULL,            -- Requested, Done, Failed
        RequestedBy           INT           NULL,                -- TeamMembers.Id yang menekan tombol
        RequestedAt           DATETIME2     NOT NULL
            CONSTRAINT DF_IdeaSummaries_RequestedAt DEFAULT SYSUTCDATETIME(),
        CompletedAt           DATETIME2     NULL,
        Summary               NVARCHAR(MAX) NULL,                -- narasi "Ringkasan Umum"
        ImpactHighlight       NVARCHAR(MAX) NULL,                -- narasi dampak tertinggi
        ThemesJson            NVARCHAR(MAX) NULL,                -- daftar tema (JSON)
        RenderedText          NVARCHAR(MAX) NULL,                -- teks lengkap dari AI
        IdeaCountAtGeneration INT           NULL,                -- jumlah ide saat rangkuman dibuat
        CONSTRAINT PK_IdeaSummaries PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT UQ_IdeaSummaries_Period UNIQUE (Period),
        CONSTRAINT CK_IdeaSummaries_Status CHECK (Status IN ('Requested', 'Done', 'Failed')),
        CONSTRAINT CK_IdeaSummaries_Json CHECK (ThemesJson IS NULL OR ISJSON(ThemesJson) = 1),
        CONSTRAINT FK_IdeaSummaries_RequestedBy
            FOREIGN KEY (RequestedBy) REFERENCES dbo.TeamMembers(Id)
    );
    PRINT 'created dbo.IdeaSummaries';
END
GO