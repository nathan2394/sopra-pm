-- =====================================================================
-- SOPRA PM — Migration 018
-- Owner comments on a weekly recording.
--
-- One row = one note left against one presentation, optionally pinned to a
-- moment in the video ("02:15") and optionally answered by the presenter.
-- This is what the Owner comments panel on the weekly dashboard reads and
-- writes.
--
-- Two things make this more than a comments table:
--
--   Source          a note written in the app is 'App'; the presenter's
--                   answer arriving back from Telegram is 'Telegram'. The
--                   dashboard labels a reply "via Telegram" from this, so
--                   it has to be stored, not inferred from who wrote it.
--
--   DeliveryStatus  a note for the presenter is handed to Telegram, which
--                   can take a moment and can fail. The panel shows Sent /
--                   Replied chips straight off this column rather than
--                   guessing from whether a reply row exists yet — a note
--                   can be delivered and simply not answered.
--
-- Replies are one level deep: a reply carries ParentId, and nothing
-- carries a ParentId pointing at a reply. The API enforces that; the
-- schema only has to allow it.
--
-- Safe to re-run.
-- =====================================================================

SET NOCOUNT ON;
GO

-- ---------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------
IF OBJECT_ID('dbo.PresentationComments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.[PresentationComments] (
        [Id] INT IDENTITY(1,1) NOT NULL,
        [PresentationId] INT NOT NULL,
        -- NULL for a top-level note; set on the presenter's answer.
        -- NO ACTION rather than CASCADE: SQL Server refuses a cascading
        -- self-reference, and the cascade from WeeklyPresentations below
        -- already removes parents and replies together.
        [ParentId] INT NULL,
        -- NULL when the author has since left the team: the note stays,
        -- the name simply stops resolving — same rule as PresenterId on
        -- dbo.WeeklyPresentations.
        [AuthorId] INT NULL,
        [Body] NVARCHAR(MAX) NOT NULL,
        -- Where in the recording the note points, in whole seconds from
        -- the start. NULL means the note is about the recording as a
        -- whole and renders without a timestamp chip.
        [AtSeconds] INT NULL,
        -- 'App' | 'Telegram' — where the text came from.
        [Source] NVARCHAR(20) NOT NULL CONSTRAINT [DF_PresentationComments_Source] DEFAULT ('App'),
        -- 'Pending' | 'Sent' | 'Replied' | 'Failed'
        [DeliveryStatus] NVARCHAR(20) NOT NULL CONSTRAINT [DF_PresentationComments_Delivery] DEFAULT ('Pending'),
        [SentAt] DATETIME2(3) NULL,
        [CreatedAt] DATETIME2(3) NOT NULL CONSTRAINT [DF_PresentationComments_Created] DEFAULT (sysutcdatetime()),
        [UpdatedAt] DATETIME2(3) NULL,
        CONSTRAINT [PK_PresentationComments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_PresentationComments_Presentation]
            FOREIGN KEY ([PresentationId]) REFERENCES dbo.[WeeklyPresentations]([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_PresentationComments_Parent]
            FOREIGN KEY ([ParentId]) REFERENCES dbo.[PresentationComments]([Id]),
        CONSTRAINT [FK_PresentationComments_Author]
            FOREIGN KEY ([AuthorId]) REFERENCES dbo.[TeamMembers]([Id]) ON DELETE SET NULL,
        CONSTRAINT [CK_PresentationComments_Source]
            CHECK ([Source] IN ('App', 'Telegram')),
        CONSTRAINT [CK_PresentationComments_Delivery]
            CHECK ([DeliveryStatus] IN ('Pending', 'Sent', 'Replied', 'Failed')),
        -- A negative offset would be a bug upstream, not a real moment.
        CONSTRAINT [CK_PresentationComments_AtSeconds]
            CHECK ([AtSeconds] IS NULL OR [AtSeconds] >= 0)
    );
    PRINT '  created dbo.PresentationComments';
END
ELSE
    PRINT '  dbo.PresentationComments already exists — left alone';
GO

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
-- The panel asks "every note on this recording, oldest first" on every
-- open, which is the only read that matters for its size.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.PresentationComments')
                 AND name = 'IX_PresentationComments_Presentation')
    CREATE INDEX [IX_PresentationComments_Presentation]
        ON dbo.[PresentationComments] ([PresentationId], [CreatedAt], [Id]);
GO

-- Threading a reply onto its parent, and the "has this been answered"
-- check the delivery status leans on.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.PresentationComments')
                 AND name = 'IX_PresentationComments_Parent')
    CREATE INDEX [IX_PresentationComments_Parent]
        ON dbo.[PresentationComments] ([ParentId])
        WHERE [ParentId] IS NOT NULL;
GO

-- "What is still waiting to go out" — the Telegram hand-off reads this
-- when it retries, and it is a small slice of a growing table.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.PresentationComments')
                 AND name = 'IX_PresentationComments_Pending')
    CREATE INDEX [IX_PresentationComments_Pending]
        ON dbo.[PresentationComments] ([DeliveryStatus], [CreatedAt])
        WHERE [DeliveryStatus] IN ('Pending', 'Failed');
GO

PRINT 'Migration 018 applied: dbo.PresentationComments (owner comments on weekly recordings).';
GO
