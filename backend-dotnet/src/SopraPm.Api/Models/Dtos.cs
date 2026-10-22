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
