using Hunter.Api.Data;
using Hunter.Core;
using Hunter.Core.Progress;
using Microsoft.EntityFrameworkCore;

namespace Hunter.Api.Services;

/// <summary>
/// Vojska senki (faza 3, stavka 12): savladana poglavlja postaju senke (ShadowRules). Kartice senki ostaju u redu arene
/// kao i ostale; ovde se vidi rang i snaga svake senke i koja poglavlja su spremna za izvlačenje.
/// </summary>
public sealed class ShadowService(HunterDb db, PackCatalog catalog, ArenaService arena, TimeProvider clock, TimeZoneInfo zone)
{
    private DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).DateTime);

    private sealed record ChapterFacts(string ChapterId, string Title, List<ArenaService.DeckCard> Cards,
        List<IEnumerable<CardRatingEvent>> Histories, int? Best, bool ExerciseDone);

    private async Task<(ArenaService.Deck Deck, List<ChapterFacts> Chapters, Dictionary<string, DateOnly> Active)?> LoadAsync(CancellationToken ct)
    {
        if (await arena.DeckAsync(ct) is not { } deck) return null;
        var histories = await arena.HistoriesAsync(deck.PackId, ct);
        var best = await db.TestAttempts.AsNoTracking().Where(a => a.PackId == deck.PackId)
            .GroupBy(a => a.ChapterId).Select(g => new { g.Key, Best = g.Max(a => a.Percent) }).ToDictionaryAsync(x => x.Key, x => x.Best, ct);
        var exercises = (await db.StepCompletions.AsNoTracking().Where(s => s.PackId == deck.PackId && s.Step == "Exercise")
            .Select(s => s.ChapterId).ToListAsync(ct)).ToHashSet();
        var titles = (await catalog.GetAsync(deck.PackId, ct))!.Chapters.ToDictionary(c => c.Id, c => c.Title);   // naslovi na jeziku zahteva

        var chapters = deck.Cards.GroupBy(c => c.ChapterId).Select(g => new ChapterFacts(g.Key, titles.GetValueOrDefault(g.Key, g.Key),
                g.ToList(), g.Select(c => (IEnumerable<CardRatingEvent>)histories.GetValueOrDefault(c.Key, [])).ToList(),
                best.TryGetValue(g.Key, out var b) ? b : null, exercises.Contains(g.Key)))
            .ToList();
        return (deck, chapters, await arena.ActiveShadowsAsync(deck.PackId, ct));
    }

    private ShadowView View(ChapterFacts c, DateOnly extractedOn)
    {
        var strength = ShadowRules.Strength(c.Histories, Today);
        var intervals = c.Cards.Select(card => card.State?.IntervalDays ?? 0);
        return new ShadowView(c.ChapterId, c.Title, ShadowRules.Rank(intervals), strength, ShadowRules.IsWeak(strength), c.Cards.Count,
            c.Cards.Count(card => card.State is not null && card.State.DueOn <= Today), extractedOn);
    }

    public async Task<ShadowArmyView?> GetAsync(CancellationToken ct)
    {
        if (await LoadAsync(ct) is not { } loaded) return null;
        var (_, chapters, active) = loaded;
        var shadows = chapters.Where(c => active.ContainsKey(c.ChapterId)).Select(c => View(c, active[c.ChapterId])).ToList();
        // Kandidati: spremni prvi, pa najbliži uslovu (najviše kartica na 7+ dana); najviše 12, da lista ostane pregledna.
        var candidates = chapters.Where(c => !active.ContainsKey(c.ChapterId))
            .Select(c => new ShadowCandidateView(c.ChapterId, c.Title, c.Best, c.ExerciseDone,
                c.Histories.Count(h => ShadowRules.EverReached(h, ReviewRules.ReadyIntervalDays)), c.Cards.Count,
                ShadowRules.IsReady(c.Best, c.ExerciseDone, c.Histories)))
            .OrderByDescending(c => c.Ready).ThenByDescending(c => c.CardsReady * 100 / c.Cards + (c.BestPercent ?? 0) / 10)
            .Take(12).ToList();
        var average = shadows.Count == 0 ? 0 : (int)Math.Round(shadows.Average(s => s.Strength), MidpointRounding.AwayFromZero);
        return new ShadowArmyView(shadows, candidates, average, shadows.Sum(s => s.DueToday));
    }

    public async Task<(ShadowView? Shadow, string? Error)> ExtractAsync(string chapterId, CancellationToken ct)
    {
        if (await LoadAsync(ct) is not { } loaded) return (null, Lang.Tr("Nema aktivnog paketa.", "There is no active pack."));
        var (deck, chapters, active) = loaded;
        if (active.ContainsKey(chapterId)) return (null, Lang.Tr("Ovo poglavlje je već senka.", "This chapter is already a shadow."));
        if (chapters.FirstOrDefault(c => c.ChapterId == chapterId) is not { } chapter) return (null, Lang.Tr("Poglavlje nema kartice, pa ne može postati senka.", "This chapter has no cards, so it can't become a shadow."));
        if (!ShadowRules.IsReady(chapter.Best, chapter.ExerciseDone, chapter.Histories))
            return (null, Lang.Tr("Poglavlje još nije spremno: test bar 90%, vežba i sve kartice bar jednom na 7 dana.", "This chapter isn't ready yet: it needs a test score of at least 90%, the exercise, and every card at a 7-day interval at least once."));

        var now = clock.GetUtcNow();
        db.Shadows.Add(new Shadow { PackId = deck.PackId, ChapterId = chapterId, ExtractedOn = Today, ExtractedAt = now });
        await db.SaveChangesAsync(ct);
        return (View(chapter, Today), null);
    }
}
