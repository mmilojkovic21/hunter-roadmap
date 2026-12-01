namespace Hunter.Core.Progress;

/// <summary>A region as the inventory sees it: whether all its chapters are cleared and whether its boss was beaten.</summary>
public sealed record RegionFact(string Code, string Title, bool AllChaptersCleared, bool BossDefeated);

/// <summary>
/// Inventory (phase 3, item 11): titles, badges and items. Like XP, nothing is stored as "owned": everything is
/// computed from events (days with XP, skipped penalties, region clears, item uses), so it can never drift from history.
/// </summary>
public static class InventoryRules
{
    /// <summary>A streak of this many days gives the title "Onaj koji ne odustaje" and one postponement token.</summary>
    public const int StreakDays = 7;

    /// <summary>At most this many postponement tokens can be held; one earned while holding the maximum is lost.</summary>
    public const int MaxTokens = 2;

    /// <summary>
    /// Runs of consecutive active days, oldest first. A skipped penalty breaks the run on that day
    /// (the same rule as StreakRules.Current: the day itself starts a new run if there was study on it).
    /// </summary>
    public static IReadOnlyList<IReadOnlyList<DateOnly>> Streaks(IEnumerable<DateOnly> activeDays, IEnumerable<DateOnly> breaks)
    {
        var broken = breaks.ToHashSet();
        var runs = new List<List<DateOnly>>();
        foreach (var day in activeDays.Distinct().Order())
        {
            if (runs.Count > 0 && runs[^1][^1].AddDays(1) == day && !broken.Contains(day)) runs[^1].Add(day);
            else runs.Add([day]);
        }
        return runs;
    }

    public static int LongestStreak(IEnumerable<DateOnly> activeDays, IEnumerable<DateOnly> breaks) =>
        Streaks(activeDays, breaks).Select(r => r.Count).DefaultIfEmpty(0).Max();

    /// <summary>Days on which a token was earned: the 7th, 14th, 21st… day of every streak.</summary>
    public static IReadOnlyList<DateOnly> TokenDays(IEnumerable<DateOnly> activeDays, IEnumerable<DateOnly> breaks) =>
        Streaks(activeDays, breaks).SelectMany(r => r.Where((_, i) => (i + 1) % StreakDays == 0)).ToList();

    /// <summary>
    /// Tokens held now: earned and used tokens replayed in day order (earning first on the same day), never above
    /// <see cref="MaxTokens"/> and never below zero.
    /// </summary>
    public static int TokensHeld(IEnumerable<DateOnly> earnedOn, IEnumerable<DateOnly> usedOn)
    {
        var events = earnedOn.Select(d => (Day: d, Delta: +1)).Concat(usedOn.Select(d => (Day: d, Delta: -1)))
            .OrderBy(e => e.Day).ThenByDescending(e => e.Delta);
        var held = 0;
        foreach (var e in events) held = Math.Clamp(held + e.Delta, 0, MaxTokens);
        return held;
    }

    /// <summary>Focus stones held: one per beaten boss, minus the ones already used.</summary>
    public static int FocusStones(int bossesDefeated, int used) => Math.Max(0, bossesDefeated - used);

    /// <summary>
    /// Value of the next free point: 2 while a used focus stone has not yet been spent on a point, otherwise 1.
    /// </summary>
    /// <param name="stonesUsed">Focus stones activated so far.</param>
    /// <param name="doublePoints">Points already assigned with value 2.</param>
    public static int NextPointValue(int stonesUsed, int doublePoints) => stonesUsed > doublePoints ? 2 : 1;
}
