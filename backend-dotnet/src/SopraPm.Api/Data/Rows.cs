namespace SopraPm.Api.Data;

// Straight mirrors of the dbo.* tables (PascalCase, as the columns are named).
// The API DTOs in Models/ are the snake_case shapes that go over the wire.

public sealed class ExternalUserRow
{
    public int Id { get; init; }
    public string Name { get; init; } = "";
    public string Email { get; init; } = "";
    public string PasswordHash { get; init; } = "";
    public long? TelegramId { get; init; }
}

public sealed class TeamMemberRow
{
    public int Id { get; init; }
    public string Name { get; init; } = "";
    public string Role { get; init; } = "";
    public string? Email { get; init; }
    public string? PasswordHash { get; init; }
    public string? Areas { get; init; }
    public string? Rules { get; init; }
    public int CapacitySp { get; init; }
    public string? AvatarColor { get; init; }
    public DateTime? CreatedAt { get; init; }
}

public sealed class SprintRow
{
    public int Id { get; init; }
    public int SprintNumber { get; init; }
    public string Name { get; init; } = "";
    public string Quarter { get; init; } = "";
    public DateTime StartDate { get; init; }
    public DateTime EndDate { get; init; }
    public string? Goal { get; init; }
    public string Status { get; init; } = "Planned";
    public int CapacitySp { get; init; }
    public DateTime? CreatedAt { get; init; }
}

public sealed class ProjectRow
{
    public int Id { get; init; }
    public string Name { get; init; } = "";
    public string? Code { get; init; }
    public string? Description { get; init; }
    public string? System { get; init; }
    public int? OwnerId { get; init; }
    public string Color { get; init; } = "#0033CC";
    public string Status { get; init; } = "Active";
    public DateTime? StartDate { get; init; }
    public DateTime? TargetDate { get; init; }
    /// <summary>JSON array of {url, title}; see ProjectVideos.</summary>
    public string? Videos { get; init; }
    public string? MemberIds {get; set;}
    public DateTime? CreatedAt { get; init; }
}

public sealed class ProjectQaControllerRow
{
    public int ProjectId { get; init; }
    public int MemberId { get; init; }
}

public sealed class QaFindingRow
{
    public int Id { get; init; }
    public string BugRef { get; init; } = "";
    public int ProjectId { get; init; }
    public string ProjectName { get; init; } = "";
    public string? ProjectCode { get; init; }
    public string? ProjectColor { get; init; }
    public int? SprintId { get; init; }
    public int? QaPeriodId { get; init; }
    public string? SprintName { get; init; }
    public int? BacklogItemId { get; init; }
    public string? ItemWbRef { get; init; }
    public string Environment { get; init; } = "Testing";
    public string Title { get; init; } = "";
    public string? Description { get; init; }
    public string? StepsToReproduce { get; init; }
    public string? ExpectedResult { get; init; }
    public string? ActualResult { get; init; }
    public string Kategori { get; init; } = "Minor";
    public int Pengali { get; init; } = 2;
    public string Severity { get; init; } = "Medium";
    public string Priority { get; init; } = "P3";
    public string Status { get; init; } = "Open";
    public int QaControllerId { get; init; }
    public string QaControllerName { get; init; } = "";
    public int? ReportedById { get; init; }
    public string? ReportedByName { get; init; }
    public string? ReportedByRole { get; init; }
    public string RetestStatus { get; init; } = "Blm Retest";
    public DateTime? RetestAt { get; init; }
    public int? RetestById { get; init; }
    public string? RetestByName { get; init; }
    public string? RetestNote { get; init; }
    public string? CheckStatus { get; init; }
    public DateTime? CheckAt { get; init; }
    public int? CheckById { get; init; }
    public string? CheckByName { get; init; }
    public string? CheckNote { get; init; }
    public int AttachmentCount { get; init; }
    public int? AssignedToId { get; init; }
    public string? AssignedToName { get; init; }
    public DateTime FoundAt { get; init; }
    public DateTime? TargetDate { get; init; }
    public DateTime? ResolvedAt { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? UpdatedAt { get; init; }
}

public sealed class QaPeriodRow
{
    public int Id { get; init; }
    public int ProjectId { get; init; }
    public string ProjectName { get; init; } = "";
    public string? ProjectCode { get; init; }
    public string? ProjectColor { get; init; }
    public string Environment { get; init; } = "";
    public string? Name { get; init; }
    public DateTime StartDate { get; init; }
    public DateTime? EndDate { get; init; }
    public string Status { get; init; } = "Active";
    public DateTime? ClosedAt { get; init; }
    public int FindingCount { get; init; }
    public int OpenCount { get; init; }
    public int CriticalCount { get; init; }
}

public sealed class BacklogItemRow
{
    public int Id { get; init; }
    public string WbRef { get; init; } = "";
    public string Title { get; init; } = "";
    public string System { get; init; } = "";
    public string Priority { get; init; } = "";
    public string Quarter { get; init; } = "";
    public int? ProjectId { get; init; }
    public string? Phase { get; init; }
    public int? SprintId { get; init; }
    public int? DevAssigneeId { get; init; }
    public int? QaAssigneeId { get; init; }
    public int? UiuxAssigneeId { get; init; }
    public int? DataEngAssigneeId { get; init; }
    public int StoryPoints { get; init; }
    public DateTime? TargetDate { get; init; }
    public DateTime? ActualDate { get; init; }
    public int PercentDone { get; init; }
    public string Status { get; init; } = "Backlog";
    public string? Notes { get; init; }
    public string? Url { get; init; }
    public int? PhaseOrder { get; init; }
    public string? ReleaseCode { get; init; }
    public string? DeploymentEnvironment { get; init; }
    public string? DeploymentStatus { get; init; }
    public DateTime? DeploymentDate { get; init; }
    public int AttachmentCount { get; init; }
    public int TaskTotal { get; init; }
    public int TaskComplete { get; init; }
    public int TaskBlocked { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? UpdatedAt { get; init; }
}

public sealed class ActivityRow
{
    public int Id { get; init; }
    public int ItemId { get; init; }
    public string Kind { get; init; } = "";
    public int? ActorId { get; init; }
    public string? Text { get; init; }
    public string? Field { get; init; }
    public string? FromValue { get; init; }
    public string? ToValue { get; init; }
    public DateTime? CreatedAt { get; init; }
}

public sealed class AttachmentMetaRow
{
    public int Id { get; init; }
    public int ItemId { get; init; }
    public string Name { get; init; } = "";
    public string ContentType { get; init; } = "";
    public int Size { get; init; }
    public int? CreatedBy { get; init; }
    public DateTime? CreatedAt { get; init; }
}

public sealed class TaskRow
{
    public int Id { get; init; }
    public string Title { get; init; } = "";
    public int BacklogItemId { get; init; }
    public int AssigneeId { get; init; }
    public string? Status { get; init; }
    public string? Blocker { get; init; }
    public DateTime? WorkDate { get; init; }
    public DateTime? CompletedAt { get; init; }
    public string? DailyNote { get; init; }
    public decimal? EstimatedHours { get; init; }
    public decimal? ActualHours { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? UpdatedAt { get; init; }
}

/// <summary>A task with the backlog item, project and assignee it belongs to.</summary>
public sealed class DailyTaskRow
{
    public int Id { get; init; }
    public string Title { get; init; } = "";
    public int BacklogItemId { get; init; }
    public int AssigneeId { get; init; }
    public string? Status { get; init; }
    public string? Blocker { get; init; }
    public DateTime? WorkDate { get; init; }
    public DateTime? CompletedAt { get; init; }
    public string? DailyNote { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? UpdatedAt { get; init; }

    public string ItemWbRef { get; init; } = "";
    public string ItemTitle { get; init; } = "";
    public string? ItemStatus { get; init; }
    public int? ProjectId { get; init; }
    public string? ProjectName { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectColor { get; init; }
    public string? AssigneeName { get; init; }
    public string? AssigneeRole { get; init; }
    public string? AssigneeColor { get; init; }
}

/// <summary>A backlog item that reached its delivery date inside a period.</summary>
public sealed class ShippedItemRow
{
    public int Id { get; init; }
    public string WbRef { get; init; } = "";
    public string Title { get; init; } = "";
    public string? Status { get; init; }
    public int StoryPoints { get; init; }
    public DateTime? ActualDate { get; init; }
    public int? ProjectId { get; init; }
    public string? ProjectName { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectColor { get; init; }
}

/// <summary>A support request with the task, item, project and people it concerns.</summary>
/// <summary>A row of dbo.WeeklyPresentations, joined to its project and presenter.</summary>
public sealed class PresentationRow
{
    public int Id { get; init; }
    public int ProjectId { get; init; }
    public int? PresenterId { get; init; }
    public DateTime? WeekStart { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string VideoUrl { get; init; } = "";
    public string? VideoId { get; init; }
    public int SortOrder { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? UpdatedAt { get; init; }

    public string? ProjectName { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectColor { get; init; }
    public string? PresenterName { get; init; }
}

/// <summary>A row of dbo.PresentationComments, joined to its author.</summary>
public sealed class PresentationCommentRow
{
    public int Id { get; init; }
    public int PresentationId { get; init; }
    public int? ParentId { get; init; }
    public int? AuthorId { get; init; }
    public string Body { get; init; } = "";
    public int? AtSeconds { get; init; }
    public string Source { get; init; } = "App";
    public string DeliveryStatus { get; init; } = "Pending";
    public DateTime? SentAt { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? UpdatedAt { get; init; }

    public string? AuthorName { get; init; }
    public string? AuthorRole { get; init; }
}

/// <summary>
/// Just enough of a presentation to decide whether a note can reach its
/// presenter: who they are and whether they are on Telegram.
/// </summary>
public sealed class PresentationReachability
{
    public int Id { get; init; }
    public string? Title { get; init; }
    public string? ProjectName { get; init; }
    public int? PresenterId { get; init; }
    public string? PresenterName { get; init; }
    public long? PresenterTelegramId { get; init; }
}

/// <summary>A row of dbo.PresentationQa — one question and its answer.</summary>
public sealed class PresentationQaRow
{
    public int Id { get; init; }
    public int PresentationId { get; init; }
    public string Question { get; init; } = "";
    public string? Answer { get; init; }
    public string? AnsweredBy { get; init; }
    public int SortOrder { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? UpdatedAt { get; init; }
}

public sealed class SupportRow
{
    public int Id { get; init; }
    public int SourceTaskId { get; init; }
    public int RequesterId { get; init; }
    public int TargetMemberId { get; init; }
    public string Message { get; init; } = "";
    public string? Status { get; init; }
    public DateTime? CreatedAt { get; init; }
    public DateTime? ResolvedAt { get; init; }

    public string TaskTitle { get; init; } = "";
    public string? TaskBlocker { get; init; }
    public int BacklogItemId { get; init; }
    public string ItemWbRef { get; init; } = "";
    public string ItemTitle { get; init; } = "";
    public string? ProjectName { get; init; }
    public string? ProjectCode { get; init; }
    public string? RequesterName { get; init; }
    public string? TargetMemberName { get; init; }
}
