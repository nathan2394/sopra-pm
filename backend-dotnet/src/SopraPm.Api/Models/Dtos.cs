namespace SopraPm.Api.Models;

// Wire shapes. C# properties stay PascalCase; JsonNamingPolicy.SnakeCaseLower
// (configured in Program.cs) renders them as the snake_case keys the frontend
// already consumes — e.g. WbRef -> "wb_ref", CapacitySp -> "capacity_sp".

public sealed class TeamMemberDto
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Role { get; set; } = "";
    public string? Email { get; set; }
    public List<string> Areas { get; set; } = new();
    public string? Rules { get; set; }
    public int CapacitySp { get; set; } = 20;
    public string? AvatarColor { get; set; }
    public string? CreatedAt { get; set; }
}

public sealed class LoginRequest
{
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
}

public sealed class LoginResponse
{
    public string AccessToken { get; set; } = "";
    public string TokenType { get; set; } = "bearer";
    public TeamMemberDto User { get; set; } = new();
}

public sealed class ExternalRegisterRequest
{
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
}

public sealed class ExternalUserDto
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public bool TelegramLinked { get; set; }
}

public sealed class ExternalLoginResponse
{
    public string AccessToken { get; set; } = "";
    public string TokenType { get; set; } = "bearer";
    public ExternalUserDto User { get; set; } = new();
}

public sealed class TeamMemberCreate
{
    public required string Name { get; set; }
    public required string Role { get; set; }
    public string? Email { get; set; }
    public List<string> Areas { get; set; } = new();
    public string? Rules { get; set; }
    public int CapacitySp { get; set; } = 20;
    public string? AvatarColor { get; set; }
}

public sealed class TeamMemberUpdate
{
    public string? Name { get; set; }
    public string? Role { get; set; }
    public string? Email { get; set; }
    public List<string>? Areas { get; set; }
    public string? Rules { get; set; }
    public int? CapacitySp { get; set; }
    public string? AvatarColor { get; set; }
}

public sealed class SprintDto
{
    public int Id { get; set; }
    public int SprintNumber { get; set; }
    public string Name { get; set; } = "";
    public string Quarter { get; set; } = "";
    public string StartDate { get; set; } = "";
    public string EndDate { get; set; } = "";
    public string? Goal { get; set; }
    public string Status { get; set; } = "Planned";
    public int CapacitySp { get; set; } = 30;
    public string? CreatedAt { get; set; }
}

public sealed class SprintCreate
{
    public int SprintNumber { get; set; }
    public required string Name { get; set; }
    public required string Quarter { get; set; }
    public required string StartDate { get; set; }
    public required string EndDate { get; set; }
    public string? Goal { get; set; }
    public string Status { get; set; } = "Planned";
    public int CapacitySp { get; set; } = 30;
}

public sealed class SprintUpdate
{
    public int? SprintNumber { get; set; }
    public string? Name { get; set; }
    public string? Quarter { get; set; }
    public string? StartDate { get; set; }
    public string? EndDate { get; set; }
    public string? Goal { get; set; }
    public string? Status { get; set; }
    public int? CapacitySp { get; set; }
}

public sealed class ProjectDto
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string? Code { get; set; }
    public string? Description { get; set; }
    public string? System { get; set; }
    public int? OwnerId { get; set; }
    public string Color { get; set; } = "#0033CC";
    public string Status { get; set; } = "Active";
    public List<int> QaControllerIds { get; set; } = new();
    public List<int> MemberIds { get; set; } = new();
    public string? StartDate { get; set; }
    public string? TargetDate { get; set; }
    /// <summary>YouTube links for this project, ready to embed.</summary>
    public List<ProjectVideoDto> Videos { get; set; } = new();
    public string? CreatedAt { get; set; }
}

public sealed class ProjectCreate
{
    public required string Name { get; set; }
    public string? Code { get; set; }
    public string? Description { get; set; }
    public string? System { get; set; }
    public int? OwnerId { get; set; }
    public string Color { get; set; } = "#0033CC";
    public string Status { get; set; } = "Active";
    public List<int> QaControllerIds { get; set; } = new();
    public List<int> MemberIds { get; set; } = new();
}

public sealed class ProjectUpdate
{
    /// <summary>Sent whole: the list replaces whatever is stored.</summary>
    public List<ProjectVideoDto>? Videos { get; set; }
    public string? Name { get; set; }
    public string? Code { get; set; }
    public string? Description { get; set; }
    public string? System { get; set; }
    public int? OwnerId { get; set; }
    public string? Color { get; set; }
    public string? Status { get; set; }
    public List<int>? QaControllerIds { get; set; }
    public List<int>? MemberIds {get; set;}
}

public sealed class QaFindingDto
{
    public int Id { get; set; }
    public string BugRef { get; set; } = "";
    public int ProjectId { get; set; }
    public string ProjectName { get; set; } = "";
    public string? ProjectCode { get; set; }
    public string? ProjectColor { get; set; }
    public int? SprintId { get; set; }
    public int? QaPeriodId { get; set; }
    public string? SprintName { get; set; }
    public int? BacklogItemId { get; set; }
    public string? ItemWbRef { get; set; }
    public string Environment { get; set; } = "Testing";
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public string? StepsToReproduce { get; set; }
    public string? ExpectedResult { get; set; }
    public string? ActualResult { get; set; }
    public string Kategori { get; set; } = "Minor";
    public int Pengali { get; set; } = 2;
    public string Severity { get; set; } = "Medium";
    public string Priority { get; set; } = "P3";
    public string Status { get; set; } = "Open";
    public int QaControllerId { get; set; }
    public string QaControllerName { get; set; } = "";
    public int? ReportedById { get; set; }
    public string? ReportedByName { get; set; }
    public string? ReportedByRole { get; set; }
    public string RetestStatus { get; set; } = "Blm Retest";
    public string? RetestAt { get; set; }
    public int? RetestById { get; set; }
    public string? RetestByName { get; set; }
    public string? RetestNote { get; set; }
    public string? CheckStatus { get; set; }
    public string? CheckAt { get; set; }
    public int? CheckById { get; set; }
    public string? CheckByName { get; set; }
    public string? CheckNote { get; set; }
    public int AttachmentCount { get; set; }
    public int? AssignedToId { get; set; }
    public string? AssignedToName { get; set; }
    public string? FoundAt { get; set; }
    public string? TargetDate { get; set; }
    public string? ResolvedAt { get; set; }
    public string? CreatedAt { get; set; }
    public string? UpdatedAt { get; set; }
}

public sealed class QaFindingCreate
{
    public int ProjectId { get; set; }
    public int? SprintId { get; set; }
    public int? QaPeriodId { get; set; }
    public int? BacklogItemId { get; set; }
    public string Environment { get; set; } = "Testing";
    public required string Title { get; set; }
    public string? Description { get; set; }
    public string? StepsToReproduce { get; set; }
    public string? ExpectedResult { get; set; }
    public string? ActualResult { get; set; }
    public string Kategori { get; set; } = "Minor";
    public string Severity { get; set; } = "Medium";
    public string Priority { get; set; } = "P3";
    public string Status { get; set; } = "Open";
    public int QaControllerId { get; set; }
    public int? AssignedToId { get; set; }
    public string? TargetDate { get; set; }
}

public sealed class QaFindingUpdate
{
    public int? SprintId { get; set; }
    public int? QaPeriodId { get; set; }
    public int? BacklogItemId { get; set; }
    public string? Environment { get; set; }
    public string? Title { get; set; }
    public string? Description { get; set; }
    public string? StepsToReproduce { get; set; }
    public string? ExpectedResult { get; set; }
    public string? ActualResult { get; set; }
    public string? Kategori { get; set; }
    public string? Severity { get; set; }
    public string? Priority { get; set; }
    public string? Status { get; set; }
    public int? QaControllerId { get; set; }
    public int? AssignedToId { get; set; }
    public string? TargetDate { get; set; }
}

public sealed class QaPeriodDto
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public string ProjectName { get; set; } = "";
    public string? ProjectCode { get; set; }
    public string? ProjectColor { get; set; }
    public string Environment { get; set; } = "";
    public string? Name { get; set; }
    public string StartDate { get; set; } = "";
    public string? EndDate { get; set; }
    public string Status { get; set; } = "Active";
    public string? ClosedAt { get; set; }
    public int FindingCount { get; set; }
    public int OpenCount { get; set; }
    public int CriticalCount { get; set; }
}

public sealed class QaPeriodCreate
{
    public int ProjectId { get; set; }
    public required string Environment { get; set; }
    public string? Name { get; set; }
    public required string StartDate { get; set; }
    public string? EndDate { get; set; }
}

public sealed class BacklogItemDto
{
    public int Id { get; set; }
    public string WbRef { get; set; } = "";
    public string Title { get; set; } = "";
    public string System { get; set; } = "";
    public string Priority { get; set; } = "";
    public string Quarter { get; set; } = "";
    public int? ProjectId { get; set; }
    public string? Phase { get; set; }
    public int? SprintId { get; set; }
    public int? DevAssigneeId { get; set; }
    public int? QaAssigneeId { get; set; }
    public int? UiuxAssigneeId { get; set; }
    public int? DataEngAssigneeId { get; set; }
    public int StoryPoints { get; set; }
    public string? TargetDate { get; set; }
    public string? ActualDate { get; set; }
    public int PercentDone { get; set; }
    public string Status { get; set; } = "Backlog";
    public string? Notes { get; set; }
    public string? Url { get; set; }
    /// <summary>Roadmap ordering within the project; derived from the phase number.</summary>
    public int? PhaseOrder { get; set; }
    /// <summary>Lightweight release grouping — several items share one code.</summary>
    public string? ReleaseCode { get; set; }
    public string? DeploymentEnvironment { get; set; }
    public string? DeploymentStatus { get; set; }
    public string? DeploymentDate { get; set; }
    /// <summary>How many files are attached. The files themselves come from
    /// GET /api/backlog/{id}/attachments.</summary>
    public int AttachmentCount { get; set; }
    /// <summary>Task roll-up, so a list view never has to fetch tasks per row.</summary>
    public TaskSummaryDto TaskSummary { get; set; } = new();
    public string? CreatedAt { get; set; }
    public string? UpdatedAt { get; set; }
}

public sealed class BacklogItemCreate
{
    /// <summary>Optional: left blank, the server assigns the project's next reference.</summary>
    public string? WbRef { get; set; }
    public required string Title { get; set; }
    public required string System { get; set; }
    public required string Priority { get; set; }
    public required string Quarter { get; set; }
    public int? ProjectId { get; set; }
    public string? Phase { get; set; }
    public int? SprintId { get; set; }
    public int? DevAssigneeId { get; set; }
    public int? QaAssigneeId { get; set; }
    public int? UiuxAssigneeId { get; set; }
    public int? DataEngAssigneeId { get; set; }
    public int StoryPoints { get; set; }
    public string? TargetDate { get; set; }
    public string? ActualDate { get; set; }
    public int PercentDone { get; set; }
    public string Status { get; set; } = "Backlog";
    public string? Notes { get; set; }
    public string? Url { get; set; }
    public string? ReleaseCode { get; set; }
}

// NOTE: there is deliberately no BacklogItemUpdate DTO. PATCH /api/backlog/{id}
// has to tell "key absent" from "key present but null" (clearing a sprint or an
// assignee is a real operation), which is what Pydantic's exclude_unset gave the
// Python version. BacklogEndpoints reads the raw JSON object instead.

public sealed class ActivityDto
{
    public int Id { get; set; }
    public int ItemId { get; set; }
    public string Kind { get; set; } = "";
    public int? ActorId { get; set; }
    public string? Text { get; set; }
    public string? Field { get; set; }
    public string? FromValue { get; set; }
    public string? ToValue { get; set; }
    public string? CreatedAt { get; set; }
}

public sealed class AttachmentDto
{
    public int Id { get; set; }
    public int ItemId { get; set; }
    public string Name { get; set; } = "";
    public string ContentType { get; set; } = "";
    public int Size { get; set; }
    public int? CreatedBy { get; set; }
    public string? CreatedAt { get; set; }
}

public sealed class TaskDto
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public int BacklogItemId { get; set; }
    public int AssigneeId { get; set; }
    public string Status { get; set; } = "Incomplete";
    public string? Blocker { get; set; }
    /// <summary>The day this work is planned for — the basis of the daily view.</summary>
    public string? WorkDate { get; set; }
    public string? CompletedAt { get; set; }
    public string? DailyNote { get; set; }
    public decimal? EstimatedHours { get; set; }
    public decimal? ActualHours { get; set; }
    public string? CreatedAt { get; set; }
    public string? UpdatedAt { get; set; }
}

public sealed class TaskCreate
{
    public string? Title { get; set; }
    public int? AssigneeId { get; set; }
    public string? Status { get; set; }
    public string? Blocker { get; set; }
    public decimal? EstimatedHours { get; set; }
    public decimal? ActualHours { get; set; }
    /// <summary>Defaults to today when the caller does not say.</summary>
    public string? WorkDate { get; set; }
    public string? DailyNote { get; set; }
}

public sealed class TaskUpdate
{
    public string? Title { get; set; }
    public int? AssigneeId { get; set; }
    public string? Status { get; set; }
    public string? Blocker { get; set; }
    public decimal? EstimatedHours { get; set; }
    public decimal? ActualHours { get; set; }
    public string? WorkDate { get; set; }
    public string? DailyNote { get; set; }
}

public sealed class DailyTaskDto
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public int BacklogItemId { get; set; }
    public int AssigneeId { get; set; }
    public string Status { get; set; } = "Incomplete";
    public string? Blocker { get; set; }
    public string? WorkDate { get; set; }
    public string? CompletedAt { get; set; }
    public string? DailyNote { get; set; }
    public string? CreatedAt { get; set; }
    public string? UpdatedAt { get; set; }

    public string ItemWbRef { get; set; } = "";
    public string ItemTitle { get; set; } = "";
    public string? ItemStatus { get; set; }
    public int? ProjectId { get; set; }
    public string ProjectName { get; set; } = "Unassigned project";
    public string? ProjectCode { get; set; }
    public string? ProjectColor { get; set; }
    public string? AssigneeName { get; set; }
    public string? AssigneeRole { get; set; }
    public string? AssigneeColor { get; set; }
}

public sealed class ShippedItemDto
{
    public int Id { get; set; }
    public string WbRef { get; set; } = "";
    public string Title { get; set; } = "";
    public string? Status { get; set; }
    public int StoryPoints { get; set; }
    public string? ActualDate { get; set; }
    public int? ProjectId { get; set; }
    public string ProjectName { get; set; } = "Unassigned project";
    public string? ProjectCode { get; set; }
    public string? ProjectColor { get; set; }
}

public sealed class WeeklyInsightDto
{
    public string From { get; set; } = "";
    public string To { get; set; } = "";
    public List<DailyTaskDto> Tasks { get; set; } = new();
    public List<ShippedItemDto> ShippedItems { get; set; } = new();
    /// <summary>Projects, so the public report needs no extra call for names and colours.</summary>
    public List<ProjectDto> Projects { get; set; } = new();
    /// <summary>Weekly Presenter entries, which are the videos the dashboard plays.</summary>
    public List<PresentationDto> Presentations { get; set; } = new();
}

public sealed class TaskSummaryDto
{
    public int Total { get; set; }
    public int Complete { get; set; }
    public int Incomplete { get; set; }
    public int Blocked { get; set; }
}

/// <summary>One person presenting one project in one week, with the recording.</summary>
public sealed class PresentationDto
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public int? PresenterId { get; set; }
    /// <summary>Monday of the week presented, yyyy-MM-dd.</summary>
    public string? WeekStart { get; set; }
    public string? Title { get; set; }
    public string? Description { get; set; }
    public string Url { get; set; } = "";
    /// <summary>The 11-character YouTube id, so the client never parses URLs.</summary>
    public string? VideoId { get; set; }
    public int SortOrder { get; set; }
    public string? CreatedAt { get; set; }
    public string? UpdatedAt { get; set; }

    public string? ProjectName { get; set; }
    public string? ProjectCode { get; set; }
    public string? ProjectColor { get; set; }
    public string? PresenterName { get; set; }
}

public sealed class PresentationCreate
{
    public int ProjectId { get; set; }
    public int? PresenterId { get; set; }
    public string? WeekStart { get; set; }
    public string? Title { get; set; }
    public string? Description { get; set; }
    public string? Url { get; set; }
    public int? SortOrder { get; set; }
}

/// <summary>
/// Every field optional: null means "leave alone". Clearing a description is
/// done by sending an empty string, not null.
/// </summary>
public sealed class PresentationUpdate
{
    public int? ProjectId { get; set; }
    public int? PresenterId { get; set; }
    public string? WeekStart { get; set; }
    public string? Title { get; set; }
    public string? Description { get; set; }
    public string? Url { get; set; }
    public int? SortOrder { get; set; }
}

/// <summary>
/// One owner comment on a recording. <see cref="Replies"/> carries the
/// presenter's answers; it is always empty on a reply, because the thread is
/// one level deep.
/// </summary>
public sealed class PresentationCommentDto
{
    public int Id { get; set; }
    public int PresentationId { get; set; }
    public int? ParentId { get; set; }
    public int? AuthorId { get; set; }
    public string Body { get; set; } = "";
    /// <summary>Whole seconds into the recording, or null for a general note.</summary>
    public int? AtSeconds { get; set; }
    /// <summary>'App' or 'Telegram' — what the dashboard labels "via Telegram".</summary>
    public string Source { get; set; } = "App";
    /// <summary>'Pending' | 'Sent' | 'Replied' | 'Failed'.</summary>
    public string DeliveryStatus { get; set; } = "Pending";
    public string? SentAt { get; set; }
    public string? CreatedAt { get; set; }
    public string? UpdatedAt { get; set; }

    public string? AuthorName { get; set; }
    public string? AuthorRole { get; set; }

    /// <summary>Who a reply answers, when that is another reply rather than the note itself.</summary>
    public string? ReplyToName { get; set; }

    public List<PresentationCommentDto> Replies { get; set; } = new();
}

/// <summary>Note totals for one recording, for the dashboard's project chips.</summary>
public sealed class PresentationCommentCountDto
{
    public int PresentationId { get; set; }
    public int Total { get; set; }
    /// <summary>Top-level notes the presenter has not answered yet.</summary>
    public int Unanswered { get; set; }
}

public sealed class PresentationCommentCreate
{
    public string? Body { get; set; }
    public int? AtSeconds { get; set; }
    /// <summary>Set to answer an existing note; omitted for a new one.</summary>
    public int? ParentId { get; set; }
}

/// <summary>
/// Every field optional: null means "leave alone". Body is the author's to
/// change; DeliveryStatus belongs to whatever carries the note to Telegram.
/// </summary>
public sealed class PresentationCommentUpdate
{
    public string? Body { get; set; }
    public int? AtSeconds { get; set; }
    public string? DeliveryStatus { get; set; }
}

/// <summary>One Q&A pair filed with a recording.</summary>
public sealed class PresentationQaDto
{
    public int Id { get; set; }
    public int PresentationId { get; set; }
    public string Question { get; set; } = "";
    /// <summary>Null while the presenter has posed the question but not answered it.</summary>
    public string? Answer { get; set; }
    /// <summary>Who last answered. Null when unknown, as for an answer read from YouTube.</summary>
    public string? AnsweredBy { get; set; }
    public int SortOrder { get; set; }
    public string? CreatedAt { get; set; }
    public string? UpdatedAt { get; set; }
}

public sealed class PresentationQaItem
{
    public string? Question { get; set; }
    public string? Answer { get; set; }
}

/// <summary>
/// The whole Q&A list for a recording. The save replaces what is stored, so
/// an omitted row is a deleted row and the order here is the order shown.
/// </summary>
/// <summary>Q&A totals for one recording, for the dashboard's project chips.</summary>
public sealed class PresentationQaCountDto
{
    public int PresentationId { get; set; }
    public int Total { get; set; }
    /// <summary>Questions with no answer filed yet.</summary>
    public int Unanswered { get; set; }
}

/// <summary>Answering one question from the dashboard. Empty reopens it.</summary>
public sealed class PresentationQaAnswer
{
    public string? Answer { get; set; }
}

public sealed class PresentationQaReplace
{
    public List<PresentationQaItem>? Items { get; set; }
}

public sealed class SupportDto
{
    public int Id { get; set; }
    public int SourceTaskId { get; set; }
    public int RequesterId { get; set; }
    public int TargetMemberId { get; set; }
    public string Message { get; set; } = "";
    public string Status { get; set; } = "WAITING";
    public string? CreatedAt { get; set; }
    public string? ResolvedAt { get; set; }
    public string TaskTitle { get; set; } = "";
    public string? TaskBlocker { get; set; }
    public int BacklogItemId { get; set; }
    public string ItemWbRef { get; set; } = "";
    public string ItemTitle { get; set; } = "";
    public string? ProjectName { get; set; }
    public string? ProjectCode { get; set; }
    public string? RequesterName { get; set; }
    public string? TargetMemberName { get; set; }
}

public sealed class SupportCreate
{
    public string? Message { get; set; }
    public int? TargetMemberId { get; set; }
    public int? RequesterId { get; set; }
}

public sealed class SupportUpdate
{
    public string? Status { get; set; }
}

public sealed class CommentCreate
{
    public string? Text { get; set; }
    public int? ActorId { get; set; }
}
