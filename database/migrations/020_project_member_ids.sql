-- Migration 020: Tim internal per proyek
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF COL_LENGTH('dbo.Projects', 'MemberIds') IS NULL
BEGIN
    BEGIN TRANSACTION;

    ALTER TABLE dbo.Projects ADD MemberIds NVARCHAR(500) NULL;

    EXEC(N'
        UPDATE dbo.Projects
            SET MemberIds = StUFF((
            SELECT N'','' + CAST(m.Id AS NVARChAR(12))
                FROM dbo.TeamMembers m
                WHERE m.Role IN (N''Backend Dev'', N''AI Engineer'', N''UI/UX'')
                
                ORDER BY m.Id
                    FOR XML PATH('''')), 1, 1, N'''');
    ');

    COMMIT TRANSACTION;
    PRINT 'added dbo.Projects.MemberIds';
END
ELSE
    PRINT 'dbo.Projects.MemberIds already exist - left alone';
GO


-- SELECT COL_LENGTH('dbo.Projects', 'Videos') AS Videos;