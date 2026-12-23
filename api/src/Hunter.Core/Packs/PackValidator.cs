using System.Text.RegularExpressions;

namespace Hunter.Core.Packs;

/// <summary>
/// Rules a pack must meet. tools/build_content.py checks the same rules,
/// but they are checked again here because a pack can come from anyone (upload).
/// </summary>
public static partial class PackValidator
{
    public const string SupportedFormat = "hunter-pack/1";

    [GeneratedRegex("^[a-z0-9][a-z0-9-]{1,62}$")]
    private static partial Regex PackIdRegex();

    public static List<string> Validate(LoadedPack loaded)
    {
        var (pack, chapters) = (loaded.Pack, loaded.Chapters);
        var e = new List<string>();

        if (pack.Format != SupportedFormat) e.Add(Lang.Tr($"Nepodržan format '{pack.Format}', očekuje se '{SupportedFormat}'.", $"Unsupported format '{pack.Format}', expected '{SupportedFormat}'."));
        if (string.IsNullOrWhiteSpace(pack.Id) || !PackIdRegex().IsMatch(pack.Id))
            e.Add(Lang.Tr("id paketa: mala slova, cifre i crtice, 2–63 znaka (npr. 'cybersecurity-osnove').", "Pack id: lowercase letters, digits and hyphens, 2–63 characters (e.g. 'cybersecurity-basics')."));
        if (string.IsNullOrWhiteSpace(pack.Title)) e.Add(Lang.Tr("Paket nema naslov.", "The pack has no title."));
        if (pack.PassPct is < 1 or > 100) e.Add(Lang.Tr("passPct mora biti između 1 i 100.", "passPct must be between 1 and 100."));
        if (pack.Stats is null || pack.Stats.Count == 0) e.Add(Lang.Tr("Paket mora da definiše bar jednu statistiku.", "The pack must define at least one stat."));
        if (pack.Regions is null || pack.Regions.Count == 0) e.Add(Lang.Tr("Paket nema nijedan region.", "The pack has no regions."));
        if (e.Count > 0) return e;

        var statKeys = pack.Stats!.Select(s => s.Key).ToHashSet();
        var ids = new HashSet<string>();
        foreach (var c in chapters)
            if (string.IsNullOrWhiteSpace(c.Id) || !ids.Add(c.Id))
                e.Add(Lang.Tr($"Poglavlje bez id-a ili sa duplim id-em: '{c.Id}'.", $"Chapter with a missing or duplicate id: '{c.Id}'."));

        var referenced = new HashSet<string>();
        foreach (var r in pack.Regions!)
        {
            if (!statKeys.Contains(r.Stat)) e.Add(Lang.Tr($"Region {r.Code}: statistika '{r.Stat}' nije definisana.", $"Region {r.Code}: stat '{r.Stat}' is not defined."));
            foreach (var l in r.Levels)
            foreach (var id in l.Chapters)
            {
                if (!ids.Contains(id)) e.Add(Lang.Tr($"Region {r.Code}: poglavlje '{id}' ne postoji u chapters.json.", $"Region {r.Code}: chapter '{id}' is not in chapters.json."));
                if (!referenced.Add(id)) e.Add(Lang.Tr($"Poglavlje '{id}' je navedeno više puta u strukturi.", $"Chapter '{id}' is listed more than once in the structure."));
            }
        }
        foreach (var orphan in ids.Except(referenced))
            e.Add(Lang.Tr($"Poglavlje '{orphan}' nije ni u jednom regionu.", $"Chapter '{orphan}' is not in any region."));

        foreach (var c in chapters)
        {
            var hasContent = !string.IsNullOrWhiteSpace(c.LessonMarkdown) || !string.IsNullOrWhiteSpace(c.ExternalRef);
            if (!hasContent) e.Add(Lang.Tr($"Poglavlje {c.Id}: nema ni lekciju ni externalRef.", $"Chapter {c.Id}: has neither a lesson nor an externalRef."));

            var test = c.Test ?? [];
            for (var i = 0; i < test.Count; i++)
            {
                var q = test[i];
                if (q.Options is null || q.Options.Count < 2)
                    e.Add(Lang.Tr($"Poglavlje {c.Id}, pitanje {i + 1}: treba bar 2 opcije.", $"Chapter {c.Id}, question {i + 1}: needs at least 2 options."));
                else if (q.Correct < 0 || q.Correct >= q.Options.Count)
                    e.Add(Lang.Tr($"Poglavlje {c.Id}, pitanje {i + 1}: 'correct' pokazuje na nepostojeću opciju.", $"Chapter {c.Id}, question {i + 1}: 'correct' points to an option that doesn't exist."));
                if (string.IsNullOrWhiteSpace(q.Why))
                    e.Add(Lang.Tr($"Poglavlje {c.Id}, pitanje {i + 1}: nema objašnjenje.", $"Chapter {c.Id}, question {i + 1}: has no explanation."));
            }
            var board = c.BoardTasks ?? [];
            for (var i = 0; i < board.Count; i++)
            {
                var t = board[i];
                if (string.IsNullOrWhiteSpace(t.Title) || string.IsNullOrWhiteSpace(t.Prompt) || string.IsNullOrWhiteSpace(t.Solution) || string.IsNullOrWhiteSpace(t.Why))
                    e.Add(Lang.Tr($"Poglavlje {c.Id}, zadatak na tabli {i + 1}: treba naslov, zadatak, rešenje i objašnjenje.", $"Chapter {c.Id}, whiteboard task {i + 1}: needs a title, prompt, solution and explanation."));
                if (string.IsNullOrWhiteSpace(t.Kind) || t.Kind.Length > 20)
                    e.Add(Lang.Tr($"Poglavlje {c.Id}, zadatak na tabli {i + 1}: vrsta (npr. sql, algoritam) je obavezna, najviše 20 znakova.", $"Chapter {c.Id}, whiteboard task {i + 1}: the kind (e.g. sql, algorithm) is required, 20 characters at most."));
            }
            foreach (var s in c.Sources ?? [])
                if (!Uri.TryCreate(s.Url, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http"))
                    e.Add(Lang.Tr($"Poglavlje {c.Id}: izvor '{s.Title}' nema ispravan http(s) link.", $"Chapter {c.Id}: source '{s.Title}' has no valid http(s) link."));
        }
        return e;
    }
}
