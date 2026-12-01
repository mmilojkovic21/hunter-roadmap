using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Core.Tests;

public class InventoryRulesTests
{
    private static readonly DateOnly D0 = new(2026, 11, 1);
    private static IEnumerable<DateOnly> Days(int from, int count) => Enumerable.Range(from, count).Select(i => D0.AddDays(i));

    [Fact]
    public void Streaks_SplitOnGapsAndOnSkippedPenalty()
    {
        var active = Days(0, 5).Concat(Days(6, 4));   // 0–4, rupa na 5, pa 6–9
        var runs = InventoryRules.Streaks(active, breaks: [D0.AddDays(8)]);

        Assert.Equal([5, 2, 2], runs.Select(r => r.Count));   // preskočena kazna na dan 8 počinje nov niz
        Assert.Equal(5, InventoryRules.LongestStreak(active, [D0.AddDays(8)]));
        Assert.Equal(0, InventoryRules.LongestStreak([], []));
    }

    [Fact]
    public void TokenDays_EverySeventhDayOfAStreak()
    {
        var days = InventoryRules.TokenDays(Days(0, 15).Concat(Days(20, 7)), []);

        Assert.Equal([D0.AddDays(6), D0.AddDays(13), D0.AddDays(26)], days);
    }

    [Fact]
    public void TokensHeld_CapsAtTwoAndUsesReduce()
    {
        DateOnly[] earned = [D0.AddDays(6), D0.AddDays(13), D0.AddDays(20)];

        Assert.Equal(2, InventoryRules.TokensHeld(earned, []));   // treći je izgubljen dok drži dva
        Assert.Equal(1, InventoryRules.TokensHeld(earned, [D0.AddDays(21)]));
        Assert.Equal(2, InventoryRules.TokensHeld(earned, [D0.AddDays(14)]));   // posle upotrebe ima mesta za treći
        Assert.Equal(0, InventoryRules.TokensHeld([], [D0]));
    }

    [Fact]
    public void FocusStones_AndNextPointValue()
    {
        Assert.Equal(1, InventoryRules.FocusStones(bossesDefeated: 2, used: 1));
        Assert.Equal(0, InventoryRules.FocusStones(1, 3));
        Assert.Equal(2, InventoryRules.NextPointValue(stonesUsed: 1, doublePoints: 0));
        Assert.Equal(1, InventoryRules.NextPointValue(stonesUsed: 1, doublePoints: 1));
    }

    [Fact]
    public void PenaltyRules_PostponedYesterdayIsDueToday()
    {
        var today = D0.AddDays(10);
        PastQuest[] past = [new(today.AddDays(-1), true)];

        Assert.False(PenaltyRules.IsDue(today, past));
        Assert.True(PenaltyRules.IsDue(today, past, postponedOn: [today.AddDays(-1)]));
    }
}
