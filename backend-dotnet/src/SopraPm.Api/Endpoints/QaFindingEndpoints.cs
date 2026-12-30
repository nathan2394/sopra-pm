using Dapper;
using System.Text.Json.Nodes;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;
using static SopraPm.Api.Data.RowHelpers;

namespace SopraPm.Api.Endpoints;

public static class QaFindingEndpoints
{
    private static readonly HashSet<string> Environments = new(StringComparer.Ordinal)
        { "SIT", "Testing", "Production" };
    private static readonly HashSet<string> Severities = new(StringComparer.Ordinal)
        { "Critical", "High", "Medium", "Low" };
    private static readonly HashSet<string> Priorities = new(StringComparer.Ordinal)
        { "P1", "P2", "P3", "P4" };
    private static readonly HashSet<string> Statuses = new(StringComparer.Ordinal)
        { "Open", "In Progress", "Ready for Retest", "Resolved", "Closed", "Reopened" };

    private static readonly HashSet<string> RetestStatuses = new(StringComparer.Ordinal)
        { "OK", "NOK", "Blm Retest", "Confirm", "Diluar Lingkup" };
    private static readonly HashSet<string> CheckStatuses = new(StringComparer.Ordinal)
        { "Done", "In progress", "Confirm" };

    // Status Retest is the only state a tester sets, so the workflow Status follows
    // it. The period open/critical counts and anything else reading Status keep
    // working without a second control for testers to maintain.
    private static readonly Dictionary<string, string> RetestWorkflow = new(StringComparer.Ordinal)
    {
        ["OK"] = "Resolved",
        ["NOK"] = "Reopened",
        ["Blm Retest"] = "Open",
        ["Confirm"] = "In Progress",
        ["Diluar Lingkup"] = "Closed",
    };

    // Master Kategori & Pengali for the Manajemen Temuan log. Pengali is the weight a
    // finding still at NOK / Blm Retest takes off the log score, so it is resolved here
    // rather than trusted from the client. Usulan and Data are logged but never scored.
    internal static readonly Dictionary<string, int> KategoriPengali = new(StringComparer.Ordinal)
    {
        ["Kosmetik"] = 1,
        ["Minor"] = 2,
        ["Mayor"] = 10,
        ["Fatal"] = 30,
        ["Usulan"] = 0,
        ["Data"] = 0,
    };

    // Kategori is the field testers actually pick; Severity is kept in step with it so
    // the severity filters and dashboard metrics carry on working.
    internal static readonly Dictionary<string, string> KategoriSeverity = new(StringComparer.Ordinal)
    {
        ["Kosmetik"] = "Low",
        ["Minor"] = "Medium",
        ["Mayor"] = "High",
        ["Fatal"] = "Critical",
        ["Usulan"] = "Low",
        ["Data"] = "Low",
    };

    private const string Columns = """
        f.Id, f.BugRef, f.ProjectId, p.Name AS ProjectName, p.Code AS ProjectCode,
        p.Color AS ProjectColor, f.SprintId, f.QaPeriodId, s.Name AS SprintName, f.BacklogItemId,
        b.WbRef AS ItemWbRef, f.[Environment], f.Title, f.[Description],
        f.StepsToReproduce, f.ExpectedResult, f.ActualResult, f.Kategori, f.Pengali, f.Severity,
        f.Priority, f.[Status], f.QaControllerId, qc.Name AS QaControllerName,
        f.ReportedById, rb.Name AS ReportedByName, rb.Role AS ReportedByRole,
        f.RetestStatus, f.RetestAt, f.RetestById, rt.Name AS RetestByName, f.RetestNote,
        f.CheckStatus, f.CheckAt, f.CheckById, ck.Name AS CheckByName, f.CheckNote,
        (SELECT COUNT(*) FROM dbo.QaFindingAttachments a WHERE a.FindingId = f.Id) AS AttachmentCount,
        f.AssignedToId,
        assigned.Name AS AssignedToName, f.FoundAt, f.TargetDate, f.ResolvedAt,
        f.CreatedAt, f.UpdatedAt
        FROM dbo.QaFindings f
        JOIN dbo.Projects p ON p.Id = f.ProjectId
        LEFT JOIN dbo.Sprints s ON s.Id = f.SprintId
        LEFT JOIN dbo.BacklogItems b ON b.Id = f.BacklogItemId
        JOIN dbo.TeamMembers qc ON qc.Id = f.QaControllerId
        LEFT JOIN dbo.TeamMembers rb ON rb.Id = f.ReportedById
        LEFT JOIN dbo.TeamMembers rt ON rt.Id = f.RetestById
        LEFT JOIN dbo.TeamMembers ck ON ck.Id = f.CheckById
        LEFT JOIN dbo.TeamMembers assigned ON assigned.Id = f.AssignedToId
        """;

    public static RouteGroupBuilder MapQaFindingEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/qa-access", async (HttpContext http, Db db) => new {ProjectIds = await ProjectAccess.VisibleProjectIdsAsync(db, http.CurrentUser())});
        
        api.MapGet("/qa-findings", async (
            int? project_id,
            string? environment,
            string? status,
            string? severity,
            string? kategori,
            string? retest_status,
            string? check_status,
            HttpContext http,
            Db db) =>
        {
            var filters = new List<string>();
            var values = new List<object?>();
            void Add(string predicate, object? value)
            {
                filters.Add(predicate.Replace("{p}", SqlParams.Name(values.Count)));
                values.Add(value);
            }

            if (project_id.HasValue) Add("f.ProjectId={p}", project_id.Value);
            if (!string.IsNullOrWhiteSpace(environment)) Add("f.[Environment]={p}", environment);
            if (!string.IsNullOrWhiteSpace(status)) Add("f.[Status]={p}", status);
            if (!string.IsNullOrWhiteSpace(severity)) Add("f.Severity={p}", severity);
            if (!string.IsNullOrWhiteSpace(kategori)) Add("f.Kategori={p}", kategori);
            if (!string.IsNullOrWhiteSpace(retest_status))
                Add("f.RetestStatus={p}", retest_status);
            // "Belum ditanggapi" is the absence of a developer answer, not a value.
            if (check_status == "Belum ditanggapi") filters.Add("f.CheckStatus IS NULL");
            else if (!string.IsNullOrWhiteSpace(check_status))
                Add("f.CheckStatus={p}", check_status);

            var visible = await ProjectAccess.VisibleProjectIdsAsync(db, http.CurrentUser());
            if (visible is not null) filters.Add(ProjectAccess.InClause("f.ProjectId", visible));

            await RequireBaseSchemaAsync(db);
            var where = filters.Count == 0 ? "" : $" WHERE {string.Join(" AND ", filters)}";
            var hasKategori = await HasKategoriSchemaAsync(db);
            var hasRetest = await HasRetestSchemaAsync(db);
            var hasAttachments = await HasAttachmentSchemaAsync(db);
            var hasExternal = await ExternalSchema.ExistsAsync(db);
            if ((!string.IsNullOrWhiteSpace(retest_status)
                    || !string.IsNullOrWhiteSpace(check_status))
                && !hasRetest)
                throw ApiException.ServiceUnavailable(
                    "Run database migration 016_qa_finding_retest_check.sql before filtering the log.");
            if (!string.IsNullOrWhiteSpace(kategori) && !hasKategori)
                throw ApiException.ServiceUnavailable(
                    "Run database migration 015_qa_finding_kategori.sql before filtering by category.");
            var rows = await db.FetchAllAsync<QaFindingRow>(
                $"SELECT {ColumnsFor(hasKategori, hasRetest, hasAttachments, hasExternal)}{where} ORDER BY f.FoundAt DESC, f.Id DESC",
                SqlParams.Positional(values));
            return rows.Select(r => r.ToDto()).ToList();
        });

        api.MapGet("/qa-findings/{findingId:int}", async (int findingId, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireFindingAsync(db, http.CurrentUser(), findingId);
            return (await FetchFindingAsync(db, findingId)).ToDto();
        });

        api.MapPost("/qa-findings", async (QaFindingCreate data, HttpContext http, Db db) =>
        {
            await RequireBaseSchemaAsync(db);
            await RequireKategoriSchemaAsync(db);
            await ProjectAccess.RequireTesterAsync(db, http.CurrentUser(), data.ProjectId);
            ValidateValues(data.Environment, data.Severity, data.Priority, data.Status);
            if (!KategoriPengali.TryGetValue(data.Kategori, out var pengali))
                throw ApiException.BadRequest("Kategori is invalid.");
            if (string.IsNullOrWhiteSpace(data.Title))
                throw ApiException.BadRequest("A finding title is required.");
            var severity = KategoriSeverity[data.Kategori];
            await ValidateProjectControllerAsync(db, data.ProjectId, data.QaControllerId);
            await ValidateFindingPeriodAsync(
                db, data.ProjectId, data.Environment, data.QaPeriodId);
            await ValidateRelationsAsync(db, data.ProjectId, data.SprintId, data.BacklogItemId);
            var user = http.CurrentUser();
            var id = await db.TransactionAsync(async (conn, transaction) =>
            {
                var findingId = await conn.ExecuteScalarAsync<int?>(
                    """
                    INSERT INTO dbo.QaFindings (
                        BugRef, ProjectId, SprintId, QaPeriodId, BacklogItemId, [Environment], Title,
                        [Description], StepsToReproduce, ExpectedResult, ActualResult,
                        Kategori, Pengali, Severity, Priority, [Status], QaControllerId,
                        ReportedById, AssignedToId, TargetDate
                    )
                    VALUES (
                        @p0, @p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9,
                        @p10, @p11, @p12, @p13, @p14, @p15, @p16, @p17, @p18, @p19
                    );
                    SELECT CAST(SCOPE_IDENTITY() AS INT);
                    """,
                    SqlParams.Positional(
                        $"TMP-{Guid.NewGuid():N}"[..20], data.ProjectId, data.SprintId,
                        data.QaPeriodId, data.BacklogItemId, data.Environment, data.Title.Trim(),
                        data.Description, data.StepsToReproduce, data.ExpectedResult,
                        data.ActualResult, data.Kategori, pengali, severity,
                        data.Priority, data.Status, data.QaControllerId, user.Id,
                        data.AssignedToId, data.TargetDate),
                    transaction);
                if (findingId is null)
                    throw new InvalidOperationException("QA finding insert did not return an id");

                await conn.ExecuteAsync(
                    "UPDATE dbo.QaFindings SET BugRef=@p0 WHERE Id=@p1",
                    SqlParams.Positional($"BUG-{findingId.Value:D4}", findingId.Value),
                    transaction);
                return findingId.Value;
            });
            return (await FetchFindingAsync(db, id)).ToDto();
        });

        api.MapPatch("/qa-findings/{findingId:int}", async (
            int findingId, JsonObject body, HttpContext http, Db db, QaWebhookNotifier notifier) =>
        {
            var actor = http.CurrentUser();
            var existing = await FetchFindingAsync(db, findingId);
            var projectId = existing.ProjectId;
            // check_* milik developer, retest_* khusus QA, field lain milik tester.
            await ProjectAccess.RequireProjectAsync(db, actor, projectId);
            if (body.Any(f => f.Key is "check_status" or "check_note"))
                await ProjectAccess.RequireDevAsync(db, actor, projectId);
            if (body.Any(f => f.Key is "retest_status" or "retest_note"))
            {
                if (existing.ReportedByRole != "Eksternal")
                    await ProjectAccess.RequireRetestAsync(db, actor, projectId);
                else
                {
                    var current = await db.FetchOneAsync<string>(
                        $"SELECT {ExternalQaEndpoints.StatusSql} FROM dbo.QaFindings f WHERE f.Id=@p0",
                        SqlParams.Positional(findingId));
                    var requested = body["retest_status"]?.GetValue<string>();
                    if (requested is "OK" or "Diluar Lingkup")
                    {
                        // Tim menutup laporan pelapor: OK = sudah dibereskan (mis. data diperbarui QA),
                        // Diluar Lingkup = bukan bug. Tester proyek boleh, kapan saja selama belum ditutup.
                        // Jalur lama PM "pelapor tidak menjawab" (OK saat Ready to retest) ikut tercakup.
                        await ProjectAccess.RequireTesterAsync(db, actor, projectId);
                        if (current == "Closed")
                            throw ApiException.BadRequest("Laporan ini sudah ditutup.");
                    }
                    else
                    {
                        // NOK, Blm Retest, Confirm tetap milik pelapor.
                        throw ApiException.Forbidden("Laporan ini menunggu keputusan pelapor.");
                    }
                }
            }
            if (body.Any(f => f.Key is not ("check_status" or "check_note" or "retest_status" or "retest_note")))
                await ProjectAccess.RequireTesterAsync(db, actor, projectId);

            var controllerId = ReadInt(body, "qa_controller_id") ?? existing.QaControllerId;
            // Hanya dicek saat controller diganti, agar temuan lama tetap bisa diubah.
            if (controllerId != existing.QaControllerId)
                await ValidateProjectControllerAsync(db, projectId, controllerId);

            if (body.TryGetPropertyValue("environment", out var environmentNode)
                && environmentNode?.GetValue<string>() is string environment
                && !Environments.Contains(environment))
                throw ApiException.BadRequest("Environment must be SIT, Testing or Production.");
            if (body.TryGetPropertyValue("severity", out var severityNode)
                && severityNode?.GetValue<string>() is string severity
                && !Severities.Contains(severity))
                throw ApiException.BadRequest("Severity is invalid.");
            var kategori = body.TryGetPropertyValue("kategori", out var kategoriNode)
                ? kategoriNode?.GetValue<string>()
                : null;
            if (kategori is not null && !KategoriPengali.ContainsKey(kategori))
                throw ApiException.BadRequest("Kategori is invalid.");
            if (body.TryGetPropertyValue("priority", out var priorityNode)
                && priorityNode?.GetValue<string>() is string priority
                && !Priorities.Contains(priority))
                throw ApiException.BadRequest("Priority is invalid.");
            var status = body.TryGetPropertyValue("status", out var statusNode)
                ? statusNode?.GetValue<string>()
                : null;
            if (status is not null && !Statuses.Contains(status))
                throw ApiException.BadRequest("Status is invalid.");
            if (body.TryGetPropertyValue("title", out var titleNode)
                && string.IsNullOrWhiteSpace(titleNode?.GetValue<string>()))
                throw ApiException.BadRequest("A finding title is required.");
            if (body.ContainsKey("qa_period_id") || body.ContainsKey("environment"))
            {
                var environmentValue = body.TryGetPropertyValue("environment", out var envNode)
                    ? envNode?.GetValue<string>() ?? existing.Environment
                    : existing.Environment;
                var periodValue = body.ContainsKey("qa_period_id")
                    ? ReadInt(body, "qa_period_id")
                    : existing.QaPeriodId;
                var changingPeriod = environmentValue != existing.Environment ||
                                     periodValue != existing.QaPeriodId;
                if (changingPeriod)
                    await ValidateFindingPeriodAsync(db, projectId, environmentValue, periodValue);
            }
            if (body.ContainsKey("kategori"))
                await RequireKategoriSchemaAsync(db);
            if (body.ContainsKey("retest_status")
                || body.ContainsKey("check_status")
                || body.ContainsKey("retest_note")
                || body.ContainsKey("check_note"))
                await RequireRetestSchemaAsync(db);
            var retestStatus = body.TryGetPropertyValue("retest_status", out var retestNode)
                ? retestNode?.GetValue<string>()
                : null;
            if (retestStatus is not null && !RetestStatuses.Contains(retestStatus))
                throw ApiException.BadRequest("Status Retest is invalid.");
            var checkStatus = body.TryGetPropertyValue("check_status", out var checkNode)
                ? checkNode?.GetValue<string>()
                : null;
            if (checkStatus is not null && !CheckStatuses.Contains(checkStatus))
                throw ApiException.BadRequest("Status Check is invalid.");
            await ValidateRelationsAsync(
                db,
                projectId,
                body.ContainsKey("sprint_id") ? ReadInt(body, "sprint_id") : existing.SprintId,
                body.ContainsKey("backlog_item_id")
                    ? ReadInt(body, "backlog_item_id")
                    : existing.BacklogItemId);

            var fields = new List<string>();
            var values = new List<object?>();
            void Set(string key, string column)
            {
                if (!body.TryGetPropertyValue(key, out var node)) return;
                fields.Add($"{column}={SqlParams.Name(values.Count)}");
                values.Add(node is null ? null : ReadNode(node));
            }

            Set("environment", "[Environment]");
            Set("title", "Title");
            // Hanya tulisan asli yang diganti; pesan sesudahnya selalu dari database,
            // supaya info pelapor yang baru masuk tidak tertimpa teks lama dari layar.
            var editsDescription = body.TryGetPropertyValue("description", out var descriptionNode);
            var oldDescription = existing.Description ?? "";
            var newDescription = oldDescription;
            if (editsDescription)
            {
                var sent = descriptionNode?.GetValue<string>() ?? "";
                newDescription = sent[..ExternalQaEndpoints.LogStart(sent)]
                    + oldDescription[ExternalQaEndpoints.LogStart(oldDescription)..];
                fields.Add($"[Description]={SqlParams.Name(values.Count)}");
                values.Add(newDescription);
            }
            Set("steps_to_reproduce", "StepsToReproduce");
            Set("expected_result", "ExpectedResult");
            Set("actual_result", "ActualResult");
            // Kategori owns Severity when both arrive, so Severity is never set twice.
            if (kategori is null) Set("severity", "Severity");
            Set("priority", "Priority");
            if (kategori is not null)
            {
                fields.Add($"Kategori={SqlParams.Name(values.Count)}");
                values.Add(kategori);
                fields.Add($"Pengali={SqlParams.Name(values.Count)}");
                values.Add(KategoriPengali[kategori]);
                fields.Add($"Severity={SqlParams.Name(values.Count)}");
                values.Add(KategoriSeverity[kategori]);
            }
            Set("retest_note", "RetestNote");
            Set("check_note", "CheckNote");
            // Editing the Log Temuan re-stamps Tgl Test, so the column shows when
            // the text last changed. Saving identical text is not an edit.
            if (!string.Equals(newDescription, oldDescription, StringComparison.Ordinal))
            {
                fields.Add($"FoundAt={SqlParams.Name(values.Count)}");
                values.Add(DateTime.UtcNow);
            }
            if (retestStatus is not null)
            {
                fields.Add($"RetestStatus={SqlParams.Name(values.Count)}");
                values.Add(retestStatus);
                // Blm Retest means the retest has not happened, so its stamp clears.
                if (retestStatus == "Blm Retest")
                    fields.Add("RetestAt=NULL, RetestById=NULL");
                else
                {
                    fields.Add($"RetestAt={SqlParams.Name(values.Count)}");
                    values.Add(DateTime.UtcNow);
                    fields.Add($"RetestById={SqlParams.Name(values.Count)}");
                    values.Add(actor.Id);
                }
                var workflow = RetestWorkflow[retestStatus];
                fields.Add($"[Status]={SqlParams.Name(values.Count)}");
                values.Add(workflow);
                if (workflow is "Resolved" or "Closed")
                {
                    fields.Add($"ResolvedAt={SqlParams.Name(values.Count)}");
                    values.Add(DateTime.UtcNow);
                }
                else fields.Add("ResolvedAt=NULL");
            }
            if (checkStatus is not null)
            {
                fields.Add($"CheckStatus={SqlParams.Name(values.Count)}");
                values.Add(checkStatus);
            }
            // The developer's reply carries its own stamp: answering the temuan or
            // rewording the keterangan both re-stamp Tgl Check and record who did
            // it. Saving an unchanged keterangan leaves the date alone.
            var checkNoteChanged =
                body.TryGetPropertyValue("check_note", out var checkNoteNode)
                && !string.Equals(
                    checkNoteNode?.GetValue<string>() ?? "",
                    existing.CheckNote ?? "",
                    StringComparison.Ordinal);
            if (checkStatus is not null || checkNoteChanged)
            {
                fields.Add($"CheckAt={SqlParams.Name(values.Count)}");
                values.Add(DateTime.UtcNow);
                fields.Add($"CheckById={SqlParams.Name(values.Count)}");
                values.Add(actor.Id);
            }
            // Status Retest owns Status and ResolvedAt whenever it is present, so
            // neither column is ever named twice in one SET list.
            if (retestStatus is null) Set("status", "[Status]");
            Set("qa_controller_id", "QaControllerId");
            Set("assigned_to_id", "AssignedToId");
            Set("target_date", "TargetDate");
            Set("sprint_id", "SprintId");
            Set("qa_period_id", "QaPeriodId");
            Set("backlog_item_id", "BacklogItemId");
            if (retestStatus is null)
            {
                if (status is "Resolved" or "Closed")
                {
                    fields.Add($"ResolvedAt={SqlParams.Name(values.Count)}");
                    values.Add(DateTime.UtcNow);
                }
                else if (status is "Open" or "In Progress" or "Ready for Retest" or "Reopened")
                    fields.Add("ResolvedAt=NULL");
            }

            // Progres sebelum disimpan, untuk tahu apakah pelapor eksternal perlu diberi tahu.
            var progressBefore = (checkStatus is not null || retestStatus is not null)
                && await ExternalSchema.ExistsAsync(db)
                    ? await ReporterProgressAsync(db, findingId)
                    : null;

            // Alasan NOK ikut ditulis ke Finding log supaya dibaca di satu tempat.
            var reason = body.TryGetPropertyValue("retest_note", out var reasonNode)
                ? reasonNode?.GetValue<string>()?.Trim()
                : null;
            var rejected = !string.IsNullOrEmpty(reason)
                && (retestStatus == "NOK"
                    || (retestStatus is null && existing.RetestStatus == "NOK"
                        && reason != existing.RetestNote?.Trim()));
            string? rejectNote = null;
            if (rejected)
            {
                rejectNote = ExternalQaEndpoints.LogNote(
                    reason, "Alasan NOK", "Rejected", ExternalQaEndpoints.SenderLabel(actor.Role));
                // Dicek sebelum menyimpan, supaya retest tidak tersimpan setengah.
                if (newDescription.Length + rejectNote.Length > ExternalQaEndpoints.MaxDescriptionLength)
                    throw ApiException.BadRequest(
                        $"Finding log sudah mencapai batas {ExternalQaEndpoints.MaxDescriptionLength} karakter.");
            }

            // Ditutup tim: alasan ikut dicatat supaya pelapor bisa membacanya.
            var closedByTeam = existing.ReportedByRole == "Eksternal"
                && (retestStatus is "OK" or "Diluar Lingkup");
            string? closeNote = null;
            if (closedByTeam && !string.IsNullOrEmpty(reason))
            {
                closeNote = ExternalQaEndpoints.LogNote(
                    reason, "Alasan ditutup",
                    retestStatus == "OK" ? "Fixed by team" : "Closed by team",
                    ExternalQaEndpoints.SenderLabel(actor.Role));
                if (newDescription.Length + closeNote.Length > ExternalQaEndpoints.MaxDescriptionLength)
                    throw ApiException.BadRequest(
                        $"Finding log sudah mencapai batas {ExternalQaEndpoints.MaxDescriptionLength} karakter.");
            }

            if (fields.Count > 0)
            {
                values.Add(findingId);
                var where = $"Id={SqlParams.Name(values.Count - 1)}";
                // Ditolak kalau ada pesan masuk di sela membaca dan menyimpan.
                if (editsDescription)
                {
                    values.Add(oldDescription);
                    where += $" AND ISNULL([Description], N'')={SqlParams.Name(values.Count - 1)}";
                }
                var affected = await db.ExecuteAsync(
                    $"UPDATE dbo.QaFindings SET {string.Join(", ", fields)} WHERE {where}",
                    SqlParams.Positional(values));
                if (affected == 0)
                    throw editsDescription
                        ? ApiException.BadRequest("Finding log baru saja berubah. Muat ulang halaman.")
                        : ApiException.NotFound("QA finding not found");
            }
            // Terpisah supaya tanggal temuan (FoundAt) tidak ikut berubah.
            var appendNote = rejectNote ?? closeNote;
            if (appendNote is not null)
                await db.ExecuteAsync(
                    "UPDATE dbo.QaFindings SET [Description]=ISNULL([Description], N'') + @p1 WHERE Id=@p0",
                    SqlParams.Positional(findingId, appendNote));

            var updated = await FetchFindingAsync(db, findingId);
            // Retest OK pada temuan pelapor eksternal yang sudah tertaut Telegram.
            if (retestStatus == "OK" && existing.RetestStatus != "OK"
                && await ExternalSchema.ExistsAsync(db))
            {
                var telegramId = await db.FetchOneAsync<long?>(
                    """
                    SELECT ex.TelegramId
                      FROM dbo.QaFindings f 
                      JOIN dbo.ExternalUsers ex ON ex.Id = f.ReportedByExternalId
                     WHERE f.Id=@p0
                    """,
                    SqlParams.Positional(findingId));
                if (telegramId is not null)
                    notifier.NotifyFindingResolved(updated, telegramId.Value);
            }
            // Perubahan progres lainnya. Retest OK sudah dikirim di atas.
            if (progressBefore is not null && retestStatus != "OK")
            {
                var after = await ReporterProgressAsync(db, findingId);
                if (after is { TelegramId: long reporterId }
                    && after.Status != "Open"
                    && !(progressBefore.Status == "Closed" && after.Status == "Closed")
                    && (after.Status != progressBefore.Status
                        || after.CheckStatus != progressBefore.CheckStatus))
                    notifier.NotifyStatusChanged(updated, reporterId, after.Status, after.CheckStatus,
                        closedByTeam && !string.IsNullOrEmpty(reason) ? reason : null);
            }
            return updated.ToDto();
        });

        // Tim meminta info ke pelapor eksternal: pertanyaan dicatat di Finding log,
        // lalu bot Telegram diberi tahu. Nama penanya tidak ikut.
        api.MapPost("/qa-findings/{findingId:int}/ask-reporter", async (
            int findingId, ExternalQaEndpoints.ExternalNoteCreate data,
            HttpContext http, Db db, QaWebhookNotifier notifier) =>
        {
            var existing = await FetchFindingAsync(db, findingId);
            await ProjectAccess.RequireDevOrTesterAsync(db, http.CurrentUser(), existing.ProjectId);
            await ExternalSchema.RequireAsync(db);

            var reporter = await ReporterProgressAsync(db, findingId)
                ?? throw ApiException.BadRequest("Temuan ini bukan dari pelapor eksternal.");

            var question = await ExternalQaEndpoints.AppendToLogAsync(
                db, findingId, data.Text, "Pertanyaan", "Question from team",
                ExternalQaEndpoints.SenderLabel(http.CurrentUser().Role));
            var updated = await FetchFindingAsync(db, findingId);
            var notified = reporter.TelegramId is long telegramId
                && notifier.NotifyInfoRequested(updated, telegramId, question);
            return Results.Ok(new { finding = updated.ToDto(), telegram_notified = notified });
        });

        api.MapDelete("/qa-findings/{findingId:int}", async (int findingId, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireFindingAsync(db, http.CurrentUser(), findingId, tester: true);
            var affected = await db.ExecuteAsync(
                "DELETE FROM dbo.QaFindings WHERE Id=@p0", SqlParams.Positional(findingId));
            if (affected == 0) throw ApiException.NotFound("QA finding not found");
            return Results.Ok(new { ok = true });
        });

        return api;
    }

    private sealed class ReporterProgress
    {
        public long? TelegramId { get; init; }
        public string Status { get; init; } = "";
        public string? CheckStatus { get; init; }
    }

    // Null bila temuan bukan dari pelapor eksternal.
    private static Task<ReporterProgress?> ReporterProgressAsync(Db db, int findingId) =>
        db.FetchOneAsync<ReporterProgress>(
            $"""
            SELECT ex.TelegramId, {ExternalQaEndpoints.StatusSql} AS [Status], f.CheckStatus
              FROM dbo.QaFindings f
              JOIN dbo.ExternalUsers ex ON ex.Id = f.ReportedByExternalId
             WHERE f.Id=@p0
            """,
            SqlParams.Positional(findingId));

    private static void ValidateValues(string environment, string severity, string priority, string status)
    {
        if (!Environments.Contains(environment))
            throw ApiException.BadRequest("Environment must be SIT, Testing or Production.");
        if (!Severities.Contains(severity))
            throw ApiException.BadRequest("Severity is invalid.");
        if (!Priorities.Contains(priority))
            throw ApiException.BadRequest("Priority is invalid.");
        if (!Statuses.Contains(status))
            throw ApiException.BadRequest("Status is invalid.");
    }

    private static int? ReadInt(JsonObject body, string key)
    {
        if (!body.TryGetPropertyValue(key, out var node) || node is null) return null;
        return node.GetValue<int?>();
    }

    private static async Task ValidateFindingPeriodAsync(
        Db db, int projectId, string environment, int? periodId)
    {
        if (periodId is null)
            throw ApiException.BadRequest("Select an active SIT, UAT or Production period.");

        var valid = await db.FetchOneAsync<int>(
            """
            SELECT COUNT(*)
              FROM dbo.QaProjectPeriods
             WHERE Id=@p0
               AND ProjectId=@p1
               AND [Environment]=@p2
               AND [Status]='Active'
            """,
            SqlParams.Positional(periodId.Value, projectId, environment));
        if (valid == 0)
            throw ApiException.BadRequest(
                "The selected period is closed or does not belong to this project and environment.");
    }

    private static async Task ValidateRelationsAsync(
        Db db, int projectId, int? sprintId, int? backlogItemId)
    {
        if (sprintId is not null)
        {
            var sprintExists = await db.FetchOneAsync<int>(
                "SELECT COUNT(*) FROM dbo.Sprints WHERE Id=@p0",
                SqlParams.Positional(sprintId.Value));
            if (sprintExists == 0)
                throw ApiException.BadRequest("The selected sprint does not exist.");
        }

        if (backlogItemId is not null)
        {
            var belongsToProject = await db.FetchOneAsync<int>(
                "SELECT COUNT(*) FROM dbo.BacklogItems WHERE Id=@p0 AND ProjectId=@p1",
                SqlParams.Positional(backlogItemId.Value, projectId));
            if (belongsToProject == 0)
                throw ApiException.BadRequest(
                    "The selected backlog item does not belong to this project.");
        }
    }

    private static object? ReadNode(JsonNode node) => node switch
    {
        JsonValue value when value.TryGetValue<string>(out var text) => text,
        JsonValue value when value.TryGetValue<int>(out var number) => number,
        JsonValue value when value.TryGetValue<bool>(out var boolean) => boolean,
        JsonValue value => value.GetValue<double>(),
        _ => null,
    };

    private static async Task ValidateProjectControllerAsync(Db db, int projectId, int controllerId)
    {
        var valid = await db.FetchOneAsync<int>(
            """
            SELECT COUNT(1)
              FROM dbo.ProjectQaControllers pqc
              JOIN dbo.TeamMembers m ON m.Id = pqc.MemberId
             WHERE pqc.ProjectId=@p0 AND pqc.MemberId=@p1
               AND LOWER(m.Role)='qa'
            """,
            SqlParams.Positional(projectId, controllerId));
        if (valid == 0)
            throw ApiException.BadRequest("The QA controller must be assigned to this project.");
    }

    internal static async Task<QaFindingRow> FetchFindingAsync(Db db, int findingId) =>
        await FetchFindingWithSchemaAsync(db, findingId);

    private static async Task<QaFindingRow> FetchFindingWithSchemaAsync(Db db, int findingId)
    {
        await RequireBaseSchemaAsync(db);
        return await db.FetchOneAsync<QaFindingRow>(
            $"SELECT {ColumnsFor(await HasKategoriSchemaAsync(db), await HasRetestSchemaAsync(db), await HasAttachmentSchemaAsync(db), await ExternalSchema.ExistsAsync(db))} WHERE f.Id=@p0",
            SqlParams.Positional(findingId))
        ?? throw ApiException.NotFound("QA finding not found");
    }

    private static string ColumnsFor(bool hasKategori, bool hasRetest, bool hasAttachments, bool hasExternal)
    {
        var columns = hasKategori
            ? Columns
            : Columns.Replace(
                "f.Kategori, f.Pengali, f.Severity,",
                "CAST('Minor' AS NVARCHAR(12)) AS Kategori, 2 AS Pengali, f.Severity,");
        if (!hasAttachments)
            columns = columns.Replace(
                "(SELECT COUNT(*) FROM dbo.QaFindingAttachments a WHERE a.FindingId = f.Id) AS AttachmentCount,",
                "0 AS AttachmentCount,");
        // Setelah 021: temuan yang dilaporkan akun eksternal menampilkan namanya.
        if (hasExternal)
            columns = columns
                .Replace(
                    "rb.Name AS ReportedByName, rb.Role AS ReportedByRole,",
                    "COALESCE(rb.Name, ex.Name) AS ReportedByName, " +
                    "COALESCE(rb.Role, CASE WHEN ex.Id IS NOT NULL THEN 'Eksternal' END) AS ReportedByRole,")
                .Replace(
                    "LEFT JOIN dbo.TeamMembers rb ON rb.Id = f.ReportedById",
                    "LEFT JOIN dbo.TeamMembers rb ON rb.Id = f.ReportedById " +
                    "LEFT JOIN dbo.ExternalUsers ex ON ex.Id = f.ReportedByExternalId");
        if (hasRetest) return columns;
        // Without 016 the columns are absent, so the joins that read them go too.
        return columns
            .Replace(
                """
                f.RetestStatus, f.RetestAt, f.RetestById, rt.Name AS RetestByName, f.RetestNote,
                        f.CheckStatus, f.CheckAt, f.CheckById, ck.Name AS CheckByName, f.CheckNote,
                """,
                """
                CAST('Blm Retest' AS NVARCHAR(16)) AS RetestStatus,
                        CAST(NULL AS DATETIME2(3)) AS RetestAt, CAST(NULL AS INT) AS RetestById,
                        CAST(NULL AS NVARCHAR(200)) AS RetestByName,
                        CAST(NULL AS NVARCHAR(MAX)) AS RetestNote,
                        CAST(NULL AS NVARCHAR(16)) AS CheckStatus,
                        CAST(NULL AS DATETIME2(3)) AS CheckAt, CAST(NULL AS INT) AS CheckById,
                        CAST(NULL AS NVARCHAR(200)) AS CheckByName,
                        CAST(NULL AS NVARCHAR(MAX)) AS CheckNote,
                """)
            .Replace("        LEFT JOIN dbo.TeamMembers rt ON rt.Id = f.RetestById\n", "")
            .Replace("        LEFT JOIN dbo.TeamMembers ck ON ck.Id = f.CheckById\n", "");
    }

    private static async Task<bool> HasAttachmentSchemaAsync(Db db) =>
        await SchemaCache.CheckAsync(db,
            """
            SELECT CASE WHEN OBJECT_ID('dbo.QaFindingAttachments', 'U') IS NULL
                        THEN 0 ELSE 1 END
            """);

    private static async Task<bool> HasRetestSchemaAsync(Db db) =>
        await SchemaCache.CheckAsync(db,
            """
            SELECT CASE
                WHEN COL_LENGTH('dbo.QaFindings', 'RetestStatus') IS NULL
                  OR COL_LENGTH('dbo.QaFindings', 'CheckStatus') IS NULL
                THEN 0 ELSE 1 END
            """);

    private static async Task RequireRetestSchemaAsync(Db db)
    {
        if (!await HasRetestSchemaAsync(db))
            throw ApiException.ServiceUnavailable(
                "Run database migration 016_qa_finding_retest_check.sql before updating the log.");
    }

    private static async Task<bool> HasKategoriSchemaAsync(Db db) =>
        await SchemaCache.CheckAsync(db,
            """
            SELECT CASE
                WHEN COL_LENGTH('dbo.QaFindings', 'Kategori') IS NULL
                  OR COL_LENGTH('dbo.QaFindings', 'Pengali') IS NULL
                THEN 0 ELSE 1 END
            """);

    private static async Task RequireKategoriSchemaAsync(Db db)
    {
        if (!await HasKategoriSchemaAsync(db))
            throw ApiException.ServiceUnavailable(
                "Run database migration 015_qa_finding_kategori.sql before creating QA findings.");
    }

    private static async Task RequireBaseSchemaAsync(Db db)
    {
        var ready = await SchemaCache.CheckAsync(db,
            """
            SELECT CASE
                WHEN OBJECT_ID('dbo.QaFindings', 'U') IS NULL
                  OR OBJECT_ID('dbo.ProjectQaControllers', 'U') IS NULL
                  OR OBJECT_ID('dbo.QaProjectPeriods', 'U') IS NULL
                THEN 0 ELSE 1 END
            """);
        if (!ready)
            throw ApiException.ServiceUnavailable(
                "QA database migrations are incomplete. Run 013_qa_findings.sql and 014_qa_project_periods.sql.");
    }
}
