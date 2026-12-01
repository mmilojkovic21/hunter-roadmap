using Hunter.Api.Data;
using Hunter.Core.Packs;
using Hunter.Core.Progress;
using Microsoft.EntityFrameworkCore;

namespace Hunter.Api.Services;

/// <summary>
/// Intervju arena (faza 3): kartice „Pitanja sa intervjua” iz aktivnog paketa, ponavljanje po ReviewRules.
/// Oblast kartice je statistika regiona kome poglavlje pripada, pa arena radi za svaki paket.
/// </summary>
/// <remarks>Ne zavisi od ProgressService: ProgressService koristi arenu za dnevni zadatak, a XP za ocenu dodeljuje endpoint.</remarks>
public sealed class ArenaService(HunterDb db, PackCatalog catalog, TimeProvider clock, TimeZoneInfo zone)
{
    private sealed record Card(string Key, ChapterFile Chapter, StatDef Area, CardDef Def);
    private sealed record Data(string PackId, List<Card> Cards, IReadOnlyList<StatDef> Stats, LoadedPack Loaded);

    /// <summary>Kartica sa trenutnim stanjem (null = nikad ocenjena), za simulaciju intervjua.</summary>
    public sealed record DeckCard(string Key, string ChapterId, StatDef Area, string Question, string Answer, CardState? State);

    /// <summary>Sve što simulacija bira: kartice, spremnost po oblasti i zadaci na tabli iz aktivnog paketa.</summary>
    public sealed record Deck(string PackId, IReadOnlyList<DeckCard> Cards, IReadOnlyDictionary<string, int> Readiness,
        IReadOnlyList<StatDef> Stats, IReadOnlyList<BoardTaskDef> Board);

    private DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).DateTime);

    /// <summary>Sve kartice aktivnog paketa, redom paketa; null kad nema aktivnog paketa.</summary>
    private async Task<Data?> CardsAsync(CancellationToken ct)
    {
        if ((await db.MySettingsAsync(ct)).ActivePackId is not { } packId || await catalog.GetAsync(packId, ct) is not { } loaded) return null;
        var stats = loaded.Pack.Stats.ToDictionary(s => s.Key);
        var chapters = loaded.Chapters.ToDictionary(c => c.Id);
        var cards = new List<Card>();
        var seen = new HashSet<string>();
        foreach (var region in loaded.Pack.Regions)
        foreach (var level in region.Levels)
        foreach (var id in level.Chapters)
        {
            var chapter = chapters[id];
            foreach (var def in chapter.Cards ?? [])
            {
                var key = ReviewRules.CardKey(chapter.Id, def.Q);
                if (seen.Add(key)) cards.Add(new Card(key, chapter, stats[region.Stat], def));   // isto pitanje dvaput u poglavlju = jedna kartica
            }
        }
        return new Data(packId, cards, loaded.Pack.Stats, loaded);
    }

    /// <summary>Poglavlje iz ključa kartice ("{poglavlje}:{heš}").</summary>
    public static string ChapterOf(string cardKey) => cardKey[..cardKey.LastIndexOf(':')];

    /// <summary>Aktivne senke paketa: poglavlje → dan izvlačenja (od njega kartice idu po lestvici senke).</summary>
    public async Task<Dictionary<string, DateOnly>> ActiveShadowsAsync(string packId, CancellationToken ct) =>
        await db.Shadows.AsNoTracking().Where(s => s.PackId == packId && s.DissolvedAt == null)
            .ToDictionaryAsync(s => s.ChapterId, s => s.ExtractedOn, ct);

    /// <summary>Istorija ocena po kartici, hronološki.</summary>
    public async Task<Dictionary<string, List<CardRatingEvent>>> HistoriesAsync(string packId, CancellationToken ct)
    {
        var ratings = await db.CardRatings.AsNoTracking().Where(r => r.PackId == packId)
            .OrderBy(r => r.RatedAt).Select(r => new { r.CardKey, r.Day, r.Rating }).ToListAsync(ct);
        return ratings.GroupBy(r => r.CardKey).ToDictionary(g => g.Key, g => g.Select(r => new CardRatingEvent(r.Day, r.Rating)).ToList());
    }

    private async Task<Dictionary<string, CardState?>> StatesAsync(string packId, CancellationToken ct)
    {
        var shadows = await ActiveShadowsAsync(packId, ct);
        return (await HistoriesAsync(packId, ct)).ToDictionary(kv => kv.Key,
            kv => ShadowRules.Replay(kv.Value, shadows.TryGetValue(ChapterOf(kv.Key), out var since) ? since : null));
    }

    public async Task<ArenaView?> GetAsync(string? area, CancellationToken ct)
    {
        if (await CardsAsync(ct) is not { } data) return null;
        var (packId, cards, stats, _) = data;
        var states = await StatesAsync(packId, ct);
        var today = Today;
        // Ista kartica može da se oceni više puta u danu (npr. „Nisam znao”, pa ponovo): broje se kartice, ne ocene.
        var ratedToday = await db.CardRatings.AsNoTracking().Where(r => r.PackId == packId && r.Day == today)
            .Select(r => r.CardKey).Distinct().CountAsync(ct);
        var firstRatedToday = await FirstRatedOnAsync(packId, today, ct);

        CardState? StateOf(Card c) => states.GetValueOrDefault(c.Key);
        var areas = stats.Select(s =>
        {
            var inArea = cards.Where(c => c.Area.Key == s.Key).ToList();
            var areaStates = inArea.Select(StateOf).ToList();
            return new ArenaAreaView(s.Key, s.Name, s.Color, inArea.Count, areaStates.Count(x => x is { IntervalDays: >= ReviewRules.ReadyIntervalDays }),
                ReviewRules.ReadinessPercent(areaStates), areaStates.Count(x => x is not null && x.DueOn <= today));
        }).Where(a => a.Cards > 0).ToList();

        var pool = area is null ? cards : cards.Where(c => c.Area.Key == area).ToList();
        // Limit novih je dnevni za ceo paket, ne po oblasti: promena filtera ne sme da otvori još 10 novih.
        var queue = ReviewRules.BuildQueue(pool.Select(c => new ReviewCard(c.Key, StateOf(c))), today, firstRatedToday);
        var byKey = pool.ToDictionary(c => c.Key);
        var view = queue.All.Select(k => byKey[k]).Select(c => new ArenaCardView(c.Key, c.Chapter.Id, c.Chapter.Title, c.Area.Key,
            c.Def.Q, c.Def.A, StateOf(c) is null, StateOf(c)?.IntervalDays)).ToList();

        return new ArenaView(area, view, queue.Due.Count, queue.New.Count, ratedToday, areas);
    }

    public async Task<Deck?> DeckAsync(CancellationToken ct)
    {
        if (await CardsAsync(ct) is not { } data) return null;
        var states = await StatesAsync(data.PackId, ct);
        var cards = data.Cards.Select(c => new DeckCard(c.Key, c.Chapter.Id, c.Area, c.Def.Q, c.Def.A, states.GetValueOrDefault(c.Key))).ToList();
        var readiness = cards.GroupBy(c => c.Area.Key).ToDictionary(g => g.Key, g => ReviewRules.ReadinessPercent(g.Select(c => c.State)));
        var board = data.Loaded.Chapters.SelectMany(c => c.BoardTasks ?? []).ToList();
        return new Deck(data.PackId, cards, readiness, data.Stats, board);
    }

    /// <summary>Kartice čija je prva ocena bila tog dana (one više nisu „nove”, pa se oduzimaju od dnevnog limita).</summary>
    private Task<int> FirstRatedOnAsync(string packId, DateOnly day, CancellationToken ct) =>
        db.CardRatings.AsNoTracking().Where(r => r.PackId == packId)
            .GroupBy(r => r.CardKey).Where(g => g.Min(r => r.Day) == day).CountAsync(ct);

    /// <summary>Koliko kartica je danas u redu za ceo paket (za zadatak „Ponovi N kartica” u dnevnom zadatku).</summary>
    public async Task<int> TodaysQueueCountAsync(CancellationToken ct)
    {
        if (await CardsAsync(ct) is not { } data) return 0;
        var states = await StatesAsync(data.PackId, ct);
        var queue = ReviewRules.BuildQueue(data.Cards.Select(c => new ReviewCard(c.Key, states.GetValueOrDefault(c.Key))), Today,
            await FirstRatedOnAsync(data.PackId, Today, ct));
        return queue.Due.Count + queue.New.Count;
    }

    /// <summary>Različite kartice ocenjene tog dana (za zadatak arene u dnevnom zadatku).</summary>
    public Task<int> RatedOnAsync(string packId, DateOnly day, CancellationToken ct) =>
        db.CardRatings.AsNoTracking().Where(r => r.PackId == packId && r.Day == day).Select(r => r.CardKey).Distinct().CountAsync(ct);

    /// <summary>Ocena i šta je potrebno za XP: poglavlje kartice i da li je ovo prva ocena te kartice danas.</summary>
    /// <param name="ShadowDissolved">Ova ocena je spustila senku poglavlja na 0%, pa je raspuštena.</param>
    public sealed record Rated(string Key, string ChapterId, int IntervalDays, DateOnly DueOn, bool FirstToday, bool ShadowDissolved);

    /// <summary>Upisuje ocenu (događaj) i vraća novo stanje; null kad kartica ne postoji u aktivnom paketu.</summary>
    public async Task<Rated?> RateAsync(string key, CardRating rating, CancellationToken ct)
    {
        if (await CardsAsync(ct) is not { } data || data.Cards.FirstOrDefault(c => c.Key == key) is not { } card) return null;
        var packId = data.PackId;
        var today = Today;
        var firstToday = !await db.CardRatings.AnyAsync(r => r.PackId == packId && r.CardKey == key && r.Day == today, ct);
        db.CardRatings.Add(new CardRatingEntry { PackId = packId, CardKey = key, Rating = rating, Day = today, RatedAt = clock.GetUtcNow() });
        await db.SaveChangesAsync(ct);

        var histories = await HistoriesAsync(packId, ct);
        var shadow = await db.Shadows.FirstOrDefaultAsync(s => s.PackId == packId && s.ChapterId == card.Chapter.Id && s.DissolvedAt == null, ct);
        var state = ShadowRules.Replay(histories[key], shadow?.ExtractedOn)!;

        // Senka se raspušta kad nijedna njena kartica nije izdržala poslednjih 60 dana (ShadowRules.Dissolves).
        var dissolved = false;
        if (shadow is not null)
        {
            var cardHistories = data.Cards.Where(c => c.Chapter.Id == card.Chapter.Id)
                .Select(c => (IEnumerable<CardRatingEvent>)histories.GetValueOrDefault(c.Key, [])).ToList();
            if (ShadowRules.Dissolves(ShadowRules.Strength(cardHistories, today)))
            {
                shadow.DissolvedAt = clock.GetUtcNow();
                await db.SaveChangesAsync(ct);
                dissolved = true;
            }
        }
        return new Rated(key, card.Chapter.Id, state.IntervalDays, state.DueOn, firstToday, dissolved);
    }
}
