-- Mengisi periode "Production lifetime" untuk proyek yang belum punya.
-- Hanya menambah data, tidak mengubah struktur tabel. Aman dijalankan berulang.

INSERT INTO dbo.QaProjectPeriods (ProjectId, [Environment], Name, StartDate, [Status])
SELECT p.Id, 'Production', 'Production lifetime', CONVERT(date, SYSUTCDATETIME()), 'Active'
  FROM dbo.Projects p
 WHERE NOT EXISTS (
           SELECT 1
             FROM dbo.QaProjectPeriods q
            WHERE q.ProjectId = p.Id
              AND q.[Environment] = 'Production'
       );
GO