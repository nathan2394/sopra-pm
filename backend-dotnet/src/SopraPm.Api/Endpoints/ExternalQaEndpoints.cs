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
        public bool ProductionActive { get; init; }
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
        // Finding log (berisi pesan) untuk chat portal; null untuk temuan orang lain.
        public string? Description { get; init; }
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

    public sealed class ExternalIdeaCreate
    {
        public int ProjectId { get; set; }
        public string? Idea { get; set; }
        public int? ImpactRating { get; set; }
    }

    public sealed class IdeaDto
    {
        public int Id { get; init; }
        public int ProjectId { get; init; }
        public string ProjectName { get; init; } = "";
        public string Idea { get; init; } = "";
        public int? ImpactRating { get; init; }   // null hanya untuk ide lama
        public string Period { get; init; } = "";
        public DateTime CreatedAt { get; init; }
    }

    public sealed class ExternalFindingUpdate
    {
        public string? Title { get; set; }
        public string? Description { get; set; }
        public string? kategori { get; set; }
        public string? Environment { get; set; }
    }

    public sealed class ExternalRetestRequest
    {
        public string? Result { get; set; }
        public string? Note { get; set; }
    }

    // Blok yang ditambahkan AppendToLogAsync; tidak boleh ikut terhapus saat diedit.
    private static readonly string[] LogMarkers =
        { "\n\n[Question from team - ", "\n\n[Additional info - ", "\n\n[Rejected - " };

    // Posisi pesan pertama di Finding log; tulisan asli ada sebelum posisi ini.
    internal static int LogStart(string text) => LogMarkers
        .Select(m => text.IndexOf(m, StringComparison.Ordinal))
        .Where(i => i >= 0)
        .DefaultIfEmpty(text.Length)
        .Min();

    private const int MaxTextLength = 4000;
    private const int MaxNoteLength = 1000;
    internal const int MaxDescriptionLength = 8000;
    private const int MaxAttachmentsPerFinding = 10;
    private const string VisibleEnvironments = "('Testing','Production')";
    private const int MaxIdeaLength = 2000;
    private const string DuplicateIdeaMessage =
        "Kamu sudah mengirim ide untuk proyek ini bulan ini.";
    private const string IdeaFrom =
        "dbo.IdeaSubmissions i JOIN dbo.Projects p ON p.Id = i.ProjectId";
    private const string IdeaColumns =
        "i.Id, i.ProjectId, p.Name AS ProjectName, i.IdeaText AS Idea, " +
        "CAST(i.ImpactRating AS INT) AS ImpactRating, i.Period, i.CreatedAt";

    // Bobot impact dari tombol bot, tertinggi dulu. Sama dengan CHECK di migrasi 024.
    // 10 Krusial, 8 Dongkrak Bisnis, 5 Percepat Kerja, 2 Nyaman Dipakai.
    internal static readonly int[] ImpactWeights = { 10, 8, 5, 2 };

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
                       ) THEN 1 ELSE 0 END AS BIT) AS UatActive,
                       CAST(CASE WHEN EXISTS (
                           SELECT 1 FROM dbo.QaProjectPeriods q
                            WHERE q.ProjectId = p.Id AND q.[Environment]='Production' AND q.[Status]='Active'
                       ) THEN 1 ELSE 0 END AS BIT) AS ProductionActive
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
                       ELSE 0 END AS QuestionCount,
                       CASE WHEN f.ReportedByExternalId=@p0 THEN f.[Description] END AS [Description]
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
            await AppendToLogAsync(db, findingId, data.Text, "Info tambahan", "Additional info", "Reporter");
            return await DetailAsync(db, findingId);
        });

        // Pelapor yang menentukan hasil perbaikan laporannya sendiri.
        ext.MapPost("/qa-findings/{findingId:int}/retest", async (
            int findingId, ExternalRetestRequest data, HttpContext http, Db db) =>
        {
            await RequireOwnFindingAsync(db, http.CurrentExternalUser(), findingId);
            var result = (data.Result ?? "").Trim().ToLowerInvariant();
            if (result is not ("accept" or "reject"))
                throw ApiException.BadRequest("result harus accept atau reject.");
            var accept = result == "accept";
            var note = accept ? "" : LogNote(data.Note, "Alasan", "Rejected", "Reporter");
            var now = DateTime.UtcNow;

            // Satu UPDATE bersyarat: hanya saat Ready to retest.
            // RetestById kosong berarti yang memutuskan adalah pelapor.
            var affected = await db.ExecuteAsync(
                $"""
                UPDATE f
                   SET RetestStatus=@p1, RetestAt=@p2, RetestById=NULL,
                       [Status]=@p3, ResolvedAt=@p4,
                       [Description]=CASE WHEN @p5=N'' THEN f.[Description]
                                          ELSE ISNULL(f.[Description], N'') + @p5 END
                  FROM dbo.QaFindings f
                 WHERE f.Id=@p0 AND ({StatusSql})='Ready to retest'
                   AND DATALENGTH(ISNULL(f.[Description], N'')) / 2 + @p6 <= @p7
                """,
                SqlParams.Positional(
                    findingId, accept ? "OK" : "NOK", now,
                    accept ? "Resolved" : "Reopened", accept ? now : (DateTime?)null,
                    note, note.Length, MaxDescriptionLength));
            if (affected == 0)
                throw ApiException.BadRequest(
                    "Laporan ini tidak sedang menunggu retest, atau Finding log sudah penuh.");
            return await DetailAsync(db, findingId);
        });

        // Pelapor boleh mengubah laporannya selama belum disentuh developer.
        ext.MapPatch("/qa-findings/{findingId:int}", async (
            int findingId, ExternalFindingUpdate data, HttpContext http, Db db) =>
        {
            await RequireOwnFindingAsync(db, http.CurrentExternalUser(), findingId);
            var current = (await QaFindingEndpoints.FetchFindingAsync(db, findingId)).ToDto();

            var title = data.Title?.Trim();
            if (title is not null && (title.Length == 0 || title.Length > 240))
                throw ApiException.BadRequest("Judul wajib diisi, maksimal 240 karakter.");

            var oldDescription = current.Description ?? "";
            var description = oldDescription;
            if (data.Description is not null)
            {
                var text = LimitText(data.Description, "Deskripsi")
                    ?? throw ApiException.BadRequest("Deskripsi tidak boleh kosong.");
                description = text + oldDescription[LogStart(oldDescription)..];
                if (description.Length > MaxDescriptionLength)
                    throw ApiException.BadRequest(
                        $"Finding log sudah mencapai batas {MaxDescriptionLength} karakter.");
            }

            var kategori = data.kategori is null ? null : NormalizeKategori(data.kategori);

            string? environment = null;
            int? periodId = null;
            if (data.Environment is not null)
            {
                var requested = NormalizeEnvironment(data.Environment);
                if (requested != current.Environment)
                {
                    environment = requested;
                    periodId = await ActivePeriodIdAsync(db, current.ProjectId, requested);
                }
            }

            // Syarat di WHERE: masih Open dan belum diubah orang lain sejak dibaca.
            var affected = await db.ExecuteAsync(
                $"""
                UPDATE f
                   SET Title = COALESCE(@p1, f.Title),
                       [Description] = @p2,
                       Kategori = COALESCE(@p3, f.Kategori),
                       Pengali = COALESCE(@p4, f.Pengali),
                       Severity = COALESCE(@p5, f.Severity),
                       [Environment] = COALESCE(@p6, f.[Environment]),
                       QaPeriodId = COALESCE(@p7, f.QaPeriodId)
                  FROM dbo.QaFindings f
                 WHERE f.Id=@p0
                   AND ISNULL(f.[Description], N'')=@p8
                   AND ({StatusSql})='Open'
                """,
                SqlParams.Positional(
                    findingId, title, description, kategori,
                    kategori is null ? null : QaFindingEndpoints.KategoriPengali[kategori],
                    kategori is null ? null : QaFindingEndpoints.KategoriSeverity[kategori],
                    environment, periodId, oldDescription));
            if (affected == 0)
                throw ApiException.BadRequest(
                    "Laporan sudah diproses atau baru saja berubah. Muat ulang halaman.");
            return await DetailAsync(db, findingId);
        });

       // Laporan dari eksternal selalu Production. Kategori boleh diisi AI
        // (Fatal/Mayor/Minor/Kosmetik/Usulan/Data); nilai tak dikenal otomatis Minor.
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
            var kategori = NormalizeKategori(data.kategori);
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

            // Pelapor wajib memilih bila UAT dan Production sama-sama aktif;
            // bila hanya satu yang aktif, itulah yang dipakai.
            string environment;
            if (!string.IsNullOrWhiteSpace(data.Environment))
                environment = NormalizeEnvironment(data.Environment);
            else
            {
                var active = (await db.FetchAllAsync<string>(
                    """
                    SELECT DISTINCT [Environment] FROM dbo.QaProjectPeriods
                     WHERE ProjectId=@p0 AND [Environment] IN ('Testing','Production') AND [Status]='Active'
                    """,
                    SqlParams.Positional(data.ProjectId))).ToList();
                if (active.Count > 1)
                    throw ApiException.BadRequest("Pilih UAT atau Production.");
                environment = active.FirstOrDefault() ?? "Production";
            }
            var periodId = await ActivePeriodIdAsync(db, data.ProjectId, environment);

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

        // Usulan ide bulanan dari bot. Satu ide per pelapor, per proyek, per bulan.
        ext.MapPost("/ideas", async (ExternalIdeaCreate data, HttpContext http, Db db) =>
        {
            await RequireIdeaSchemaAsync(db);
            var me = http.CurrentExternalUser();
            var ids = await ProjectIdsAsync(db, me);
            if (!ids.Contains(data.ProjectId))
                throw ApiException.NotFound("Project not found");

            var idea = LimitText(data.Idea, "Ide", MaxIdeaLength)
                ?? throw ApiException.BadRequest("Ide wajib diisi.");
            if (data.ImpactRating is not { } impact || !ImpactWeights.Contains(impact))
                throw ApiException.BadRequest("impact_rating harus 2, 5, 8, atau 10.");

            var period = CurrentPeriod();
            var already = await db.FetchOneAsync<int>(
                """
                SELECT COUNT(*) FROM dbo.IdeaSubmissions
                 WHERE ProjectId=@p0 AND ExternalUserId=@p1 AND Period=@p2
                """,
                SqlParams.Positional(data.ProjectId, me.Id, period));
            if (already > 0) throw ApiException.BadRequest(DuplicateIdeaMessage);

            int newId;
            try
            {
                newId = await db.InsertReturningIdAsync(
                    """
                    INSERT INTO dbo.IdeaSubmissions (ProjectId, ExternalUserId, IdeaText, ImpactRating, Period)
                    VALUES (@p0, @p1, @p2, @p3, @p4)
                    """,
                    SqlParams.Positional(data.ProjectId, me.Id, idea, impact, period));
            }
            catch (SqlException ex) when (ex.Number is 2601 or 2627)
            {
                // Dua permintaan bersamaan lolos pengecekan di atas; batas unik database yang menahan.
                throw ApiException.BadRequest(DuplicateIdeaMessage);
            }

            return await db.FetchOneAsync<IdeaDto>(
                $"SELECT {IdeaColumns} FROM {IdeaFrom} WHERE i.Id=@p0",
                SqlParams.Positional(newId))
                ?? throw new InvalidOperationException("Idea insert did not return a row");
        });

        // Usulan milik sendiri; period opsional (YYYY-MM).
        ext.MapGet("/ideas", async (string? period, HttpContext http, Db db) =>
        {
            await RequireIdeaSchemaAsync(db);
            var values = new List<object?> { http.CurrentExternalUser().Id };
            var where = "i.ExternalUserId=@p0";
            if (!string.IsNullOrWhiteSpace(period))
            {
                RequirePeriod(period);
                where += " AND i.Period=@p1";
                values.Add(period);
            }
            return await db.FetchAllAsync<IdeaDto>(
                $"SELECT {IdeaColumns} FROM {IdeaFrom} WHERE {where} ORDER BY i.CreatedAt DESC, i.Id DESC",
                SqlParams.Positional(values));
        });
    }

    internal static async Task RequireIdeaSchemaAsync(Db db)
    {
        var ready = await SchemaCache.CheckAsync(db,
            "SELECT CASE WHEN OBJECT_ID('dbo.CK_IdeaSubmissions_Impact', 'C') IS NULL " +
            "OR COL_LENGTH('dbo.IdeaSubmissions', 'IsShortlisted') IS NULL THEN 0 ELSE 1 END");
        if (!ready)
            throw ApiException.ServiceUnavailable("Fitur ide belum aktif. Jalankan (ulang) migrasi 024.");
    }

    // Bulan berjalan menurut WIB (UTC+7), bentuk 2026-12.
    internal static string CurrentPeriod() =>
        DateTime.UtcNow.AddHours(7).ToString("yyyy-MM", CultureInfo.InvariantCulture);

    internal static void RequirePeriod(string period)
    {
        if (period.Length != 7 || period[4] != '-' ||
            !DateTime.TryParseExact(period + "-01", "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            throw ApiException.BadRequest("period harus berformat YYYY-MM.");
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
        Db db, int findingId, string? input, string label, string heading, string sender)
    {
        await RequireNotClosedAsync(db, findingId);

        var note = LogNote(input, label, heading, sender);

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
        return input!.Trim();
    }

    // Satu blok di Finding log: judul, waktu WIB, jabatan pengirim, lalu isinya.
    internal static string LogNote(string? input, string label, string heading, string sender)
    {
        var text = LimitText(input, label, MaxNoteLength)
            ?? throw ApiException.BadRequest($"{label} tidak boleh kosong.");
        var sentAt = DateTime.UtcNow.AddHours(7)
            .ToString("dd MMM yyyy HH:mm", CultureInfo.InvariantCulture);
        return $"\n\n[{heading} - {sentAt} WIB · {sender}]\n{text}";
    }

    // Pelapor hanya diberi tahu jabatan, bukan nama.
    internal static string SenderLabel(string? role) => role switch
    {
        "QA" => "QA",
        "UI/UX" => "UI/UX",
        "Backend Dev" or "AI Engineer" => "Developer",
        "Product Manager" or "Super Admin" => "PM",
        _ => "Team"
    };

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

    private static string NormalizeKategori(string? value) =>
        (value ?? "").Trim().ToLowerInvariant() switch
        {
            "fatal" => "Fatal",
            "mayor" or "major" => "Mayor",
            "kosmetik" or "cosmetic" => "Kosmetik",
            "usulan" or "suggestion" => "Usulan",
            "data" => "Data",
            _ => "Minor"
        };

    private static string NormalizeEnvironment(string? value) =>
        (value ?? "").Trim().ToLowerInvariant() switch
        {
            "" or "production" => "Production",
            "uat" or "testing" => "Testing",
            _ => throw ApiException.BadRequest("Environment harus UAT atau Production.")
        };

    private static async Task<int> ActivePeriodIdAsync(Db db, int projectId, string environment) =>
        await db.FetchOneAsync<int?>(
            """
            SELECT TOP 1 Id
              FROM dbo.QaProjectPeriods
             WHERE ProjectId=@p0 AND [Environment]=@p1 AND [Status]='Active'
             ORDER BY Id
            """,
            SqlParams.Positional(projectId, environment))
        ?? throw ApiException.BadRequest(environment == "Testing"
            ? "UAT proyek ini sedang tidak aktif."
            : "Proyek ini belum punya periode Production.");

    private static string? LimitText(string? value, string label, int max = MaxTextLength)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text)) return null;
        if (text.Length > max)
            throw ApiException.BadRequest($"{label} maksimal {max} karakter.");
        return text;
    }
}