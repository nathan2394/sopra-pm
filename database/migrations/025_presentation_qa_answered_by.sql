-- Migration 025: nama penjawab Q&A Weekly. Aman dijalankan ulang.
SET NOCOUNT ON;
GO

IF COL_LENGTH('dbo.PresentationQa', 'AnsweredBy') IS NULL
    ALTER TABLE dbo.PresentationQa ADD AnsweredBy NVARCHAR(120) NULL;
GO
