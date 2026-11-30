using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Core.Tests;

public class ReviewRulesTests
{
    private static readonly DateOnly Today = new(2026, 11, 30);
    private static CardRatingEvent R(int daysAgo, CardRating rating) => new(Today.AddDays(-daysAgo), rating);

    [Theory]
    [InlineData(null, CardRating.Forgot, 1)]
    [InlineData(14, CardRating.Forgot, 1)]
    [InlineData(null, CardRating.Partial, 3)]
    [InlineData(7, CardRating.Partial, 3)]
    [InlineData(null, CardRating.Knew, 7)]
    [InlineData(1, CardRating.Knew, 7)]
    [InlineData(3, CardRating.Knew, 7)]
    [InlineData(7, CardRating.Knew, 14)]
    [InlineData(14, CardRating.Knew, 14)]
    public void NextInterval_FollowsLeitnerBoxes(int? previous, CardRating rating, int expected) =>
        Assert.Equal(expected, ReviewRules.NextInterval(previous, rating));

    [Fact]
    public void Replay_NeverRated_IsNull() => Assert.Null(ReviewRules.Replay([]));

    [Fact]
    public void Replay_ClimbsAndFallsBack()
    {
        // Znao (7), znao (14), pa zaboravio: nazad na 1 dan.
        var state = ReviewRules.Replay([R(30, CardRating.Knew), R(23, CardRating.Knew), R(2, CardRating.Forgot)]);

        Assert.Equal(new CardState(1, Today.AddDays(-1), Today.AddDays(-2)), state);
    }

    [Fact]
    public void Replay_OrderOfEventsDoesNotMatter()
    {
        CardRatingEvent[] history = [R(10, CardRating.Partial), R(7, CardRating.Knew)];

        Assert.Equal(ReviewRules.Replay(history), ReviewRules.Replay(history.Reverse()));
        Assert.Equal(7, ReviewRules.Replay(history)!.IntervalDays);
    }

    [Fact]
    public void BuildQueue_DueFirstMostOverdueFirst_ThenNewInPackOrder()
    {
        ReviewCard[] cards =
        [
            new("novo-1", null),
            new("danas", new CardState(3, Today, Today.AddDays(-3))),
            new("kasni-5", new CardState(1, Today.AddDays(-5), Today.AddDays(-6))),
            new("sutra", new CardState(7, Today.AddDays(1), Today.AddDays(-6))),
            new("novo-2", null),
        ];

        var queue = ReviewRules.BuildQueue(cards, Today, newStartedToday: 0);

        Assert.Equal(["kasni-5", "danas"], queue.Due);
        Assert.Equal(["novo-1", "novo-2"], queue.New);
    }

    [Fact]
    public void BuildQueue_LimitsNewCardsPerDay()
    {
        var cards = Enumerable.Range(1, 25).Select(i => new ReviewCard($"k{i}", null));

        Assert.Equal(10, ReviewRules.BuildQueue(cards, Today, newStartedToday: 0).New.Count);
        Assert.Equal(3, ReviewRules.BuildQueue(cards, Today, newStartedToday: 7).New.Count);
        Assert.Empty(ReviewRules.BuildQueue(cards, Today, newStartedToday: 12).New);
    }

    [Fact]
    public void ReadinessPercent_CountsCardsAtSevenDaysOrMore()
    {
        CardState?[] states =
        [
            null,
            new CardState(3, Today, Today),
            new CardState(7, Today, Today),
            new CardState(14, Today, Today),
        ];

        Assert.Equal(50, ReviewRules.ReadinessPercent(states));
        Assert.Equal(0, ReviewRules.ReadinessPercent([]));
    }

    [Fact]
    public void CardKey_IsStableAndIgnoresWhitespace()
    {
        var key = ReviewRules.CardKey("12", "Šta je N+1 problem?");

        Assert.Equal(key, ReviewRules.CardKey("12", "  Šta je   N+1\nproblem? "));
        Assert.StartsWith("12:", key);
        Assert.Equal(15, key.Length);   // "12:" + 12 heks znakova
        Assert.NotEqual(key, ReviewRules.CardKey("13", "Šta je N+1 problem?"));
        Assert.NotEqual(key, ReviewRules.CardKey("12", "Šta je N+2 problem?"));
    }

    [Theory]
    [InlineData(true, 0, 5)]
    [InlineData(true, 19, 5)]
    [InlineData(true, 20, 0)]
    [InlineData(false, 0, 0)]
    public void XpFor_FirstRatingOfDayUntilDailyLimit(bool first, int paid, int expected) =>
        Assert.Equal(expected, ReviewRules.XpFor(first, paid));

    [Fact]
    public void QuestTask_UpToTenCardsAboutAMinuteEach()
    {
        Assert.Null(ReviewRules.QuestTask(0));
        Assert.Equal((3, 5), ReviewRules.QuestTask(3));
        Assert.Equal((10, 10), ReviewRules.QuestTask(40));
    }
}
