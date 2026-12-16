using System.Globalization;
using Dapper;
using Microsoft.Data.SqlClient;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Endpoint QA & Bugs untuk user eksternal. Daftar temuan UAT dan Production terlihat
/// untuk semua proyek miliknya; detail dan lampiran hanya untuk temuan yang ia laporkan.
/// </summary>
public static class ExternalQaEndpoints
{
    public sealed class ExternalProjectDto
    {
        public int Id { get; init; }
        public string Name { get; init; } = "";
        public string? Code { get; init; }
        public string Color { get; init; } = "";
        public bool UatActive { get; init; }
    }

    // Sengaja tanpa deskripsi, catatan, dan nama orang.
    public sealed class ExternalFindingListDto
    {
        public int Id { get; init; }
        public string? BugRef { get; init; }
        public int ProjectId { get; init; }
        public string ProjectName { get; init; } = "";
        public string Environment { get; init; } = "";
        public string Title { get; init; } = "";
        public string? Kategori { get; init; }
        public string? Severity { get; init; }
        public string Status { get; init; } = "";
        public DateTime? FoundAt { get; init; }
        public bool IsMine { get; init; }
        // Jumlah pertanyaan tim di Finding log, hanya untuk temuan milik sendiri.
        public int QuestionCount { get; init; }
    }

    // Detail milik sendiri: tanpa nama dan catatan tim internal.
    public sealed class ExternalFindingDetailDto
    {
        public int Id { get; init; }
        public string? BugRef { get; init; }
        public int ProjectId { get; init; }
        public string? ProjectName { get; init; }
        public string? Environment { get; init; }
        public string? Title { get; init; }
        public string? Description { get; init; }
        public string? StepsToReproduce { get; init; }
        public string? ExpectedResult { get; init; }
        public string? ActualResult { get; init; }
        public string? Kategori { get; init; }
        public string? Severity { get; init; }
        public string? Status { get; init; }
        public string? FoundAt { get; init; }
    }

    public sealed class ExternalFindingCreate
    {
        public int ProjectId {get; set;}
        public string? Title {get; set;}
        public string? Description {get; set;}
        public string? StepsToReproduce {get; set;}
        public string? ExpectedResult {get; set;}
        public string? ActualResult {get; set;}
        public string? kategori {get; set;}
        public string? Environment {get; set;}
    }

    public sealed class ExternalNoteCreate
    {
        public string? Text { get; set; }
    }

    private const int MaxTextLength = 4000;
    private const int MaxNoteLength = 1000;
    private const int MaxDescriptionLength = 8000;
    private const int MaxAttachmentsPerFinding = 10;
    private const string VisibleEnvironments = "('Testing','Production')";

    // Sama dengan statusOf di frontend/src/lib/qaScore.js.
    internal const string StatusSql =
        """
        CASE
          WHEN f.RetestStatus IN ('OK','Diluar Lingkup') THEN 'Closed'
          WHEN f.RetestStatus='NOK' AND ISNULL(f.CheckStatus,'')<>'' AND f.RetestAt IS NOT NULL
               AND (f.CheckAt IS NULL OR f.RetestAt>=f.CheckAt) THEN 'Reopened'
          WHEN f.CheckStatus='Done' THEN 'Ready to retest'
          WHEN f.CheckStatus IN ('In progress','Confirm') THEN 'In fix'
          ELSE 'Open'
        END
        """;

    private sealed class FileRow
    {
        public string? Name { get; init; }
        public string? ContentType { get; init; }
        public byte[]? Data { get; init; }
    }

    public static void MapExternalQaEndpoints(this WebApplication app)
    {
        var ext = app.MapGroup("/api/external");
        ext.RequireExternalBearer();

        ext.MapGet("/projects", async (HttpContext http, Db db) =>
            await db.FetchAllAsync<ExternalProjectDto>(
                """
                SELECT p.Id, p.Name, p.Code, p.Color,
                       CAST(CASE WHEN EXISTS (
                           SELECT 1 FROM dbo.QaProjectPeriods q
                            WHERE q.ProjectId = p.Id AND q.[Environment]='Testing' AND q.[Status]='Active'
                       ) THEN 1 ELSE 0 END AS BIT) AS UatActive
                  FROM dbo.ProjectMembers pm
                  JOIN dbo.Projects p ON p.Id = pm.ProjectId
                 WHERE pm.ExternalUserId=@p0
                 ORDER BY p.Name
                """,
                SqlParams.Positional(http.CurrentExternalUser().Id)));

        ext.MapGet("/qa-periods", async (int? project_id, HttpContext http, Db db) =>
        {
            var ids = await ProjectIdsAsync(db, http.CurrentExternalUser());
            var filters = new List<string>
            {
                ProjectAccess.InClause("qp.ProjectId", ids),
                $"qp.[Environment] IN {VisibleEnvironments}",
            };
            if (project_id.HasValue) filters.Add($"qp.ProjectId={project_id.Value}");
            var rows = await db.FetchAllAsync<QaPeriodRow>(
                $"SELECT {QaPeriodEndpoints.Columns} WHERE {string.Join(" AND ", filters)} " +
                "ORDER BY p.Name, qp.[Environment], qp.StartDate DESC");
            return rows.Select(r => r.ToDto()).ToList();
        });

        ext.MapGet("/qa-findings", async (
            int? project_id, string? status, string? environment, HttpContext http, Db db) =>
        {
            var me = http.CurrentExternalUser();
            var ids = await ProjectIdsAsync(db, me);
            var filters = new List<string>
            {
                ProjectAccess.InClause("f.ProjectId", ids),
                $"f.[Environment] IN {VisibleEnvironments}",
            };
            var values = new List<object?> { me.Id };
            if (project_id.HasValue) filters.Add($"f.ProjectId={project_id.Value}");
            if (!string.IsNullOrWhiteSpace(status))
            {
                filters.Add($"{StatusSql}={SqlParams.Name(values.Count)}");
                values.Add(status);
            }
            if (!string.IsNullOrWhiteSpace(environment))
            {
                filters.Add($"f.[Environment]={SqlParams.Name(values.Count)}");
                values.Add(environment);
            }
            return await db.FetchAllAsync<ExternalFindingListDto>(
                $"""
                SELECT f.Id, f.BugRef, f.ProjectId, p.Name AS ProjectName, f.[Environment],
                       f.Title, f.Kategori, f.Severity, {StatusSql} AS [Status], f.FoundAt,
                       CASE WHEN f.ReportedByExternalId=@p0 THEN 1 ELSE 0 END AS IsMine,
                       CASE WHEN f.ReportedByExternalId=@p0 THEN
                           (DATALENGTH(ISNULL(f.[Description], N''))
                             - DATALENGTH(REPLACE(ISNULL(f.[Description], N''), N'[Question from team - ', N'')))
                           / DATALENGTH(N'[Question from team - ')
                       ELSE 0 END AS QuestionCount
                  FROM dbo.QaFindings f
                  JOIN dbo.Projects p ON p.Id = f.ProjectId
                 WHERE {string.Join(" AND ", filters)}
                 ORDER BY f.FoundAt DESC, f.Id DESC
                """,
                SqlParams.Positional(values));
        });

        ext.MapGet("/qa-findings/{findingId:int}", async (int findingId, HttpContext http, Db db) =>
        {
            await RequireOwnFindingAsync(db, http.CurrentExternalUser(), findingId);
            return await DetailAsync(db, findingId);
        });

        ext.MapGet("/qa-findings/{findingId:int}/attachments", async (
            int findingId, HttpContext http, Db db) =>
        {
            await RequireOwnFindingAsync(db, http.CurrentExternalUser(), findingId);
            var rows = await db.FetchAllAsync<AttachmentMetaRow>(
                """
                SELECT Id, FindingId AS ItemId, [Name], ContentType, [Size], CreatedBy, CreatedAt
                  FROM dbo.QaFindingAttachments
                 WHERE FindingId=@p0
                 ORDER BY CreatedAt, Id
                """,
                SqlParams.Positional(findingId));
            return rows.Select(r => r.ToDto()).ToList();
        });

        ext.MapGet("/qa-attachments/{attachmentId:int}", async (
            int attachmentId, HttpContext http, Db db) =>
        {
            // Syarat akses sama dengan RequireOwnFindingAsync, digabung supaya satu query.
            await using var conn = new SqlConnection(db.ConnectionString);
            var row = await conn.QueryFirstOrDefaultAsync<FileRow>(
                """
                SELECT a.[Name], a.ContentType, a.[Data]
                  FROM dbo.QaFindingAttachments a
                  JOIN dbo.QaFindings f ON f.Id = a.FindingId AND f.ReportedByExternalId=@p0
                 WHERE a.Id=@p1
                   AND EXISTS (SELECT 1 FROM dbo.ProjectMembers pm
                                WHERE pm.ProjectId = f.ProjectId AND pm.ExternalUserId=@p0)
                """,
                SqlParams.Positional(http.CurrentExternalUser().Id, attachmentId));
            if (row?.Data is null) throw ApiException.NotFound("Attachment not found");
            return Results.File(row.Data, row.ContentType ?? "application/octet-stream");
        });

                // Lampiran untuk temuan milik sendiri (gambar atau PDF).
        ext.MapPost("/qa-findings/{findingId:int}/attachments", async (
            int findingId, HttpRequest request, HttpContext http, Db db) =>
        {
            await AttachmentEndpoints.RequireAttachmentSchemaAsync(db);
            await RequireOwnFindingAsync(db, http.CurrentExternalUser(), findingId);
            await RequireNotClosedAsync(db, findingId);

            if (!request.HasFormContentType)
                throw ApiException.BadRequest("Expected a multipart/form-data upload");
            var form = await request.ReadFormAsync();
            if (form.Files.Count == 0) throw ApiException.BadRequest("No file uploaded");

            // Batas jumlah, karena belum ada rate limit.
            var existing = await db.FetchOneAsync<int>(
                "SELECT COUNT(*) FROM dbo.QaFindingAttachments WHERE FindingId=@p0",
                SqlParams.Positional(findingId));
            if (existing + form.Files.Count > MaxAttachmentsPerFinding)
                throw ApiException.BadRequest(
                    $"Maksimal {MaxAttachmentsPerFinding} lampiran per temuan.");

            var saved = new List<AttachmentDto>();
            foreach (var file in form.Files)
            {
                if (file.Length == 0) continue;
                if (file.Length > AttachmentEndpoints.MaxBytes)
                    throw ApiException.BadRequest(
                        $"{file.FileName} is larger than the {AttachmentEndpoints.MaxBytes / (1024 * 1024)} MB limit");

                await using var stream = file.OpenReadStream();
                using var buffer = new MemoryStream();
                await stream.CopyToAsync(buffer);
                var bytes = buffer.ToArray();

                var contentType = AttachmentEndpoints.ResolveContentType(file, bytes);
                var name = AttachmentEndpoints.BuildName(file, contentType);

                // CreatedBy kosong: kolom itu merujuk ke TeamMembers, bukan akun eksternal.
                var newId = await db.InsertReturningIdAsync(
                    """
                    INSERT INTO dbo.QaFindingAttachments (FindingId, [Name], ContentType, [Size], [Data], CreatedBy)
                    VALUES (@p0, @p1, @p2, @p3, @p4, NULL)
                    """,
                    SqlParams.Positional(findingId, name, contentType, bytes.Length, bytes));

                saved.Add(new AttachmentDto
                {
                    Id = newId,
                    ItemId = findingId,
                    Name = name,
                    ContentType = contentType,
                    Size = bytes.Length,
                });
            }

            if (saved.Count == 0) throw ApiException.BadRequest("No file uploaded");
            return saved;
        });

        // Info tambahan dari pelapor ditaruh di akhir Finding log, supaya developer
        // melihatnya di temuan yang sama. Status temuan tidak berubah.
        ext.MapPost("/qa-findings/{findingId:int}/notes", async (
            int findingId, ExternalNoteCreate data, HttpContext http, Db db) =>
        {
            await RequireOwnFindingAsync(db, http.CurrentExternalUser(), findingId);
            await AppendToLogAsync(db, findingId, data.Text, "Info tambahan", "Additional info");
            return await DetailAsync(db, findingId);
        });

       // Laporan dari eksternal selalu Production. Kategori boleh diisi AI
        // (Fatal/Mayor/Minor); selain itu otomatis Minor.
        ext.MapPost("/qa-findings", async (ExternalFindingCreate data, HttpContext http, Db db) =>
        {
            var me = http.CurrentExternalUser();
            var ids = await ProjectIdsAsync(db, me);
            if (!ids.Contains(data.ProjectId))
                throw ApiException.NotFound("Project not found");

            var title = (data.Title ?? "").Trim();
            if (title.Length == 0 || title.Length > 240)
                throw ApiException.BadRequest("Judul wajib diisi, maksimal 240 karakter.");
            var description = LimitText(data.Description, "Deskripsi");
            var steps = LimitText(data.StepsToReproduce, "Langkah");
            var expected = LimitText(data.ExpectedResult, "Hasil yang diharapkan");
            var actual = LimitText(data.ActualResult, "Hasil aktual");
            var kategori = (data.kategori ?? "").Trim().ToLowerInvariant() switch
            {
                "fatal" => "Fatal",
                "mayor" => "Mayor",
                _ => "Minor"
            };
            var pengali = QaFindingEndpoints.KategoriPengali[kategori];
            var severity = QaFindingEndpoints.KategoriSeverity[kategori];

            // Kolom QaControllerId wajib; dipilih QA pertama di proyek itu.
            var controllerId = await db.FetchOneAsync<int?>(
                """
                SELECT TOP 1 pqc.MemberId
                  FROM dbo.ProjectQaControllers pqc
                  JOIN dbo.TeamMembers m ON m.Id = pqc.MemberId
                 WHERE pqc.ProjectId=@p0 AND LOWER(m.Role)='qa'
                 ORDER BY pqc.MemberId
                """,
                SqlParams.Positional(data.ProjectId))
                ?? throw ApiException.BadRequest("Proyek ini belum punya QA controller.");

            var environment = (data.Environment ?? "").Trim().ToLowerInvariant() switch
            {
                "" or "production" => "Production",
                "uat" or "testing" => "Testing",
                _ => throw ApiException.BadRequest("Environment harus UAT atau Production.")
            };

            var periodId = await db.FetchOneAsync<int?>(
                """
                SELECT TOP 1 Id
                  FROM dbo.QaProjectPeriods
                 WHERE ProjectId=@p0 AND [Environment]=@p1 AND [Status]='Active'
                 ORDER BY Id
                """,
                SqlParams.Positional(data.ProjectId, environment))
                ?? throw ApiException.BadRequest(environment == "Testing"
                    ? "UAT proyek ini sedang tidak aktif."
                    : "Proyek ini belum punya periode Production.");

            var findingId = await db.TransactionAsync(async (conn, transaction) =>
            {
                var newId = await conn.ExecuteScalarAsync<int?>(
                    """
                    INSERT INTO dbo.QaFindings (
                        BugRef, ProjectId, QaPeriodId, [Environment], Title, [Description],
                        StepsToReproduce, ExpectedResult, ActualResult,
                        Kategori, Pengali, Severity, Priority, [Status],
                        QaControllerId, ReportedByExternalId
                    )
                    VALUES (
                        @p0, @p1, @p2, @p13, @p3, @p4,
                        @p5, @p6, @p7,
                        @p10, @p11, @p12, 'P3', 'Open',
                        @p8, @p9
                    );
                    SELECT CAST(SCOPE_IDENTITY() AS INT);
                    """,
                    SqlParams.Positional(
                        $"TMP-{Guid.NewGuid():N}"[..20], data.ProjectId, periodId, title,
                        description, steps, expected, actual, controllerId, me.Id, kategori, pengali, severity, environment),
                    transaction);
                if (newId is null)
                    throw new InvalidOperationException("QA finding insert did not return an id");

                await conn.ExecuteAsync(
                    "UPDATE dbo.QaFindings SET BugRef=@p0 WHERE Id=@p1",
                    SqlParams.Positional($"BUG-{newId.Value:D4}", newId.Value),
                    transaction);
                return newId.Value;
            });
            return await DetailAsync(db, findingId);
        });
    }

    private static async Task<List<int>> ProjectIdsAsync(Db db, ExternalUserRow me) =>
        (await db.FetchAllAsync<int>(
            "SELECT ProjectId FROM dbo.ProjectMembers WHERE ExternalUserId=@p0",
            SqlParams.Positional(me.Id))).ToList();

    // 404, bukan 403, supaya keberadaan temuan orang lain tidak bocor.
    private static async Task RequireOwnFindingAsync(Db db, ExternalUserRow me, int findingId)
    {
        var own = await db.FetchOneAsync<int>(
            """
            SELECT COUNT(*)
              FROM dbo.QaFindings f
              JOIN dbo.ProjectMembers pm ON pm.ProjectId = f.ProjectId AND pm.ExternalUserId=@p0
             WHERE f.Id=@p1 AND f.ReportedByExternalId=@p0
            """,
            SqlParams.Positional(me.Id, findingId));
        if (own == 0) throw ApiException.NotFound("QA finding not found");
    }

    private static async Task RequireNotClosedAsync(Db db, int findingId)
    {
        var status = await db.FetchOneAsync<string>(
            $"SELECT {StatusSql} FROM dbo.QaFindings f WHERE f.Id=@p0",
            SqlParams.Positional(findingId));
        if (status == "Closed") throw ApiException.BadRequest("Laporan ini sudah ditutup.");
    }
   
    // Menambah teks di akhir Finding log. Dipakai pelapor (notes) dan tim (ask-reporter).
    internal static async Task<string> AppendToLogAsync(
        Db db, int findingId, string? input, string label, string heading)
    {
        await RequireNotClosedAsync(db, findingId);

        var text = LimitText(input, label, MaxNoteLength)
            ?? throw ApiException.BadRequest($"{label} tidak boleh kosong.");
        var sentAt = DateTime.UtcNow.AddHours(7)
            .ToString("dd MMM yyyy HH:mm", CultureInfo.InvariantCulture);
        var note = $"\n\n[{heading} - {sentAt} WIB]\n{text}";

        // Satu UPDATE, supaya dua kiriman bersamaan tidak saling menimpa.
        var affected = await db.ExecuteAsync(
            """
            UPDATE dbo.QaFindings
               SET [Description] = ISNULL([Description], N'') + @p1
             WHERE Id=@p0
               AND DATALENGTH(ISNULL([Description], N'')) / 2 + @p2 <= @p3
            """,
            SqlParams.Positional(findingId, note, note.Length, MaxDescriptionLength));
        if (affected == 0)
            throw ApiException.BadRequest(
                $"Finding log sudah mencapai batas {MaxDescriptionLength} karakter.");
        return text;
    }

    private static async Task<ExternalFindingDetailDto> DetailAsync(Db db, int findingId)
    {
        // Tiap query memakai koneksi sendiri, jadi aman dijalankan bersamaan.
        var findingTask = QaFindingEndpoints.FetchFindingAsync(db, findingId);
        var statusTask = db.FetchOneAsync<string>(
            $"SELECT {StatusSql} FROM dbo.QaFindings f WHERE f.Id=@p0",
            SqlParams.Positional(findingId));
        await Task.WhenAll(findingTask, statusTask);
        var f = (await findingTask).ToDto();
        var status = await statusTask;
        return new ExternalFindingDetailDto
        {
            Id = f.Id,
            BugRef = f.BugRef,
            ProjectId = f.ProjectId,
            ProjectName = f.ProjectName,
            Environment = f.Environment,
            Title = f.Title,
            Description = f.Description,
            StepsToReproduce = f.StepsToReproduce,
            ExpectedResult = f.ExpectedResult,
            ActualResult = f.ActualResult,
            Kategori = f.Kategori,
            Severity = f.Severity,
            Status = status ?? "Open",
            FoundAt = f.FoundAt,
        };
    }

    private static string? LimitText(string? value, string label, int max = MaxTextLength)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text)) return null;
        if (text.Length > max)
            throw ApiException.BadRequest($"{label} maksimal {max} karakter.");
        return text;
    }
}