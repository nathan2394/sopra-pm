using System.Text.Json;
using System.Text.RegularExpressions;

namespace SopraPm.Api.Models;

/// <summary>A YouTube link attached to a project, with the id already extracted.</summary>
public sealed class ProjectVideoDto
{
    public string Url { get; set; } = "";
    public string? Title { get; set; }
    /// <summary>The 11-character YouTube id, so the client does not have to parse URLs.</summary>
    public string? VideoId { get; set; }
}

/// <summary>
/// Reads and writes dbo.Projects.Videos, which holds a JSON array of
/// {url, title}. Everything is tolerant: a malformed column must never take a
/// project page down, so a parse failure yields an empty list.
/// </summary>
public static class ProjectVideos
{
    // watch?v=ID · youtu.be/ID · /embed/ID · /shorts/ID · /live/ID, with any extra params.
    private static readonly Regex IdPattern = new(
        @"(?:youtu\.be/|v=|/embed/|/shorts/|/live/)([A-Za-z0-9_-]{11})",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
    };

    /// <summary>The YouTube id inside a URL, or null when it is not a YouTube link.</summary>
    public static string? ExtractId(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;
        var m = IdPattern.Match(url);
        if (m.Success) return m.Groups[1].Value;
        // A bare id pasted on its own is a reasonable thing for someone to do.
        var trimmed = url.Trim();
        return Regex.IsMatch(trimmed, @"^[A-Za-z0-9_-]{11}$") ? trimmed : null;
    }

    public static List<ProjectVideoDto> Parse(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return new List<ProjectVideoDto>();
        try
        {
            var list = JsonSerializer.Deserialize<List<ProjectVideoDto>>(stored, Json)
                       ?? new List<ProjectVideoDto>();
            foreach (var v in list) v.VideoId = ExtractId(v.Url);
            return list.Where(v => v.VideoId is not null).ToList();
        }
        catch (JsonException)
        {
            return new List<ProjectVideoDto>();
        }
    }

    /// <summary>
    /// Serialises for storage, keeping only links we can actually embed and
    /// dropping duplicates so the same demo cannot be added twice.
    /// </summary>
    public static string? Serialize(IEnumerable<ProjectVideoDto>? videos)
    {
        if (videos is null) return null;
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var clean = new List<ProjectVideoDto>();
        foreach (var v in videos)
        {
            var id = ExtractId(v.Url);
            if (id is null || !seen.Add(id)) continue;
            clean.Add(new ProjectVideoDto
            {
                Url = v.Url.Trim(),
                Title = string.IsNullOrWhiteSpace(v.Title) ? null : v.Title.Trim(),
                VideoId = id,
            });
        }
        return clean.Count == 0 ? null : JsonSerializer.Serialize(clean, Json);
    }
}
