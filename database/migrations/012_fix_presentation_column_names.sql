-- =====================================================================
-- SOPRA PM — Migration 012
-- Repairs dbo.WeeklyPresentations column names.
--
-- The first version of migration 011 wrote padded identifiers:
--
--     [Id          ] INT IDENTITY(1,1) NOT NULL,
--
-- The padding was meant to line the types up, the way schema_current.sql
-- prints them — but inside the brackets it is part of the name, so the
-- column was created as "Id          ", twelve characters, trailing
-- spaces and all. Every column in the table came out that way.
--
-- It is easy to miss, because SQL Server ignores trailing spaces when it
-- compares strings: SELECT Id FROM ... still resolves, and
-- name = 'Id' is true. What breaks is anything that reads the name as
-- data — Dapper mapping a result set onto a C# property, a client reading
-- column metadata, or a later ALTER that quotes the name as written.
--
-- This renames each affected column to its trimmed name. Constraints,
-- indexes and the identity property all follow the rename; no data moves.
--
-- Run this only if you already ran the first version of 011. It is safe
-- to run either way: on a correctly-created table it finds nothing to do.
-- Safe to re-run.
-- =====================================================================

SET NOCOUNT ON;
GO

IF OBJECT_ID('dbo.WeeklyPresentations', 'U') IS NULL
BEGIN
    PRINT 'dbo.WeeklyPresentations does not exist — run 011 first. Nothing to do.';
END
ELSE
BEGIN
    DECLARE @name SYSNAME, @trimmed SYSNAME, @old NVARCHAR(400), @fixed INT = 0;

    -- sp_rename refuses to touch a column that a filtered index keys on or
    -- mentions in its WHERE clause ("Object is a filtered index key
    -- column"), so the unique index over VideoId comes off first and is
    -- rebuilt afterwards against the clean name.
    IF EXISTS (SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID('dbo.WeeklyPresentations')
                  AND name = 'UQ_WeeklyPresentations_Video')
    BEGIN
        DROP INDEX [UQ_WeeklyPresentations_Video] ON dbo.[WeeklyPresentations];
        PRINT '  dropped UQ_WeeklyPresentations_Video (rebuilt below)';
    END


    -- DATALENGTH, not LEN or <>: LEN() strips trailing spaces and string
    -- comparison ignores them, so 'Id   ' = 'Id' is true and both would
    -- report nothing wrong. DATALENGTH counts the bytes actually stored.
    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
        SELECT c.name
          FROM sys.columns c
         WHERE c.object_id = OBJECT_ID('dbo.WeeklyPresentations')
           AND DATALENGTH(c.name) <> DATALENGTH(RTRIM(c.name));

    OPEN cur;
    FETCH NEXT FROM cur INTO @name;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @trimmed = RTRIM(@name);
        SET @old = 'dbo.WeeklyPresentations.[' + @name + ']';
        EXEC sp_rename @objname = @old, @newname = @trimmed, @objtype = 'COLUMN';
        SET @fixed = @fixed + 1;
        PRINT '  renamed [' + @name + '] -> [' + @trimmed + ']';
        FETCH NEXT FROM cur INTO @name;
    END
    CLOSE cur;
    DEALLOCATE cur;

    PRINT '  columns repaired: ' + CAST(@fixed AS VARCHAR(10));
END
GO

-- Rebuild the unique index the rename required us to drop.
IF OBJECT_ID('dbo.WeeklyPresentations', 'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes
                    WHERE object_id = OBJECT_ID('dbo.WeeklyPresentations')
                      AND name = 'UQ_WeeklyPresentations_Video')
    CREATE UNIQUE INDEX [UQ_WeeklyPresentations_Video]
        ON dbo.[WeeklyPresentations] ([ProjectId], [WeekStart], [VideoId])
        WHERE [VideoId] IS NOT NULL;
GO

-- ---------------------------------------------------------------------
-- Verify
-- ---------------------------------------------------------------------
-- Should list eleven clean names and report 0 padded.
SELECT  c.column_id,
        '[' + c.name + ']'                AS quoted_name,
        DATALENGTH(c.name) / 2            AS name_length
  FROM  sys.columns c
 WHERE  c.object_id = OBJECT_ID('dbo.WeeklyPresentations')
 ORDER BY c.column_id;
GO

SELECT COUNT(*) AS still_padded
  FROM sys.columns
 WHERE object_id = OBJECT_ID('dbo.WeeklyPresentations')
   AND DATALENGTH(name) <> DATALENGTH(RTRIM(name));
GO

PRINT 'Migration 012 applied: WeeklyPresentations column names trimmed.';
GO
