-- =====================================================================
-- SOPRA PM — Migration 019
-- Q&A filed with a weekly recording.
--
-- One row = one question and its answer, both written by the presenter
-- when they file the recording on the Weekly Presenter page. The weekly
-- dashboard's Q&A tab reads them; nobody edits them from there.
--
-- This is deliberately NOT dbo.PresentationComments. That table threads a
-- note from the owner to the presenter and tracks whether it was
-- delivered and answered — a conversation between two people, whose API
-- only lets an author edit their own rows. Q&A here is one person writing
-- both halves at upload time, so threading, delivery status and
-- per-author permissions would all be machinery with nothing to do, and
-- the author check would stop a second person tidying up a colleague's
-- Q&A.
--
-- The API replaces the whole list for a recording in one call, which is
-- how a form-managed list behaves, so there is no natural key beyond the
-- recording and the order on screen.
--
-- Safe to re-run.
-- =====================================================================

SET NOCOUNT ON;
GO

-- ---------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------
IF OBJECT_ID('dbo.PresentationQa', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.[PresentationQa] (
        [Id] INT IDENTITY(1,1) NOT NULL,
        [PresentationId] INT NOT NULL,
        [Question] NVARCHAR(500) NOT NULL,
        -- A question filed without an answer yet is still worth showing:
        -- the dashboard renders it as open rather than hiding it.
        [Answer] NVARCHAR(MAX) NULL,
        -- Position in the list as the presenter arranged it; ties break
        -- on Id, the order they were added.
        [SortOrder] INT NOT NULL CONSTRAINT [DF_PresentationQa_Sort] DEFAULT ((0)),
        [CreatedAt] DATETIME2(3) NOT NULL CONSTRAINT [DF_PresentationQa_Created] DEFAULT (sysutcdatetime()),
        [UpdatedAt] DATETIME2(3) NULL,
        CONSTRAINT [PK_PresentationQa] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_PresentationQa_Presentation]
            FOREIGN KEY ([PresentationId]) REFERENCES dbo.[WeeklyPresentations]([Id]) ON DELETE CASCADE,
        -- A blank question is a row the form should never have sent.
        CONSTRAINT [CK_PresentationQa_Question]
            CHECK (LEN(LTRIM(RTRIM([Question]))) > 0)
    );
    PRINT '  created dbo.PresentationQa';
END
ELSE
    PRINT '  dbo.PresentationQa already exists — left alone';
GO

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
-- The only read: "the Q&A for this recording, in the presenter's order".
-- Both the dashboard tab and the edit form ask exactly this.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.PresentationQa')
                 AND name = 'IX_PresentationQa_Presentation')
    CREATE INDEX [IX_PresentationQa_Presentation]
        ON dbo.[PresentationQa] ([PresentationId], [SortOrder], [Id]);
GO

PRINT 'Migration 019 applied: dbo.PresentationQa (Q&A filed with a weekly recording).';
GO
