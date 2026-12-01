using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Core.Tests;

public class ShadowRulesTests
{
    private static readonly DateOnly Today = new(2026, 12, 1);
    private static CardRatingEvent R(int daysAgo, CardRating r) => new(Today.AddDays(-daysAgo), r);

    [Theory]
    [InlineData(7, CardRating.Knew, false, 14)]
    [InlineData(14, CardRating.Knew, false, 14)]   // arena staje na 14
    [InlineData(14, CardRating.Knew, true, 30)]
    [InlineData(30, CardRating.Knew, true, 60)]
    [InlineData(60, CardRating.Knew, true, 60)]
    [InlineData(null, CardRating.Knew, true, 7)]
    [InlineData(60, CardRating.Forgot, true, 1)]
    [InlineData(30, CardRating.Partial, true, 3)]
    public void NextInterval_ShadowClimbsTo60(int? previous, CardRating rating, bool shadow, int expected) =>
        Assert.Equal(expected, ShadowRules.NextInterval(previous, rating, shadow));

    [Fact]
    public void Replay_UsesLadderOnlyFromExtraction()
    {
        CardRatingEvent[] history = [R(100, CardRating.Knew), R(90, CardRating.Knew), R(70, CardRating.Knew), R(40, CardRating.Knew)];

        Assert.Equal(14, ShadowRules.Replay(history, shadowSince: null)!.IntervalDays);
        Assert.Equal(60, ShadowRules.Replay(history, shadowSince: Today.AddDays(-80))!.IntervalDays);   // 7, 14, pa 30, 60 u senci
    }

    [Fact]
    public void IsReady_NeedsTestExerciseAndEveryCardAtSevenDays()
    {
        IEnumerable<CardRatingEvent>[] ok = [[R(3, CardRating.Knew)], [R(20, CardRating.Partial), R(10, CardRating.Knew)]];
        IEnumerable<CardRatingEvent>[] oneShort = [[R(3, CardRating.Knew)], [R(2, CardRating.Partial)]];

        Assert.True(ShadowRules.IsReady(90, true, ok));
        Assert.False(ShadowRules.IsReady(89, true, ok));
        Assert.False(ShadowRules.IsReady(100, false, ok));
        Assert.False(ShadowRules.IsReady(100, true, oneShort));
        Assert.False(ShadowRules.IsReady(100, true, []));
        // Jednom na 7 dana je dovoljno, i ako je kartica posle pala.
        Assert.True(ShadowRules.IsReady(100, true, [[R(20, CardRating.Knew), R(2, CardRating.Forgot)]]));
    }

    [Fact]
    public void Rank_FollowsTheWeakestCard()
    {
        Assert.Equal(ShadowRank.Soldier, ShadowRules.Rank([60, 7]));
        Assert.Equal(ShadowRank.Knight, ShadowRules.Rank([14, 30]));
        Assert.Equal(ShadowRank.EliteKnight, ShadowRules.Rank([30, 60]));
        Assert.Equal(ShadowRank.Commander, ShadowRules.Rank([60, 60]));
    }

    [Fact]
    public void Strength_CountsCardsWithoutRecentFailure()
    {
        IEnumerable<CardRatingEvent>[] cards =
        [
            [R(5, CardRating.Knew)],
            [R(10, CardRating.Forgot), R(5, CardRating.Knew)],   // pala u poslednjih 60 dana
            [R(90, CardRating.Forgot), R(70, CardRating.Knew)],   // pala davno: ne računa se
            [R(1, CardRating.Partial)],
        ];

        Assert.Equal(75, ShadowRules.Strength(cards, Today));
        Assert.False(ShadowRules.IsWeak(75));
        Assert.True(ShadowRules.IsWeak(49));
        Assert.True(ShadowRules.Dissolves(ShadowRules.Strength([[R(1, CardRating.Forgot)]], Today)));
    }
}
