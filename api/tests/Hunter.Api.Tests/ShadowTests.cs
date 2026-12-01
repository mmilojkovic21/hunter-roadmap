using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>Vojska senki (faza 3, stavka 12). Primer paket: poglavlje 1 ima jednu karticu, test sa 2 pitanja i vežbu.</summary>
[Collection(ApiCollection.Name)]
public sealed class ShadowTests(HunterApiFactory factory) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    private readonly HttpClient _client = factory.CreateClient();

    public async Task InitializeAsync()
    {
        await factory.ResetProgressAsync();
        await HunterApiFactory.SignInAsync(_client, HunterApiFactory.AdminEmail);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Chapter_is_not_ready_until_test_exercise_and_cards_are_mastered()
    {
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync("/api/shadows/1/extract", null)).StatusCode);
        await MasterChapterOneAsync(rateCard: false);

        var candidate = (await ArmyAsync()).Candidates.Single(c => c.ChapterId == "1");
        Assert.Equal((100, true, 0, 1, false), (candidate.BestPercent, candidate.ExerciseDone, candidate.CardsReady, candidate.Cards, candidate.Ready));
    }

    [Fact]
    public async Task Extracted_shadow_is_a_soldier_at_full_strength_and_its_card_climbs_past_fourteen()
    {
        var key = await MasterChapterOneAsync(rateCard: true);
        Assert.True((await ArmyAsync()).Candidates.Single(c => c.ChapterId == "1").Ready);

        var extract = await _client.PostAsync("/api/shadows/1/extract", null);

        Assert.Equal(HttpStatusCode.OK, extract.StatusCode);
        var army = await ArmyAsync();
        var shadow = Assert.Single(army.Shadows);
        Assert.Equal((ShadowRank.Soldier, 100, false), (shadow.Rank, shadow.Strength, shadow.Weak));
        Assert.DoesNotContain(army.Candidates, c => c.ChapterId == "1");
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync("/api/shadows/1/extract", null)).StatusCode);

        // U senci: 7 → 14 → 30 (u areni bi stalo na 14).
        Assert.Equal(14, (await RateAsync(key, CardRating.Knew)).IntervalDays);
        Assert.Equal(30, (await RateAsync(key, CardRating.Knew)).IntervalDays);
    }

    [Fact]
    public async Task Forgetting_every_card_dissolves_the_shadow_and_returns_a_weak_point()
    {
        var key = await MasterChapterOneAsync(rateCard: true);
        (await _client.PostAsync("/api/shadows/1/extract", null)).EnsureSuccessStatusCode();

        var result = await RateAsync(key, CardRating.Forgot);

        Assert.True(result.ShadowDissolved);
        Assert.Equal(1, result.IntervalDays);
        Assert.Empty((await ArmyAsync()).Shadows);
        var status = (await _client.GetFromJsonAsync<StatusView>("/api/status", Json))!;
        Assert.Contains(status.WeakPoints, w => w.ChapterId == "1" && w.Question.Contains("Senka"));
    }

    /// <summary>Lekcija, vežba, test 100% i (opciono) kartica poglavlja ocenjena „Znao sam” (interval 7 dana).</summary>
    private async Task<string> MasterChapterOneAsync(bool rateCard)
    {
        (await _client.PostAsync("/api/chapters/1/steps/Lesson", null)).EnsureSuccessStatusCode();
        (await _client.PostAsync("/api/chapters/1/steps/Exercise", null)).EnsureSuccessStatusCode();
        (await _client.PostAsJsonAsync("/api/chapters/1/test", new SubmitTestRequest([1, 1]), Json)).EnsureSuccessStatusCode();
        var key = (await _client.GetFromJsonAsync<ArenaView>("/api/arena?area=LOG", Json))!.Queue.Single(c => c.ChapterId == "1").Key;
        if (rateCard) await RateAsync(key, CardRating.Knew);
        return key;
    }

    private async Task<RateCardResult> RateAsync(string key, CardRating rating)
    {
        var response = await _client.PostAsJsonAsync($"/api/arena/cards/{Uri.EscapeDataString(key)}/rate", new RateCardRequest(rating), Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<RateCardResult>(Json))!;
    }

    private async Task<ShadowArmyView> ArmyAsync() => (await _client.GetFromJsonAsync<ShadowArmyView>("/api/shadows", Json))!;
}
