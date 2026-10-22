-- =====================================================================
-- SOPRA PM — Migration 010
-- Projects can carry a list of YouTube videos (demos, walkthroughs) that
-- management watches from the weekly dashboard.
--
--   Projects.Videos  NVARCHAR(MAX)  — JSON array, e.g.
--     [{"url":"https://www.youtube.com/watch?v=t7fqOoIsl4A","title":"Sprint demo"}]
--
-- A column rather than a ProjectVideos table, to hold the "no new tables"
-- line. The trade-off is deliberate and worth knowing: the list is written
-- whole on every change, so it is not safe for two people editing the same
-- project's videos at the same moment, and it cannot be queried per video.
-- For a handful of links per project that is the right trade; if videos ever
-- need their own metadata (views, presenter, per-video permissions) they
-- should graduate to a table.
-- Safe to re-run.
-- =====================================================================

SET NOCOUNT ON;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns
               WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'Videos')
    ALTER TABLE dbo.Projects ADD Videos NVARCHAR(MAX) NULL;
GO

PRINT 'Migration 010 applied: Projects.Videos (JSON array of YouTube links).';
GO
