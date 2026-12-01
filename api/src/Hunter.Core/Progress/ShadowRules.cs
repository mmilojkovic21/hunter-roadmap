namespace Hunter.Core.Progress;

/// <summary>Rank of a shadow, from the interval its cards have reached.</summary>
public enum ShadowRank
{
    Soldier,     // vojnik: 7 days
    Knight,      // vitez: 14
    EliteKnight, // elitni vitez: 30
    Commander,   // komandant: 60
}

/// <summary>
/// Shadow army (phase 3, item 12): a mastered chapter is "extracted" as a shadow. Its cards then climb past the
/// arena's 14 days (7, 14, 30, 60), and the shadow is only as strong as the cards that have not failed lately.
/// Built on ReviewRules: everything is replayed from card ratings, nothing is stored as a number.
/// </summary>
public static class ShadowRules
{
    /// <summary>The intervals a shadow's cards climb: soldier, knight, elite knight, commander.</summary>
    public static readonly IReadOnlyList<int> Ladder = [7, 14, 30, 60];

    public const int ReadyTestPercent = 90;

    /// <summary>Strength is measured over this many days.</summary>
    public const int StrengthWindowDays = 60;

    /// <summary>Below this strength a shadow is weak (red frame).</summary>
    public const int WeakBelow = 50;

    /// <summary>
    /// Next interval of a card. Outside a shadow the arena's boxes apply (ReviewRules); inside, "Knew" climbs the ladder
    /// up to 60 days, and "Forgot" still sends the card back to tomorrow.
    /// </summary>
    public static int NextInterval(int? previous, CardRating rating, bool inShadow) =>
        !inShadow || rating != CardRating.Knew
            ? ReviewRules.NextInterval(previous, rating)
            : Ladder.FirstOrDefault(step => step > (previous ?? 0), Ladder[^1]);

    /// <summary>Replays a card's ratings; ratings on or after <paramref name="shadowSince"/> use the shadow ladder.</summary>
    public static CardState? Replay(IEnumerable<CardRatingEvent> history, DateOnly? shadowSince)
    {
        CardState? state = null;
        foreach (var e in history.OrderBy(e => e.Day))
        {
            var interval = NextInterval(state?.IntervalDays, e.Rating, shadowSince is { } since && e.Day >= since);
            state = new CardState(interval, e.Day.AddDays(interval), e.Day);
        }
        return state;
    }

    /// <summary>Whether a card has ever been at an interval of at least <paramref name="days"/> (arena boxes, before any shadow).</summary>
    public static bool EverReached(IEnumerable<CardRatingEvent> history, int days)
    {
        int? interval = null;
        foreach (var e in history.OrderBy(e => e.Day))
        {
            interval = ReviewRules.NextInterval(interval, e.Rating);
            if (interval >= days) return true;
        }
        return false;
    }

    /// <summary>
    /// A chapter can be extracted when its best test is at least 90%, its exercise is done and every one of its cards
    /// has been at least once at an interval of 7 days or more. A chapter without cards can never become a shadow.
    /// </summary>
    public static bool IsReady(int? bestTestPercent, bool exerciseDone, IReadOnlyList<IEnumerable<CardRatingEvent>> cardHistories) =>
        bestTestPercent >= ReadyTestPercent && exerciseDone && cardHistories.Count > 0 &&
        cardHistories.All(h => EverReached(h, ReviewRules.ReadyIntervalDays));

    /// <summary>The rank follows the weakest card: a shadow is a commander only when every card is at 60 days.</summary>
    public static ShadowRank Rank(IEnumerable<int> cardIntervals)
    {
        var min = cardIntervals.DefaultIfEmpty(0).Min();
        return min >= 60 ? ShadowRank.Commander : min >= 30 ? ShadowRank.EliteKnight : min >= 14 ? ShadowRank.Knight : ShadowRank.Soldier;
    }

    /// <summary>Share (0–100) of the shadow's cards that were not rated "Forgot" in the last 60 days.</summary>
    public static int Strength(IReadOnlyList<IEnumerable<CardRatingEvent>> cardHistories, DateOnly today)
    {
        if (cardHistories.Count == 0) return 0;
        var from = today.AddDays(-StrengthWindowDays);
        var holding = cardHistories.Count(h => !h.Any(e => e.Day > from && e.Rating == CardRating.Forgot));
        return (int)Math.Round(100.0 * holding / cardHistories.Count, MidpointRounding.AwayFromZero);
    }

    public static bool IsWeak(int strength) => strength < WeakBelow;

    /// <summary>At 0% the shadow dissolves and the chapter goes back to the weak spots.</summary>
    public static bool Dissolves(int strength) => strength == 0;
}
