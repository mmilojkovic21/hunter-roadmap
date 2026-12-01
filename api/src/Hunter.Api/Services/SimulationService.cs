using Hunter.Api.Data;
using Hunter.Core.Packs;
using Hunter.Core.Progress;
using Microsoft.EntityFrameworkCore;

namespace Hunter.Api.Services;

/// <summary>
/// Simulacija intervjua (faza 3, stavka 9): 10 kartica iz svih oblasti (prednost slabijim, SimulationRules),
/// jedan zadatak na tabli i jedna STAR priča, sa samoocenjivanjem. Izveštaj po oblastima ostaje sačuvan.
/// </summary>
public sealed class SimulationService(HunterDb db, ArenaService arena, TimeProvider clock)
{
    public enum FinishError { None, NotFound, AlreadyFinished, WrongCount }

    public async Task<SimulationView?> StartAsync(CancellationToken ct)
    {
        if (await arena.DeckAsync(ct) is not { Cards.Count: > 0 } deck) return null;
        var keys = SimulationRules.PickCards(deck.Cards.Select(c => new SimCandidate(c.Key, c.Area.Key, c.State?.IntervalDays)),
            deck.Readiness, Random.Shared);
        var byKey = deck.Cards.ToDictionary(c => c.Key);
        var board = deck.Board.Count > 0 ? deck.Board[Random.Shared.Next(deck.Board.Count)] : null;
        var stories = await db.StarStories.AsNoTracking().ToListAsync(ct);
        var story = stories.Count > 0 ? stories[Random.Shared.Next(stories.Count)] : null;

        var sim = new Simulation
        {
            PackId = deck.PackId, StartedAt = clock.GetUtcNow(), CardKeys = keys.ToArray(),
            CardAreas = keys.Select(k => byKey[k].Area.Key).ToArray(), BoardTitle = board?.Title, StoryId = story?.Id,
        };
        db.Simulations.Add(sim);
        await db.SaveChangesAsync(ct);

        var cards = keys.Select(k => byKey[k]).Select(c => new SimulationCardView(c.Key, c.Area.Key, c.Area.Name, c.ChapterId, c.Question, c.Answer)).ToList();
        var storyView = story is null ? null
            : new StarStoryView(story.Id, story.Title, story.Situation, story.Task, story.Action, story.Result, story.UpdatedAt);
        return new SimulationView(sim.Id, sim.StartedAt, sim.StartedAt.AddMinutes(SimulationRules.Minutes), cards, board, storyView);
    }

    public async Task<(SimulationReport? Report, FinishError Error)> FinishAsync(long id, FinishSimulationRequest body, CancellationToken ct)
    {
        if (await db.Simulations.FirstOrDefaultAsync(s => s.Id == id, ct) is not { } sim) return (null, FinishError.NotFound);
        if (sim.FinishedAt is not null) return (null, FinishError.AlreadyFinished);
        if (body.Cards is null || body.Cards.Count != sim.CardKeys.Length) return (null, FinishError.WrongCount);

        sim.Ratings = body.Cards.Select(r => r.ToString()).ToArray();
        sim.BoardRating = sim.BoardTitle is null ? null : body.Board?.ToString();
        sim.StoryRating = sim.StoryId is null ? null : body.Story?.ToString();
        sim.FinishedAt = clock.GetUtcNow();
        sim.Overall = SimulationRules.Score(sim.CardAreas.Zip(body.Cards)).Overall;
        await db.SaveChangesAsync(ct);
        return (await ReportAsync(sim, ct), FinishError.None);
    }

    /// <summary>Završene simulacije, najnovije prve (napredak kroz vreme).</summary>
    public async Task<IReadOnlyList<SimulationReport>> HistoryAsync(CancellationToken ct)
    {
        var sims = await db.Simulations.AsNoTracking().Where(s => s.FinishedAt != null)
            .OrderByDescending(s => s.FinishedAt).Take(20).ToListAsync(ct);
        var result = new List<SimulationReport>();
        foreach (var s in sims) result.Add(await ReportAsync(s, ct));
        return result;
    }

    private async Task<SimulationReport> ReportAsync(Simulation s, CancellationToken ct)
    {
        // Nazivi oblasti iz aktivnog paketa; oblast koje više nema ostaje pod ključem.
        var names = (await arena.DeckAsync(ct))?.Stats.ToDictionary(x => x.Key, x => x.Name) ?? [];
        var (areas, overall) = SimulationRules.Score(s.CardAreas.Zip(s.Ratings.Select(Enum.Parse<CardRating>)));
        return new SimulationReport(s.Id, s.StartedAt, s.FinishedAt!.Value,
            (int)Math.Max(1, Math.Round((s.FinishedAt.Value - s.StartedAt).TotalMinutes)), overall,
            areas.Select(a => new SimulationAreaView(a.Area, names.GetValueOrDefault(a.Area, a.Area), a.Cards, a.Percent)).ToList(),
            Parse(s.BoardRating), Parse(s.StoryRating));
    }

    private static CardRating? Parse(string? value) => value is null ? null : Enum.Parse<CardRating>(value);
}
