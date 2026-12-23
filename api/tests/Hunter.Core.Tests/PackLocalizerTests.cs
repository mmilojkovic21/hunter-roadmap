using Hunter.Core.Packs;
using Xunit;

namespace Hunter.Core.Tests;

public class PackLocalizerTests
{
    private static LoadedPack Pack(PackTranslation? en) => new(
        new PackFile("hunter-pack/1", "p", "Naslov", "Opis", "sr-Latn", "1", null, 70, new XpRules(),
            [new StatDef("INT", "Osnove", "#fff")],
            [new RegionDef("I", "Deo I", "INT", [new LevelDef("TEMELJI", ["1", "2"])])],
            en is null ? null : new Dictionary<string, PackTranslation> { ["en"] = en }),
        [Chapter("1", "Prvo"), Chapter("2", "Drugo")]);

    private static ChapterFile Chapter(string id, string title) =>
        new(id, title, "podnaslov", 10, null, null, "lekcija", null, null, [new CardDef("Pitanje?", "Odgovor.")], null, null);

    private static readonly PackTranslation English = new("Title", null,
        new Dictionary<string, string> { ["INT"] = "Basics" },
        new Dictionary<string, string> { ["I"] = "Part I" },
        new Dictionary<string, string> { ["TEMELJI"] = "FOUNDATIONS" },
        new Dictionary<string, ChapterTranslation> { ["1"] = new("First", "subtitle") });

    [Fact]
    public void Localize_TranslatesNames_AndKeepsOriginalWhereMissing()
    {
        var p = PackLocalizer.Localize(Pack(English), "en");

        Assert.Equal("Title", p.Pack.Title);
        Assert.Equal("Opis", p.Pack.Description);
        Assert.Equal("Basics", p.Pack.Stats[0].Name);
        Assert.Equal("Part I", p.Pack.Regions[0].Title);
        Assert.Equal("FOUNDATIONS", p.Pack.Regions[0].Levels[0].Name);
        Assert.Equal(("First", "subtitle"), (p.Chapters[0].Title, p.Chapters[0].Subtitle));
        Assert.Equal("Drugo", p.Chapters[1].Title);
    }

    [Fact]
    public void Localize_NeverTouchesIdsOrCards()
    {
        var original = Pack(English);
        var p = PackLocalizer.Localize(original, "en");

        Assert.Equal(original.Chapters.Select(c => c.Id), p.Chapters.Select(c => c.Id));
        // The card key is a hash of the question: a translated question would lose the user's ratings.
        Assert.Equal(original.Chapters[0].Cards, p.Chapters[0].Cards);
    }

    [Fact]
    public void Localize_WithoutTranslation_ReturnsSamePack()
    {
        var pack = Pack(null);
        Assert.Same(pack, PackLocalizer.Localize(pack, "en"));
        Assert.Same(pack, PackLocalizer.Localize(pack, "de"));
    }

    [Theory]
    [InlineData("en", true)]
    [InlineData("en-US,en;q=0.9", true)]
    [InlineData("sr-Latn", false)]
    [InlineData("sr,en;q=0.5", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Lang_FollowsFirstAcceptedLanguage(string? header, bool english)
    {
        Lang.Set(header);
        Assert.Equal(english ? "yes" : "da", Lang.Tr("da", "yes"));
    }
}
