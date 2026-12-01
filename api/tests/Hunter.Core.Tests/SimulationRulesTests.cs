using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Core.Tests;

public class SimulationRulesTests
{
    private static IEnumerable<SimCandidate> Area(string area, int count, int? interval = null) =>
        Enumerable.Range(1, count).Select(i => new SimCandidate($"{area}{i}", area, interval));

    [Fact]
    public void PickCards_TakesTenAndAsksEveryArea()
    {
        var cards = Area("NET", 30).Concat(Area("WEB", 30)).Concat(Area("SQL", 30));

        var picked = SimulationRules.PickCards(cards, new Dictionary<string, int>(), new Random(1));

        Assert.Equal(10, picked.Count);
        Assert.Equal(10, picked.Distinct().Count());
        Assert.All(new[] { "NET", "WEB", "SQL" }, a => Assert.Contains(picked, k => k.StartsWith(a)));
    }

    [Fact]
    public void PickCards_WeakestAreaFirstAndGetsTheExtraCard()
    {
        var cards = Area("NET", 10).Concat(Area("WEB", 10)).Concat(Area("SQL", 10));
        var readiness = new Dictionary<string, int> { ["NET"] = 80, ["WEB"] = 10, ["SQL"] = 40 };

        var picked = SimulationRules.PickCards(cards, readiness, new Random(1));

        Assert.StartsWith("WEB", picked[0]);
        Assert.StartsWith("SQL", picked[1]);
        Assert.StartsWith("NET", picked[2]);
        Assert.Equal(4, picked.Count(k => k.StartsWith("WEB")));   // 10 kartica, 3 oblasti: najslabija dobija četvrtu
    }

    [Fact]
    public void PickCards_WithinAreaNewAndShortIntervalsFirst()
    {
        SimCandidate[] cards = [new("dobro", "NET", 14), new("novo", "NET", null), new("slabo", "NET", 1), new("srednje", "NET", 7)];

        var picked = SimulationRules.PickCards(cards, new Dictionary<string, int>(), new Random(1));

        Assert.Equal(["novo", "slabo", "srednje", "dobro"], picked);
    }

    [Fact]
    public void Score_AveragesPerAreaAndOverall()
    {
        var (areas, overall) = SimulationRules.Score([
            ("NET", CardRating.Knew), ("NET", CardRating.Partial), ("WEB", CardRating.Forgot), ("WEB", CardRating.Knew)]);

        Assert.Equal([new AreaScore("NET", 2, 75), new AreaScore("WEB", 2, 50)], areas);
        Assert.Equal(63, overall);   // (100 + 50 + 0 + 100) / 4 = 62,5 → 63
        Assert.Empty(SimulationRules.Score([]).Areas);
        Assert.Equal(0, SimulationRules.Score([]).Overall);
    }
}
