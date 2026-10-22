-- =====================================================================
-- SOPRA PM — Migration 011
-- Weekly Presenter module.
--
-- One row = one person presenting one project in one week, with the
-- YouTube recording of that presentation. This is also the source of the
-- videos shown on the weekly dashboard, so the two features share a store
-- rather than drifting apart:
--
--   Weekly Presenter page   →  writes rows here
--   Weekly Summary (Videos) →  reads rows here, grouped by ProjectId
--
-- This supersedes Projects.Videos (migration 010), whose JSON array could
-- not record who presented or in which week, could not be queried per
-- video, and was rewritten whole on every save. Existing rows in that
-- column are migrated below; the column itself is left in place so you can
-- roll back, and there is a commented-out DROP at the end for later.
--
-- Safe to re-run.
-- =====================================================================

SET NOCOUNT ON;
GO

-- ---------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------
IF OBJECT_ID('dbo.WeeklyPresentations', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.[WeeklyPresentations] (
        [Id] INT              IDENTITY(1,1) NOT NULL,
        [ProjectId] INT              NOT NULL,
        -- NULL when the presenter has since left the team: the recording
        -- stays, the name simply stops resolving.
        [PresenterId] INT              NULL,
        -- Monday of the week being presented. Always a Monday; the API
        -- snaps whatever date it is given.
        [WeekStart] DATE             NOT NULL,
        [Title] NVARCHAR(200)    NULL,
        [Description] NVARCHAR(MAX)    NULL,
        [VideoUrl] NVARCHAR(500)    NOT NULL,
        -- The 11-character YouTube id, extracted once on write so the
        -- dashboard never has to parse URLs to build an embed.
        [VideoId] NVARCHAR(20)     NULL,
        -- Presentation order within a week; ties break on Id.
        [SortOrder] INT              NOT NULL DEFAULT ((0)),
        [CreatedAt] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
        [UpdatedAt] DATETIME2(3)     NULL,
        CONSTRAINT [PK_WeeklyPresentations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_WeeklyPresentations_Project]
            FOREIGN KEY ([ProjectId])   REFERENCES dbo.[Projects]([Id])    ON DELETE CASCADE,
        CONSTRAINT [FK_WeeklyPresentations_Presenter]
            FOREIGN KEY ([PresenterId]) REFERENCES dbo.[TeamMembers]([Id]) ON DELETE SET NULL
    );
    PRINT '  created dbo.WeeklyPresentations';
END
ELSE
    PRINT '  dbo.WeeklyPresentations already exists — left alone';
GO

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
-- The dashboard asks "everything for this week", the project drill-down
-- asks "everything for this project".
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.WeeklyPresentations')
                 AND name = 'IX_WeeklyPresentations_Week')
    CREATE INDEX [IX_WeeklyPresentations_Week]
        ON dbo.[WeeklyPresentations] ([WeekStart], [ProjectId]);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.WeeklyPresentations')
                 AND name = 'IX_WeeklyPresentations_Project')
    CREATE INDEX [IX_WeeklyPresentations_Project]
        ON dbo.[WeeklyPresentations] ([ProjectId], [WeekStart]);
GO

-- "What has this person presented" — the member view of the module.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.WeeklyPresentations')
                 AND name = 'IX_WeeklyPresentations_Presenter')
    CREATE INDEX [IX_WeeklyPresentations_Presenter]
        ON dbo.[WeeklyPresentations] ([PresenterId], [WeekStart]);
GO

-- The same recording cannot be filed twice against one project in one
-- week. Filtered, because a row whose URL was not a YouTube link has a
-- NULL VideoId and several of those are allowed.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE object_id = OBJECT_ID('dbo.WeeklyPresentations')
                 AND name = 'UQ_WeeklyPresentations_Video')
    CREATE UNIQUE INDEX [UQ_WeeklyPresentations_Video]
        ON dbo.[WeeklyPresentations] ([ProjectId], [WeekStart], [VideoId])
        WHERE [VideoId] IS NOT NULL;
GO

-- ---------------------------------------------------------------------
-- Migrate whatever is already in Projects.Videos
-- ---------------------------------------------------------------------
-- Those entries have no presenter and no week — all we know is that the
-- video belongs to the project — so they are filed against the Monday of
-- the current week with PresenterId left NULL, and can be corrected from
-- the Weekly Presenter page afterwards.
IF COL_LENGTH('dbo.Projects', 'Videos') IS NOT NULL
   AND (SELECT compatibility_level FROM sys.databases WHERE name = DB_NAME()) >= 130
BEGIN
    DECLARE @monday DATE = CAST(DATEADD(DAY,
        -((DATEPART(WEEKDAY, SYSUTCDATETIME()) + @@DATEFIRST - 2) % 7),
        SYSUTCDATETIME()) AS DATE);

    DECLARE @sql NVARCHAR(MAX) = N'
    INSERT INTO dbo.WeeklyPresentations (ProjectId, PresenterId, WeekStart, Title, VideoUrl, VideoId)
    SELECT p.Id, NULL, @monday, j.title, j.url,
           -- the id sits between "v=" / "youtu.be/" / "/embed/" and the
           -- next delimiter; 11 characters, always
           CASE WHEN CHARINDEX(''v='', j.url) > 0
                THEN SUBSTRING(j.url, CHARINDEX(''v='', j.url) + 2, 11)
                WHEN CHARINDEX(''youtu.be/'', j.url) > 0
                THEN SUBSTRING(j.url, CHARINDEX(''youtu.be/'', j.url) + 9, 11)
                WHEN CHARINDEX(''/embed/'', j.url) > 0
                THEN SUBSTRING(j.url, CHARINDEX(''/embed/'', j.url) + 7, 11)
                ELSE NULL END
      FROM dbo.Projects p
     CROSS APPLY OPENJSON(p.Videos)
          WITH (url NVARCHAR(500) ''$.url'', title NVARCHAR(200) ''$.title'') j
     WHERE ISJSON(p.Videos) = 1
       AND j.url IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM dbo.WeeklyPresentations w
                        WHERE w.ProjectId = p.Id AND w.VideoUrl = j.url);';

    EXEC sp_executesql @sql, N'@monday DATE', @monday = @monday;
    PRINT '  migrated ' + CAST(@@ROWCOUNT AS VARCHAR(10)) + ' row(s) from Projects.Videos';
END
ELSE
    PRINT '  Projects.Videos not present (or SQL Server < 2016) — nothing to migrate';
GO

-- ---------------------------------------------------------------------
-- Afterwards
-- ---------------------------------------------------------------------
-- Once the new API is deployed and the dashboard reads from this table,
-- the old column is dead weight. Run this by hand when you are satisfied
-- nothing needs rolling back:
--
--   ALTER TABLE dbo.Projects DROP COLUMN Videos;
--
-- Projects.PresenterIds is a separate, older column and is NOT touched by
-- this migration.

PRINT 'Migration 011 applied: dbo.WeeklyPresentations (weekly presenter + project videos).';
GO
