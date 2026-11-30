using System.Security.Cryptography;
using System.Text;

namespace Hunter.Core.Progress;

/// <summary>How well the user knew an interview card when it came up.</summary>
public enum CardRating
{
    /// <summary>"Nisam znao": back to tomorrow.</summary>
    Forgot,
    /// <summary>"Delimično": in three days.</summary>
    Partial,
    /// <summary>"Znao sam": the next, longer interval.</summary>
    Knew,
}

/// <summary>One rating from the history of a card (an event, like XP).</summary>
public sealed record CardRatingEvent(DateOnly Day, CardRating Rating);

/// <summary>Where a card stands now: its current interval and the day it is due again.</summary>
public sealed record CardState(int IntervalDays, DateOnly DueOn, DateOnly LastRatedOn);

/// <summary>A card in the review queue; State is null for a card never rated (a new card).</summary>
public sealed record ReviewCard(string Key, CardState? State);

/// <summary>Today's queue: overdue and due cards first (most overdue first), then new cards.</summary>
public sealed record ReviewQueue(IReadOnlyList<string> Due, IReadOnlyList<string> New)
{
    public IEnumerable<string> All => Due.Concat(New);
}

/// <summary>
/// Spaced repetition for interview cards with Leitner boxes of 1, 3, 7 and 14 days (phase 3, items 3 and 4).
/// The state of a card is never stored: it is replayed from its ratings, the same way XP is computed from events.
/// </summary>
public static class ReviewRules
{
    /// <summary>The boxes, in days. "Knew" climbs to 7, then 14; 14 is the longest (shadows go further later).</summary>
    public static readonly IReadOnlyList<int> Intervals = [1, 3, 7, 14];

    /// <summary>New cards per day, so a big pack does not bury the user on day one.</summary>
    public const int NewCardsPerDay = 10;

    /// <summary>A card counts as "ready" for an interview once it sits at an interval of at least this many days.</summary>
    public const int ReadyIntervalDays = 7;

    /// <summary>XP for one reviewed card (phase 3, item 7): small, so the arena supports learning without replacing it.</summary>
    public const int XpPerCard = 5;

    /// <summary>Cards per day that give XP (100 XP at most), so XP cannot be farmed by rating cards without reading them.</summary>
    public const int XpCardsPerDay = 20;

    /// <summary>Cards in the daily quest task "review N cards", at most.</summary>
    public const int QuestCards = 10;

    /// <summary>
    /// XP for a rating: only the first rating of a card on a day pays (rating it again after "Forgot" does not),
    /// and only until <see cref="XpCardsPerDay"/> cards were paid that day.
    /// </summary>
    public static int XpFor(bool firstRatingOfCardToday, int cardsPaidToday) =>
        firstRatingOfCardToday && cardsPaidToday < XpCardsPerDay ? XpPerCard : 0;

    /// <summary>
    /// The arena task of the daily quest: review this many cards (up to <see cref="QuestCards"/>), about a minute each,
    /// or null when nothing is in today's queue, so the quest never asks for what cannot be done.
    /// </summary>
    public static (int Cards, int Minutes)? QuestTask(int cardsInTodaysQueue) =>
        cardsInTodaysQueue <= 0 ? null : (Math.Min(cardsInTodaysQueue, QuestCards), Math.Max(5, Math.Min(cardsInTodaysQueue, QuestCards)));

    /// <param name="previousInterval">Interval before this rating; null for a new card.</param>
    public static int NextInterval(int? previousInterval, CardRating rating) => rating switch
    {
        CardRating.Forgot => 1,
        CardRating.Partial => 3,
        // Knowing a card once is not yet long-term memory, so even a new card starts at 7, not 14.
        CardRating.Knew => previousInterval is >= 7 ? 14 : 7,
        _ => throw new ArgumentOutOfRangeException(nameof(rating)),
    };

    /// <summary>Replays the history of one card (in any order); null if it was never rated.</summary>
    public static CardState? Replay(IEnumerable<CardRatingEvent> history)
    {
        CardState? state = null;
        foreach (var e in history.OrderBy(e => e.Day))
        {
            var interval = NextInterval(state?.IntervalDays, e.Rating);
            state = new CardState(interval, e.Day.AddDays(interval), e.Day);
        }
        return state;
    }

    /// <summary>
    /// Today's queue. Due cards (DueOn on or before today) come first, the most overdue first, so a missed week
    /// starts with what is most at risk of being forgotten. Then new cards in pack order, up to the daily limit
    /// minus the new cards already started today.
    /// </summary>
    /// <param name="cards">All cards of the pack (or of one area), in pack order.</param>
    /// <param name="newStartedToday">Cards rated for the first time today; they no longer count as new.</param>
    public static ReviewQueue BuildQueue(IEnumerable<ReviewCard> cards, DateOnly today, int newStartedToday)
    {
        var list = cards.ToList();
        var due = list.Where(c => c.State is { } s && s.DueOn <= today)
            .OrderBy(c => c.State!.DueOn).ThenBy(c => c.Key, StringComparer.Ordinal)
            .Select(c => c.Key).ToList();
        var room = Math.Max(0, NewCardsPerDay - newStartedToday);
        var fresh = list.Where(c => c.State is null).Take(room).Select(c => c.Key).ToList();
        return new ReviewQueue(due, fresh);
    }

    /// <summary>Share of cards (0–100) at an interval of at least <see cref="ReadyIntervalDays"/> days.</summary>
    public static int ReadinessPercent(IEnumerable<CardState?> states)
    {
        var list = states.ToList();
        if (list.Count == 0) return 0;
        var ready = list.Count(s => s is { IntervalDays: >= ReadyIntervalDays });
        return (int)Math.Round(100.0 * ready / list.Count, MidpointRounding.AwayFromZero);
    }

    /// <summary>
    /// Stable id of a card: chapter id plus a hash of the question text, not its position, so a new pack version
    /// that adds or reorders cards does not mix up their history. Editing a question's text makes it a new card.
    /// </summary>
    public static string CardKey(string chapterId, string question)
    {
        var normalized = string.Join(' ', question.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(normalized));
        return $"{chapterId}:{Convert.ToHexStringLower(hash)[..12]}";
    }
}
