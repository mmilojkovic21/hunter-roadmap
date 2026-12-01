namespace Hunter.Core.Progress;

/// <summary>A card that can go into a simulation: its area and current interval (null for a card never rated).</summary>
public sealed record SimCandidate(string Key, string Area, int? IntervalDays);

/// <summary>Score of one area in a finished simulation: 0–100 from the self-assessed ratings.</summary>
public sealed record AreaScore(string Area, int Cards, int Percent);

/// <summary>
/// Interview simulation (phase 3, item 9): 45 minutes, 10 cards from all areas, one whiteboard task and one STAR story,
/// all self-assessed. The server picks the cards so the weakest areas and cards come first.
/// </summary>
public static class SimulationRules
{
    public const int Minutes = 45;
    public const int Cards = 10;

    /// <summary>Self-assessment as points: knew 100, partly 50, did not know 0.</summary>
    public static int Points(CardRating rating) => rating switch
    {
        CardRating.Knew => 100,
        CardRating.Partial => 50,
        _ => 0,
    };

    /// <summary>
    /// Picks up to <see cref="Cards"/> cards. Areas take turns, weakest area first (lowest readiness), so every area
    /// is asked about, as in a real interview, and weak areas get more questions when there are fewer areas than cards.
    /// Within an area the weakest cards come first: never rated, then the shortest interval; ties are broken at random
    /// so two simulations in a row are not the same.
    /// </summary>
    /// <param name="readiness">Readiness percent per area (ReviewRules.ReadinessPercent).</param>
    public static IReadOnlyList<string> PickCards(IEnumerable<SimCandidate> candidates, IReadOnlyDictionary<string, int> readiness, Random random)
    {
        var queues = candidates
            .GroupBy(c => c.Area)
            .OrderBy(g => readiness.GetValueOrDefault(g.Key)).ThenBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => new Queue<string>(g.OrderBy(c => c.IntervalDays ?? -1).ThenBy(_ => random.Next()).Select(c => c.Key)))
            .ToList();

        var picked = new List<string>();
        while (picked.Count < Cards && queues.Any(q => q.Count > 0))
            foreach (var q in queues)
                if (picked.Count < Cards && q.TryDequeue(out var key)) picked.Add(key);
        return picked;
    }

    /// <summary>Score per area (in first-appearance order) and overall, from the ratings of the simulation's cards.</summary>
    public static (IReadOnlyList<AreaScore> Areas, int Overall) Score(IEnumerable<(string Area, CardRating Rating)> ratings)
    {
        var list = ratings.ToList();
        if (list.Count == 0) return ([], 0);
        var areas = list.GroupBy(r => r.Area)
            .Select(g => new AreaScore(g.Key, g.Count(), Average(g.Select(r => r.Rating))))
            .ToList();
        return (areas, Average(list.Select(r => r.Rating)));
    }

    private static int Average(IEnumerable<CardRating> ratings) =>
        (int)Math.Round(ratings.Average(r => (double)Points(r)), MidpointRounding.AwayFromZero);
}
