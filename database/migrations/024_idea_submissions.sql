-- Migration 024: usulan ide bulanan dari pelapor eksternal (impact berbobot, shortlist, catatan tim).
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
        -- Bobot dari tombol bot: 10 Krusial, 8 Dongkrak Bisnis, 5 Percepat Kerja, 2 Nyaman Dipakai.
        -- NULL hanya untuk ide lama yang nilainya hilang; API mewajibkan nilai pada ide baru.
        ImpactRating   TINYINT        NULL,
        Period         CHAR(7)        NOT NULL,   -- contoh: 2026-12
        CreatedAt      DATETIME2      NOT NULL
            CONSTRAINT DF_IdeaSubmissions_CreatedAt DEFAULT SYSUTCDATETIME(),
        -- Tindak lanjut internal tim; pelapor tidak melihatnya.
        IsShortlisted  BIT            NOT NULL
            CONSTRAINT DF_IdeaSubmissions_IsShortlisted DEFAULT 0,
        TeamNote       NVARCHAR(1000) NULL,
        NoteBy         INT            NULL,       -- TeamMembers.Id terakhir yang mengubah catatan
        NoteAt         DATETIME2      NULL,
        CONSTRAINT PK_IdeaSubmissions PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT CK_IdeaSubmissions_Impact CHECK (ImpactRating IN (2, 5, 8, 10)),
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

-- Upgrade untuk tabel dari versi sebelumnya (rating 1-10 atau kolom Category).
-- Tiap langkah dipisah GO supaya kolom baru sudah dikenal di batch berikutnya.
IF OBJECT_ID('dbo.CK_IdeaSubmissions_Rating', 'C') IS NOT NULL
BEGIN
    ALTER TABLE dbo.IdeaSubmissions DROP CONSTRAINT CK_IdeaSubmissions_Rating;
    PRINT 'dropped CK_IdeaSubmissions_Rating (1-10)';
END
IF COL_LENGTH('dbo.IdeaSubmissions', 'ImpactRating') IS NULL
BEGIN
    ALTER TABLE dbo.IdeaSubmissions ADD ImpactRating TINYINT NULL;
    PRINT 'added dbo.IdeaSubmissions.ImpactRating';
END
GO

-- Hanya bobot 2, 5, 8, 10 yang berlaku. Nilai lain dari aturan lama dikosongkan.
IF OBJECT_ID('dbo.CK_IdeaSubmissions_Impact', 'C') IS NULL
BEGIN
    UPDATE dbo.IdeaSubmissions SET ImpactRating = NULL
     WHERE ImpactRating NOT IN (2, 5, 8, 10);
    ALTER TABLE dbo.IdeaSubmissions ADD CONSTRAINT CK_IdeaSubmissions_Impact
        CHECK (ImpactRating IN (2, 5, 8, 10));
    PRINT 'added CK_IdeaSubmissions_Impact';
END
GO

-- Kolom Category dari percobaan sebelumnya tidak dipakai lagi.
IF OBJECT_ID('dbo.CK_IdeaSubmissions_Category', 'C') IS NOT NULL
    ALTER TABLE dbo.IdeaSubmissions DROP CONSTRAINT CK_IdeaSubmissions_Category;
IF COL_LENGTH('dbo.IdeaSubmissions', 'Category') IS NOT NULL
BEGIN
    ALTER TABLE dbo.IdeaSubmissions DROP COLUMN Category;
    PRINT 'dropped dbo.IdeaSubmissions.Category';
END
GO

IF COL_LENGTH('dbo.IdeaSubmissions', 'IsShortlisted') IS NULL
BEGIN
    ALTER TABLE dbo.IdeaSubmissions ADD IsShortlisted BIT NOT NULL
        CONSTRAINT DF_IdeaSubmissions_IsShortlisted DEFAULT 0;
    PRINT 'added dbo.IdeaSubmissions.IsShortlisted';
END
IF COL_LENGTH('dbo.IdeaSubmissions', 'TeamNote') IS NULL
    ALTER TABLE dbo.IdeaSubmissions ADD TeamNote NVARCHAR(1000) NULL;
IF COL_LENGTH('dbo.IdeaSubmissions', 'NoteBy') IS NULL
    ALTER TABLE dbo.IdeaSubmissions ADD NoteBy INT NULL;
IF COL_LENGTH('dbo.IdeaSubmissions', 'NoteAt') IS NULL
    ALTER TABLE dbo.IdeaSubmissions ADD NoteAt DATETIME2 NULL;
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