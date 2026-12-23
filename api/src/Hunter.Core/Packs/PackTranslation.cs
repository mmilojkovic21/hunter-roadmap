namespace Hunter.Core.Packs;

/// <summary>
/// Optional translation of a pack's names ("translations": { "en": { ... } } in pack.json). Every part is optional and
/// anything missing keeps the original text. Lessons, questions and cards stay in the pack's own language.
/// </summary>
/// <param name="Stats">Stat key → name.</param>
/// <param name="Regions">Region code → title.</param>
/// <param name="Levels">Original level name → translated name (levels have no id).</param>
/// <param name="Chapters">Chapter id → title and subtitle.</param>
public sealed record PackTranslation(
    string? Title,
    string? Description,
    IReadOnlyDictionary<string, string>? Stats,
    IReadOnlyDictionary<string, string>? Regions,
    IReadOnlyDictionary<string, string>? Levels,
    IReadOnlyDictionary<string, ChapterTranslation>? Chapters);

public sealed record ChapterTranslation(string? Title, string? Subtitle);

public static class PackLocalizer
{
    /// <summary>
    /// The same pack with names in <paramref name="language"/>. Ids, codes, order and questions never change, so progress
    /// (stored by id, and for cards by a hash of the original question) is the same in every language.
    /// </summary>
    public static LoadedPack Localize(LoadedPack loaded, string language)
    {
        if (loaded.Pack.Translations?.GetValueOrDefault(language) is not { } t) return loaded;

        var pack = loaded.Pack with
        {
            Title = Pick(t.Title, loaded.Pack.Title),
            Description = Pick(t.Description, loaded.Pack.Description),
            Stats = loaded.Pack.Stats.Select(s => s with { Name = Pick(t.Stats?.GetValueOrDefault(s.Key), s.Name) }).ToList(),
            Regions = loaded.Pack.Regions.Select(r => r with
            {
                Title = Pick(t.Regions?.GetValueOrDefault(r.Code), r.Title),
                Levels = r.Levels.Select(l => l with { Name = Pick(t.Levels?.GetValueOrDefault(l.Name), l.Name) }).ToList(),
            }).ToList(),
        };
        var chapters = loaded.Chapters.Select(c => t.Chapters?.GetValueOrDefault(c.Id) is { } ct
            ? c with { Title = Pick(ct.Title, c.Title), Subtitle = string.IsNullOrWhiteSpace(ct.Subtitle) ? c.Subtitle : ct.Subtitle }
            : c).ToList();
        return new LoadedPack(pack, chapters);
    }

    private static string Pick(string? translated, string original) => string.IsNullOrWhiteSpace(translated) ? original : translated;
}
