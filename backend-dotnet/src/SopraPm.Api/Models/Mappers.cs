using SopraPm.Api.Data;
using SopraPm.Api.Endpoints;
using static SopraPm.Api.Data.RowHelpers;

namespace SopraPm.Api.Models;

/// <summary>DB row (PascalCase columns) -> API DTO (snake_case JSON).</summary>
public static class Mappers
{
    public static TeamMemberDto ToDto(this TeamMemberRow r) => new()
    {
        Id = r.Id,
        Name = r.Name,
        Role = r.Role,
        Email = r.Email,
        Areas = CsvSplit(r.Areas),
        Rules = r.Rules,
        CapacitySp = r.CapacitySp,
        AvatarColor = r.AvatarColor,
        CreatedAt = Iso(r.CreatedAt),
    };

    public static SprintDto ToDto(this SprintRow r) => new()
    {
        Id = r.Id,
        SprintNumber = r.SprintNumber,
        Name = r.Name,
        Quarter = r.Quarter,
        StartDate = IsoDate(r.StartDate)!,
        EndDate = IsoDate(r.EndDate)!,
        Goal = r.Goal,
        Status = r.Status,
        CapacitySp = r.CapacitySp,
        CreatedAt = Iso(r.CreatedAt),
    };

    public static ProjectDto ToDto(this ProjectRow r) => new()
    {
        Id = r.Id,
        Name = r.Name,
        Code = r.Code,
        Description = r.Description,
        System = r.System,
        OwnerId = r.OwnerId,
        Color = r.Color,
        Status = r.Status,
        StartDate = IsoDate(r.StartDate),
        TargetDate = IsoDate(r.TargetDate),
        Videos = ProjectVideos.Parse(r.Videos),
        MemberIds = CsvSplit(r.MemberIds).Select(x => int.Parse(x)).ToList(),
        CreatedAt = Iso(r.CreatedAt),
    };

    public static BacklogItemDto ToDto(this BacklogItemRow r) => new()
    {
        Id = r.Id,
        WbRef = r.WbRef,
        Title = r.Title,
        System = r.System,
        Priority = r.Priority,
        Quarter = r.Quarter,
        ProjectId = r.ProjectId,
        Phase = r.Phase,
        SprintId = r.SprintId,
        DevAssigneeId = r.DevAssigneeId,
        QaAssigneeId = r.QaAssigneeId,
        UiuxAssigneeId = r.UiuxAssigneeId,
        DataEngAssigneeId = r.DataEngAssigneeId,
        StoryPoints = r.StoryPoints,
        TargetDate = IsoDate(r.TargetDate),
        ActualDate = IsoDate(r.ActualDate),
        PercentDone = r.PercentDone,
        Status = r.Status,
        Notes = r.Notes,
        Url = r.Url,
        PhaseOrder = r.PhaseOrder,
        ReleaseCode = r.ReleaseCode,
        DeploymentEnvironment = r.DeploymentEnvironment,
        DeploymentStatus = r.DeploymentStatus,
        DeploymentDate = Iso(r.DeploymentDate),
        AttachmentCount = r.AttachmentCount,
        TaskSummary = new TaskSummaryDto
        {
            Total = r.TaskTotal,
            Complete = r.TaskComplete,
            Incomplete = r.TaskTotal - r.TaskComplete,
            Blocked = r.TaskBlocked,
        },
        CreatedAt = Iso(r.CreatedAt),
        UpdatedAt = Iso(r.UpdatedAt),
    };

    public static QaPeriodDto ToDto(this QaPeriodRow r) => new()
    {
        Id = r.Id,
        ProjectId = r.ProjectId,
        ProjectName = r.ProjectName,
        ProjectCode = r.ProjectCode,
        ProjectColor = r.ProjectColor,
        Environment = r.Environment,
        Name = r.Name,
        StartDate = IsoDate(r.StartDate)!,
        EndDate = IsoDate(r.EndDate),
        Status = r.Status,
        ClosedAt = Iso(r.ClosedAt),
        FindingCount = r.FindingCount,
        OpenCount = r.OpenCount,
        CriticalCount = r.CriticalCount,
    };

    public static QaFindingDto ToDto(this QaFindingRow r) => new()
    {
        Id = r.Id,
        BugRef = r.BugRef,
        ProjectId = r.ProjectId,
        ProjectName = r.ProjectName,
        ProjectCode = r.ProjectCode,
        ProjectColor = r.ProjectColor,
        SprintId = r.SprintId,
        QaPeriodId = r.QaPeriodId,
        SprintName = r.SprintName,
        BacklogItemId = r.BacklogItemId,
        ItemWbRef = r.ItemWbRef,
        Environment = r.Environment,
        Title = r.Title,
        Description = r.Description,
        StepsToReproduce = r.StepsToReproduce,
        ExpectedResult = r.ExpectedResult,
        ActualResult = r.ActualResult,
        Kategori = r.Kategori,
        Pengali = r.Pengali,
        Severity = r.Severity,
        Priority = r.Priority,
        Status = r.Status,
        QaControllerId = r.QaControllerId,
        QaControllerName = r.QaControllerName,
        ReportedById = r.ReportedById,
        ReportedByName = r.ReportedByName,
        ReportedByRole = r.ReportedByRole,
        RetestStatus = r.RetestStatus,
        RetestAt = Iso(r.RetestAt),
        RetestById = r.RetestById,
        RetestByName = r.RetestByName,
        RetestNote = r.RetestNote,
        CheckStatus = r.CheckStatus,
        CheckAt = Iso(r.CheckAt),
        CheckById = r.CheckById,
        CheckByName = r.CheckByName,
        CheckNote = r.CheckNote,
        AttachmentCount = r.AttachmentCount,
        AssignedToId = r.AssignedToId,
        AssignedToName = r.AssignedToName,
        FoundAt = Iso(r.FoundAt),
        TargetDate = IsoDate(r.TargetDate),
        ResolvedAt = Iso(r.ResolvedAt),
        CreatedAt = Iso(r.CreatedAt),
        UpdatedAt = Iso(r.UpdatedAt),
    };

    public static AttachmentDto ToDto(this AttachmentMetaRow r) => new()
    {
        Id = r.Id,
        ItemId = r.ItemId,
        Name = r.Name,
        ContentType = r.ContentType,
        Size = r.Size,
        CreatedBy = r.CreatedBy,
        CreatedAt = Iso(r.CreatedAt),
    };

    public static TaskDto ToDto(this TaskRow r) => new()
    {
        Id = r.Id,
        Title = r.Title,
        BacklogItemId = r.BacklogItemId,
        AssigneeId = r.AssigneeId,
        Status = TaskEndpoints.Normalize(r.Status),
        Blocker = r.Blocker,
        WorkDate = IsoDate(r.WorkDate),
        CompletedAt = Iso(r.CompletedAt),
        DailyNote = r.DailyNote,
        EstimatedHours = r.EstimatedHours,
        ActualHours = r.ActualHours,
        CreatedAt = Iso(r.CreatedAt),
        UpdatedAt = Iso(r.UpdatedAt),
    };

    public static DailyTaskDto ToDto(this DailyTaskRow r) => new()
    {
        Id = r.Id,
        Title = r.Title,
        BacklogItemId = r.BacklogItemId,
        AssigneeId = r.AssigneeId,
        Status = TaskEndpoints.Normalize(r.Status),
        Blocker = r.Blocker,
        WorkDate = IsoDate(r.WorkDate),
        CompletedAt = Iso(r.CompletedAt),
        DailyNote = r.DailyNote,
        CreatedAt = Iso(r.CreatedAt),
        UpdatedAt = Iso(r.UpdatedAt),
        ItemWbRef = r.ItemWbRef,
        ItemTitle = r.ItemTitle,
        ItemStatus = r.ItemStatus,
        ProjectId = r.ProjectId,
        // Items outside a project still need a bucket to group under.
        ProjectName = string.IsNullOrWhiteSpace(r.ProjectName) ? "Unassigned project" : r.ProjectName,
        ProjectCode = r.ProjectCode,
        ProjectColor = r.ProjectColor,
        AssigneeName = r.AssigneeName,
        AssigneeRole = r.AssigneeRole,
        AssigneeColor = r.AssigneeColor,
    };

    public static ShippedItemDto ToDto(this ShippedItemRow r) => new()
    {
        Id = r.Id,
        WbRef = r.WbRef,
        Title = r.Title,
        Status = r.Status,
        StoryPoints = r.StoryPoints,
        ActualDate = IsoDate(r.ActualDate),
        ProjectId = r.ProjectId,
        ProjectName = string.IsNullOrWhiteSpace(r.ProjectName) ? "Unassigned project" : r.ProjectName,
        ProjectCode = r.ProjectCode,
        ProjectColor = r.ProjectColor,
    };

    public static PresentationDto ToDto(this PresentationRow r) => new()
    {
        Id = r.Id,
        ProjectId = r.ProjectId,
        PresenterId = r.PresenterId,
        WeekStart = IsoDate(r.WeekStart),
        Title = r.Title,
        Description = r.Description,
        Url = r.VideoUrl,
        VideoId = r.VideoId,
        SortOrder = r.SortOrder,
        CreatedAt = Iso(r.CreatedAt),
        UpdatedAt = Iso(r.UpdatedAt),
        ProjectName = r.ProjectName,
        ProjectCode = r.ProjectCode,
        ProjectColor = r.ProjectColor,
        PresenterName = r.PresenterName,
    };

    public static PresentationCommentDto ToDto(this PresentationCommentRow r) => new()
    {
        Id = r.Id,
        PresentationId = r.PresentationId,
        ParentId = r.ParentId,
        AuthorId = r.AuthorId,
        Body = r.Body,
        AtSeconds = r.AtSeconds,
        Source = r.Source,
        DeliveryStatus = r.DeliveryStatus,
        SentAt = Iso(r.SentAt),
        CreatedAt = Iso(r.CreatedAt),
        UpdatedAt = Iso(r.UpdatedAt),
        AuthorName = r.AuthorName,
        AuthorRole = r.AuthorRole,
    };

    public static PresentationQaDto ToDto(this PresentationQaRow r) => new()
    {
        Id = r.Id,
        PresentationId = r.PresentationId,
        Question = r.Question,
        Answer = r.Answer,
        AnsweredBy = r.AnsweredBy,
        SortOrder = r.SortOrder,
        CreatedAt = Iso(r.CreatedAt),
        UpdatedAt = Iso(r.UpdatedAt),
    };

    public static SupportDto ToDto(this SupportRow r) => new()
    {
        Id = r.Id,
        SourceTaskId = r.SourceTaskId,
        RequesterId = r.RequesterId,
        TargetMemberId = r.TargetMemberId,
        Message = r.Message,
        Status = r.Status ?? "WAITING",
        CreatedAt = Iso(r.CreatedAt),
        ResolvedAt = Iso(r.ResolvedAt),
        TaskTitle = r.TaskTitle,
        TaskBlocker = r.TaskBlocker,
        BacklogItemId = r.BacklogItemId,
        ItemWbRef = r.ItemWbRef,
        ItemTitle = r.ItemTitle,
        ProjectName = r.ProjectName,
        ProjectCode = r.ProjectCode,
        RequesterName = r.RequesterName,
        TargetMemberName = r.TargetMemberName,
    };

    public static ActivityDto ToDto(this ActivityRow r) => new()
    {
        Id = r.Id,
        ItemId = r.ItemId,
        Kind = r.Kind,
        ActorId = r.ActorId,
        Text = r.Text,
        Field = r.Field,
        FromValue = r.FromValue,
        ToValue = r.ToValue,
        CreatedAt = Iso(r.CreatedAt),
    };
}
