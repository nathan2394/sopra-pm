using System.Text.Json;
using System.Text.Json.Serialization;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Halaman Ideas untuk Super Admin atau PM: usulan ide bulanan dari pelapor eksternal.
/// Semua angka dihitung dari dbo.IdeaSubmissions.
/// </summary>
public static class IdeaEndpoints
{
    public sealed class IdeaPeriodItem
    {
        public string Period { get; init; } = "";
        public int IdeaCount { get; init; }
    }

    public sealed class IdeaProjectStat
    {
        public int ProjectId { get; init; }
        public string ProjectName { get; init; } = "";
        public int IdeaCount { get; init; }
    }

    public sealed class IdeaLevelCount
    {
        public int ImpactRating { get; init; }
        public int Count { get; init; }
    }

    public sealed class IdeaStatsDto
    {
        public string Period { get; set; } = "";
        public int TotalIdeas { get; init; }
        public int ProjectCount { get; init; }     // proyek yang mendapat usulan bulan ini
        public int TotalProjects { get; init; }    // proyek yang bisa dipilih pelapor
        public int ReporterCount { get; init; }
        public int ShortlistedCount { get; init; }
        public decimal? AvgImpact { get; init; }   // dari ide yang punya nilai; null bila tidak ada
        public List<IdeaLevelCount> Levels { get; set; } = new();   // keempat bobot, 10 ke 2
        public List<IdeaProjectStat> Projects { get; set; } = new();
    }

    public sealed class IdeaListItem
    {
        public int Id { get; init; }
        public int ProjectId { get; init; }
        public string ProjectName { get; init; } = "";
        public string Idea { get; init; } = "";
        public int? ImpactRating { get; init; }
        public int ReporterId { get; init; }
        public string ReporterName { get; init; } = "";
        public string Period { get; init; } = "";
        [JsonIgnore] public DateTime? Created { get; init; }
        public string? CreatedAt => RowHelpers.Iso(Created);
        // Tindak lanjut internal tim.
        public bool IsShortlisted { get; init; }
        public string? TeamNote { get; init; }
        public string? NoteByName { get; init; }
        [JsonIgnore] public DateTime? NoteAtRaw { get; init; }
        public string? NoteAt => RowHelpers.Iso(NoteAtRaw);
    }

    // Kolom yang tidak dikirim tidak diubah. team_note "" menghapus catatan.
    public sealed class IdeaFollowupUpdate
    {
        public bool? IsShortlisted { get; set; }
        public string? TeamNote { get; set; }
    }

    // Satu tema dari tim AI. Nama properti JSON ditetapkan eksplisit karena disimpan apa adanya.
    public sealed class IdeaThemeInput
    {
        [JsonPropertyName("name")] public string? Name { get; set; }
        [JsonPropertyName("description")] public string? Description { get; set; }
        [JsonPropertyName("idea_ids")] public List<int>? IdeaIds { get; set; }
    }

    // Bentuk isi kolom ThemesJson. Data lama berupa daftar tema saja; keduanya terbaca.
    public sealed class StoredSummary
    {
        [JsonPropertyName("themes")] public List<IdeaThemeInput> Themes { get; set; } = new();
        [JsonPropertyName("action_plan")] public List<string> ActionPlan { get; set; } = new();
    }

    public sealed class IdeaSummaryRequest
    {
        public string? Period { get; set; }
    }

    public sealed class IdeaThemeProject
    {
        public int ProjectId { get; init; }
        public string ProjectName { get; init; } = "";
        public int IdeaCount { get; init; }
    }

    public sealed class IdeaThemeView
    {
        public string Name { get; init; } = "";
        public string? Description { get; init; }
        public int IdeaCount { get; init; }
        public List<IdeaLevelCount> Levels { get; init; } = new();   // hanya bobot yang ada di tema
        public List<IdeaThemeProject> Projects { get; init; } = new();
        public List<int> IdeaIds { get; init; } = new();   // ide tema yang masih ada di bulan itu
    }

    public sealed class IdeaSummaryDto
    {
        public int? Id { get; init; }
        public string Period { get; init; } = "";
        public string Status { get; init; } = "None";   // None, Requested, Done, Failed
        public bool TimedOut { get; init; }
        public string? RequestedAt { get; init; }
        public string? CompletedAt { get; init; }
        public string? Summary { get; init; }
        public string? ImpactHighlight { get; init; }
        public string? RenderedText { get; init; }
        public int? IdeaCountAtGeneration { get; init; }
        public int CurrentIdeaCount { get; init; }
        public List<IdeaThemeView> Themes { get; init; } = new();
        public List<string> ActionPlan { get; init; } = new();
    }

    private sealed class IdeaSummaryRow
    {
        public int Id { get; init; }
        public string Status { get; init; } = "";
        public DateTime RequestedAt { get; init; }
        public DateTime? CompletedAt { get; init; }
        public string? Summary { get; init; }
        public string? ImpactHighlight { get; init; }
        public string? ThemesJson { get; init; }
        public string? RenderedText { get; init; }
        public int? IdeaCountAtGeneration { get; init; }
    }

    private sealed class IdeaBrief
    {
        public int Id { get; init; }
        public int ProjectId { get; init; }
        public string ProjectName { get; init; } = "";
        public int? ImpactRating { get; init; }
    }

    private const int MaxTeamNoteLength = 1000;

    private const string IdeaListSelect =
        """
        SELECT i.Id, i.ProjectId, p.Name AS ProjectName, i.IdeaText AS Idea,
               CAST(i.ImpactRating AS INT) AS ImpactRating,
               i.ExternalUserId AS ReporterId, u.Name AS ReporterName,
               i.Period, i.CreatedAt AS Created,
               i.IsShortlisted, i.TeamNote, m.Name AS NoteByName, i.NoteAt AS NoteAtRaw
          FROM dbo.IdeaSubmissions i
          JOIN dbo.Projects p ON p.Id = i.ProjectId
          JOIN dbo.ExternalUsers u ON u.Id = i.ExternalUserId
          LEFT JOIN dbo.TeamMembers m ON m.Id = i.NoteBy
        """;

    // Hitungan keempat bobot (10 ke 2), termasuk yang 0. Ide tanpa nilai tidak dihitung.
    private static List<IdeaLevelCount> AllLevels(IEnumerable<int?> ratings)
    {
        var list = ratings.ToList();
        return ExternalQaEndpoints.ImpactWeights
            .Select(w => new IdeaLevelCount { ImpactRating = w, Count = list.Count(r => r == w) })
            .ToList();
    }

    // Status Requested yang lebih lama dari ini dianggap tidak dibalas. Sesuaikan dengan lama proses AI.
    private static readonly TimeSpan SummaryTimeout = TimeSpan.FromMinutes(5);

    private const string SummarySelect =
        """
        SELECT Id, Status, RequestedAt, CompletedAt, Summary, ImpactHighlight,
               ThemesJson, RenderedText, IdeaCountAtGeneration
          FROM dbo.IdeaSummaries
         WHERE Period = @p0
        """;

    public static RouteGroupBuilder MapIdeaEndpoints(this RouteGroupBuilder api)
    {
        // Bulan yang punya usulan, terbaru dulu.
        api.MapGet("/ideas/periods", async (HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);
            return await db.FetchAllAsync<IdeaPeriodItem>(
                """
                SELECT Period, COUNT(*) AS IdeaCount
                  FROM dbo.IdeaSubmissions
                 GROUP BY Period
                 ORDER BY Period DESC
                """);
        });

        // Kartu angka, distribusi per proyek, dan distribusi dampak.
        api.MapGet("/ideas/stats", async (string? period, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);
            var month = ResolvePeriod(period);

            var stats = await db.FetchOneAsync<IdeaStatsDto>(
                """
                SELECT COUNT(*) AS TotalIdeas,
                       COUNT(DISTINCT i.ProjectId) AS ProjectCount,
                       (SELECT COUNT(DISTINCT ProjectId) FROM dbo.ProjectMembers) AS TotalProjects,
                       COUNT(DISTINCT i.ExternalUserId) AS ReporterCount,
                       ISNULL(SUM(CASE WHEN i.IsShortlisted = 1 THEN 1 ELSE 0 END), 0) AS ShortlistedCount,
                       CAST(AVG(CAST(i.ImpactRating AS DECIMAL(4,2))) AS DECIMAL(3,1)) AS AvgImpact
                  FROM dbo.IdeaSubmissions i
                 WHERE i.Period = @p0
                """,
                SqlParams.Positional(month))
                ?? throw new InvalidOperationException("Idea stats returned no row");

            stats.Period = month;
            stats.Levels = AllLevels(await db.FetchAllAsync<int?>(
                "SELECT CAST(ImpactRating AS INT) FROM dbo.IdeaSubmissions WHERE Period = @p0",
                SqlParams.Positional(month)));
            stats.Projects = await db.FetchAllAsync<IdeaProjectStat>(
                """
                SELECT i.ProjectId, p.Name AS ProjectName, COUNT(*) AS IdeaCount
                  FROM dbo.IdeaSubmissions i
                  JOIN dbo.Projects p ON p.Id = i.ProjectId
                 WHERE i.Period = @p0
                 GROUP BY i.ProjectId, p.Name
                 ORDER BY COUNT(*) DESC, p.Name
                """,
                SqlParams.Positional(month));
            return stats;
        });

        // Semua usulan satu bulan, lengkap dengan nama pelapor (halaman ini hanya untuk internal).
        api.MapGet("/ideas", async (
            string? period, int? project_id, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);
            var month = ResolvePeriod(period);

            var values = new List<object?> { month };
            var where = "i.Period = @p0";
            if (project_id.HasValue)
            {
                where += " AND i.ProjectId = @p1";
                values.Add(project_id.Value);
            }
            return await db.FetchAllAsync<IdeaListItem>(
                $"{IdeaListSelect} WHERE {where} ORDER BY i.CreatedAt DESC, i.Id DESC",
                SqlParams.Positional(values));
        });

        // Tanda shortlist dan catatan tim. Keduanya internal; pelapor tidak diberi tahu.
        api.MapPatch("/ideas/{ideaId:int}", async (
            int ideaId, IdeaFollowupUpdate data, HttpContext http, Db db) =>
        {
            var me = http.CurrentUser();
            await ProjectAccess.RequireProjectManagerAsync(db, me);
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);
            if (data.IsShortlisted is null && data.TeamNote is null)
                throw ApiException.BadRequest("Tidak ada yang diubah.");

            var note = data.TeamNote?.Trim();
            if (note is { Length: > MaxTeamNoteLength })
                throw ApiException.BadRequest($"Catatan maksimal {MaxTeamNoteLength} karakter.");

            var sets = new List<string>();
            var values = new List<object?> { ideaId };
            if (data.IsShortlisted is not null)
            {
                sets.Add($"IsShortlisted = @p{values.Count}");
                values.Add(data.IsShortlisted.Value);
            }
            if (data.TeamNote is not null)
            {
                // NoteBy dan NoteAt mencatat siapa yang terakhir mengubah catatan, bukan bintang.
                sets.Add($"TeamNote = @p{values.Count}, NoteBy = @p{values.Count + 1}, NoteAt = SYSUTCDATETIME()");
                values.Add(string.IsNullOrEmpty(note) ? null : note);
                values.Add(me.Id);
            }
            var changed = await db.ExecuteAsync(
                $"UPDATE dbo.IdeaSubmissions SET {string.Join(", ", sets)} WHERE Id = @p0",
                SqlParams.Positional(values));
            if (changed == 0) throw ApiException.NotFound("Idea not found");

            return await db.FetchOneAsync<IdeaListItem>(
                $"{IdeaListSelect} WHERE i.Id = @p0", SqlParams.Positional(ideaId))
                ?? throw ApiException.NotFound("Idea not found");
        });

        // Rangkuman tersimpan satu per bulan; semua PM melihat yang sama.
        api.MapGet("/ideas/summaries", async (string? period, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);
            await RequireSummarySchemaAsync(db);
            return await BuildSummaryAsync(db, ResolvePeriod(period));
        });

        // Tombol "Buat rangkuman": catat permintaan lalu kirim webhook ke n8n.
        api.MapPost("/ideas/summaries/request", async (
            IdeaSummaryRequest data, HttpContext http, Db db, QaWebhookNotifier notifier) =>
        {
            var me = http.CurrentUser();
            await ProjectAccess.RequireProjectManagerAsync(db, me);
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);
            await RequireSummarySchemaAsync(db);
            var month = ResolvePeriod(data.Period);

            var ideaCount = await db.FetchOneAsync<int>(
                "SELECT COUNT(*) FROM dbo.IdeaSubmissions WHERE Period = @p0",
                SqlParams.Positional(month));
            if (ideaCount == 0)
                throw ApiException.BadRequest("Belum ada usulan di bulan ini.");

            var existing = await db.FetchOneAsync<IdeaSummaryRow>(
                SummarySelect, SqlParams.Positional(month));
            if (existing is { Status: "Requested" }
                && DateTime.UtcNow - existing.RequestedAt < SummaryTimeout)
                throw ApiException.BadRequest("Rangkuman bulan ini masih dibuat. Tunggu hasilnya.");

            int summaryId;
            if (existing is null)
            {
                summaryId = await db.InsertReturningIdAsync(
                    "INSERT INTO dbo.IdeaSummaries (Period, Status, RequestedBy) VALUES (@p0, 'Requested', @p1)",
                    SqlParams.Positional(month, me.Id));
            }
            else
            {
                summaryId = existing.Id;
                await db.ExecuteAsync(
                    """
                    UPDATE dbo.IdeaSummaries
                       SET Status = 'Requested', RequestedBy = @p1,
                           RequestedAt = SYSUTCDATETIME()
                     WHERE Id = @p0
                    """,
                    SqlParams.Positional(summaryId, me.Id));
            }

            if (!notifier.NotifyIdeaSummaryRequested(summaryId, month))
            {
                await db.ExecuteAsync(
                    "UPDATE dbo.IdeaSummaries SET Status = 'Failed' WHERE Id = @p0",
                    SqlParams.Positional(summaryId));
                throw ApiException.ServiceUnavailable("Webhook tim AI belum dikonfigurasi.");
            }
            return await BuildSummaryAsync(db, month);
        });

        return api;
    }

    internal static async Task RequireSummarySchemaAsync(Db db)
    {
        var ready = await SchemaCache.CheckAsync(db,
            "SELECT CASE WHEN OBJECT_ID('dbo.IdeaSummaries', 'U') IS NULL THEN 0 ELSE 1 END");
        if (!ready)
            throw ApiException.ServiceUnavailable(
                "Fitur rangkuman belum aktif. Jalankan migrasi 024 (bagian IdeaSummaries).");
    }

    // Angka tema dihitung dari idea_ids dan data aslinya, bukan dari angka kiriman AI.
    private static async Task<IdeaSummaryDto> BuildSummaryAsync(Db db, string period)
    {
        var current = await db.FetchOneAsync<int>(
            "SELECT COUNT(*) FROM dbo.IdeaSubmissions WHERE Period = @p0",
            SqlParams.Positional(period));
        var row = await db.FetchOneAsync<IdeaSummaryRow>(
            SummarySelect, SqlParams.Positional(period));
        if (row is null)
            return new IdeaSummaryDto { Period = period, CurrentIdeaCount = current };

        var themes = new List<IdeaThemeView>();
        var actionPlan = new List<string>();
        if (!string.IsNullOrWhiteSpace(row.ThemesJson))
        {
            var stored = ParseStored(row.ThemesJson);
            actionPlan = stored.ActionPlan ?? new List<string>();
            var briefs = (await db.FetchAllAsync<IdeaBrief>(
                """
                SELECT i.Id, i.ProjectId, p.Name AS ProjectName,
                       CAST(i.ImpactRating AS INT) AS ImpactRating
                  FROM dbo.IdeaSubmissions i
                  JOIN dbo.Projects p ON p.Id = i.ProjectId
                 WHERE i.Period = @p0
                """,
                SqlParams.Positional(period))).ToDictionary(b => b.Id);

            foreach (var t in stored.Themes)
            {
                var found = (t.IdeaIds ?? new List<int>())
                    .Where(briefs.ContainsKey).Select(id => briefs[id]).ToList();
                themes.Add(new IdeaThemeView
                {
                    Name = t.Name ?? "",
                    Description = t.Description,
                    IdeaIds = found.Select(b => b.Id).ToList(),
                    IdeaCount = found.Count,
                    Levels = AllLevels(found.Select(b => b.ImpactRating))
                        .Where(l => l.Count > 0).ToList(),
                    Projects = found
                        .GroupBy(b => new { b.ProjectId, b.ProjectName })
                        .Select(g => new IdeaThemeProject
                        {
                            ProjectId = g.Key.ProjectId,
                            ProjectName = g.Key.ProjectName,
                            IdeaCount = g.Count(),
                        }).ToList(),
                });
            }
        }

        return new IdeaSummaryDto
        {
            Id = row.Id,
            Period = period,
            Status = row.Status,
            TimedOut = row.Status == "Requested"
                       && DateTime.UtcNow - row.RequestedAt > SummaryTimeout,
            RequestedAt = RowHelpers.Iso(row.RequestedAt),
            CompletedAt = RowHelpers.Iso(row.CompletedAt),
            Summary = row.Summary,
            ImpactHighlight = row.ImpactHighlight,
            RenderedText = row.RenderedText,
            IdeaCountAtGeneration = row.IdeaCountAtGeneration,
            CurrentIdeaCount = current,
            Themes = themes,
            ActionPlan = actionPlan,
        };
    }

    // ThemesJson berisi daftar tema [...] (data lama) atau objek {"themes":[...],"action_plan":[...]}.
    private static StoredSummary ParseStored(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.ValueKind == JsonValueKind.Array)
            return new StoredSummary { Themes = root.Deserialize<List<IdeaThemeInput>>() ?? new() };
        return root.Deserialize<StoredSummary>() ?? new StoredSummary();
    }

    // Kosong berarti bulan berjalan; selain itu harus YYYY-MM.
    private static string ResolvePeriod(string? period)
    {
        if (string.IsNullOrWhiteSpace(period)) return ExternalQaEndpoints.CurrentPeriod();
        ExternalQaEndpoints.RequirePeriod(period);
        return period;
    }
}
