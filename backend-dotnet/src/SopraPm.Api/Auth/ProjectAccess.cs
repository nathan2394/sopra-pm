using SopraPm.Api.Data;
using SopraPm.Api.Http;
using static SopraPm.Api.Data.RowHelpers;

namespace SopraPm.Api.Auth;

/// <summary>Satu tempat untuk aturan role dan akses proyek di QA.</summary>
public static class ProjectAccess
{
    private const string SuperAdmin = "Super Admin";
    private const string ProductManager = "Product Manager";

    /// <summary>Role yang disimpan di Projects.MemberIds.</summary>
    public static readonly string[] MemberRoles = { "Backend Dev", "AI Engineer", "UI/UX" };

    private static bool Is(TeamMemberRow user, params string[] roles) =>
        roles.Contains(user.Role, StringComparer.OrdinalIgnoreCase);

    // Tanpa migrasi 020, perilaku lama dipertahankan.
    public static async Task<bool> HasSchemaAsync(Db db) =>
        await db.FetchOneAsync<int>(
            "SELECT CASE WHEN COL_LENGTH('dbo.Projects', 'MemberIds') IS NULL THEN 0 ELSE 1 END") == 1;

    /// <summary>null berarti semua proyek.</summary>
    public static async Task<List<int>?> VisibleProjectIdsAsync(Db db, TeamMemberRow user)
    {
        if (Is(user, SuperAdmin, ProductManager) || !await HasSchemaAsync(db)) return null;

        if (Is(user, "QA"))
            return (await db.FetchAllAsync<int>(
                "SELECT ProjectId FROM dbo.ProjectQaControllers WHERE MemberId=@p0",
                SqlParams.Positional(user.Id))).ToList();

        if (!Is(user, MemberRoles)) return new List<int>();

        var projects = await db.FetchAllAsync<ProjectRow>("SELECT Id, MemberIds FROM dbo.Projects");
        return projects
            .Where(p => CsvSplit(p.MemberIds).Contains(user.Id.ToString()))
            .Select(p => p.Id)
            .ToList();
    }

    public static string InClause(string column, List<int> ids) =>
        ids.Count == 0 ? "1=0" : $"{column} IN ({string.Join(",", ids)})";

    public static async Task RequireSuperAdminAsync(Db db, TeamMemberRow user)
    {
        // Product Manager setara Super Admin.
        if (await HasSchemaAsync(db) && !Is(user, SuperAdmin, ProductManager))
            throw ApiException.Forbidden("Hanya Super Admin atau Product Manager yang boleh melakukan ini.");
    }

    public static async Task RequireProjectManagerAsync(Db db, TeamMemberRow user)
    {
        if (await HasSchemaAsync(db) && !Is(user, SuperAdmin, ProductManager)) throw ApiException.Forbidden("Hanya Super Admin atau Project Manager");
    }

    public static async Task RequireProjectAsync(Db db, TeamMemberRow user, int projectId)
    {
        var visible = await VisibleProjectIdsAsync(db, user);
        if (visible is not null && !visible.Contains(projectId))
            throw ApiException.Forbidden("Anda tidak punya akses ke proyek ini.");
    }

    public static async Task RequireTesterAsync(Db db, TeamMemberRow user, int projectId)
    {
        await RequireProjectAsync(db, user, projectId);
        if (await HasSchemaAsync(db) && !Is(user, SuperAdmin, ProductManager, "QA", "UI/UX"))
            throw ApiException.Forbidden("Aksi ini hanya untuk tester.");
    }

    public static async Task RequireRetestAsync(Db db, TeamMemberRow user, int projectId)
    {
        await RequireProjectAsync(db, user, projectId);
        if (await HasSchemaAsync(db) && !Is(user, "QA"))
            throw ApiException.Forbidden("Retest hanya untuk QA.");
    }
    public static async Task RequireDevAsync(Db db, TeamMemberRow user, int projectId)
    {
        await RequireProjectAsync(db, user, projectId);
        if (await HasSchemaAsync(db)
            && !Is(user, SuperAdmin, ProductManager, "Backend Dev", "AI Engineer"))
            throw ApiException.Forbidden("Status Check hanya untuk developer.");
    }

    public static async Task RequireDevOrTesterAsync(Db db, TeamMemberRow user, int projectId)
    {
        await RequireProjectAsync(db, user, projectId);
        if (await HasSchemaAsync(db)
            && !Is(user, SuperAdmin, ProductManager, "QA", "UI/UX", "Backend Dev", "AI Engineer"))
            throw ApiException.Forbidden("Aksi ini hanya untuk developer atau tester.");
    }

    public static async Task RequireFindingAsync(
        Db db, TeamMemberRow user, int findingId, bool tester = false)
    {
        var projectId = await db.FetchOneAsync<int?>(
            "SELECT ProjectId FROM dbo.QaFindings WHERE Id=@p0", SqlParams.Positional(findingId))
            ?? throw ApiException.NotFound("QA finding not found");
        if (tester) await RequireTesterAsync(db, user, projectId);
        else await RequireProjectAsync(db, user, projectId);
    }

    public static async Task RequireAttachmentAsync(
        Db db, TeamMemberRow user, int attachmentId, bool tester = false)
    {
        var findingId = await db.FetchOneAsync<int?>(
            "SELECT FindingId FROM dbo.QaFindingAttachments WHERE Id=@p0",
            SqlParams.Positional(attachmentId))
            ?? throw ApiException.NotFound("Attachment not found");
        await RequireFindingAsync(db, user, findingId, tester);
    }
}