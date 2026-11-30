using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>Intervju arena (faza 3, stavke 4 i 5). Primer paket: jedna kartica u oblasti LOG (poglavlje 1), jedna u ETI (2).</summary>
[Collection(ApiCollection.Name)]
public sealed class ArenaTests(HunterApiFactory factory) : IAsyncLifetime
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
    public async Task New_user_gets_all_cards_as_new_with_answers_and_zero_readiness()
    {
        var arena = await ArenaAsync();

        Assert.Equal(2, arena.Queue.Count);
        Assert.All(arena.Queue, c => Assert.True(c.IsNew));
        Assert.Equal(0, arena.DueCount);
        Assert.Equal(2, arena.NewCount);
        Assert.Equal("Šta je elenhos?", arena.Queue[0].Question);
        Assert.False(string.IsNullOrWhiteSpace(arena.Queue[0].Answer));
        Assert.Equal(["LOG", "ETI"], arena.Areas.Select(a => a.Key));
        Assert.All(arena.Areas, a => Assert.Equal(0, a.ReadinessPercent));
    }

    [Fact]
    public async Task Area_filter_keeps_only_cards_of_that_area()
    {
        var arena = await ArenaAsync("ETI");

        var card = Assert.Single(arena.Queue);
        Assert.Equal("ETI", card.Area);
        Assert.Equal("2", card.ChapterId);
    }

    [Fact]
    public async Task Knew_moves_card_to_seven_days_leaves_todays_queue_and_raises_readiness()
    {
        var key = (await ArenaAsync("LOG")).Queue[0].Key;

        var result = await RateAsync(key, CardRating.Knew);

        Assert.Equal(7, result.IntervalDays);
        Assert.Equal(Today().AddDays(7), result.DueOn);
        var arena = await ArenaAsync();
        Assert.DoesNotContain(arena.Queue, c => c.Key == key);
        Assert.Equal(1, arena.RatedToday);
        Assert.Equal(100, arena.Areas.Single(a => a.Key == "LOG").ReadinessPercent);
    }

    [Fact]
    public async Task Forgot_after_knew_falls_back_to_one_day()
    {
        var key = (await ArenaAsync("LOG")).Queue[0].Key;
        await RateAsync(key, CardRating.Knew);

        var result = await RateAsync(key, CardRating.Forgot);

        Assert.Equal(1, result.IntervalDays);
        var arena = await ArenaAsync();
        Assert.Equal(0, arena.Areas.Single(a => a.Key == "LOG").ReadinessPercent);
        Assert.Equal(1, arena.RatedToday);   // ista kartica dvaput = jedna ocenjena kartica
    }

    [Fact]
    public async Task First_rating_of_a_card_today_gives_xp_and_again_gives_none()
    {
        var key = (await ArenaAsync("LOG")).Queue[0].Key;

        var first = await RateAsync(key, CardRating.Forgot);
        var again = await RateAsync(key, CardRating.Knew);

        Assert.Equal(ReviewRules.XpPerCard, first.Xp.XpAwarded);
        Assert.Equal(0, again.Xp.XpAwarded);
        Assert.Equal(ReviewRules.XpPerCard, (await _client.GetFromJsonAsync<StatusView>("/api/status", Json))!.Level.TotalXp);
    }

    [Fact]
    public async Task Daily_quest_gets_arena_task_done_after_rating_its_cards()
    {
        var quest = (await _client.GetFromJsonAsync<StatusView>("/api/status", Json))!.DailyQuest!;
        var task = quest.Tasks.Single(t => t.ArenaCards is not null);
        Assert.Equal(2, task.ArenaCards);
        Assert.Null(task.Step);
        Assert.Equal(2 * ReviewRules.XpPerCard, task.Xp);

        foreach (var card in (await ArenaAsync()).Queue) await RateAsync(card.Key, CardRating.Partial);

        quest = (await _client.GetFromJsonAsync<StatusView>("/api/status", Json))!.DailyQuest!;
        Assert.True(quest.Tasks.Single(t => t.ArenaCards is not null).Done);
    }

    [Fact]
    public async Task Rating_unknown_card_returns_404()
    {
        var response = await _client.PostAsJsonAsync("/api/arena/cards/1:nepostojeca/rate", new RateCardRequest(CardRating.Knew), Json);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Ratings_are_per_user()
    {
        var key = (await ArenaAsync("LOG")).Queue[0].Key;
        await RateAsync(key, CardRating.Knew);
        var other = factory.CreateClient();
        await HunterApiFactory.SignInAsync(other, "ana@hunter.test");

        var arena = (await other.GetFromJsonAsync<ArenaView>("/api/arena", Json))!;

        Assert.Contains(arena.Queue, c => c.Key == key && c.IsNew);
        Assert.Equal(0, arena.RatedToday);
    }

    private async Task<ArenaView> ArenaAsync(string? area = null) =>
        (await _client.GetFromJsonAsync<ArenaView>(area is null ? "/api/arena" : $"/api/arena?area={area}", Json))!;

    private async Task<RateCardResult> RateAsync(string key, CardRating rating)
    {
        var response = await _client.PostAsJsonAsync($"/api/arena/cards/{Uri.EscapeDataString(key)}/rate", new RateCardRequest(rating), Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<RateCardResult>(Json))!;
    }

    // Lokalni dan kao u API-ju (Hunter:TimeZone, podrazumevano Europe/Belgrade).
    private static DateOnly Today() =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, TimeZoneInfo.FindSystemTimeZoneById("Europe/Belgrade")).DateTime);
}
