using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>Inventar (faza 3, stavka 11): sve se računa iz događaja. Primer paket: region I = poglavlje 1, boss sa 2 pitanja.</summary>
[Collection(ApiCollection.Name)]
public sealed class InventoryTests(HunterApiFactory factory) : IAsyncLifetime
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
    public async Task New_user_owns_nothing_and_sees_conditions()
    {
        var inv = await InventoryAsync();

        Assert.All(inv.Items, i => Assert.False(i.Owned));
        Assert.All(inv.Items.Where(i => i.Kind != "item"), i => Assert.Equal("?", i.Name));
        Assert.All(inv.Items, i => Assert.False(string.IsNullOrWhiteSpace(i.HowToGet)));
        Assert.Equal(1, inv.NextPointValue);
    }

    [Fact]
    public async Task Clearing_region_and_beating_boss_give_titles_badge_and_focus_stone()
    {
        await ClearRegionAndBeatBossAsync();

        var inv = await InventoryAsync();
        Assert.True(Item(inv, "first-gate").Owned);
        Assert.True(Item(inv, "region:I").Owned);
        Assert.True(Item(inv, "badge:I").Owned);
        Assert.Equal(1, Item(inv, "focus-stone").Count);
        Assert.False(Item(inv, "region:II").Owned);
    }

    [Fact]
    public async Task Equipped_title_shows_on_status_and_unowned_is_rejected()
    {
        await ClearRegionAndBeatBossAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync("/api/inventory/title", new EquipTitleRequest("streak7"), Json)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/inventory/title", new EquipTitleRequest("region:I"), Json)).StatusCode);

        var status = (await _client.GetFromJsonAsync<StatusView>("/api/status", Json))!;
        Assert.StartsWith("Vitez · ", status.ActiveTitle);
        Assert.True(Item(await InventoryAsync(), "region:I").Active);
    }

    [Fact]
    public async Task Focus_stone_makes_next_point_worth_two_once()
    {
        await ClearRegionAndBeatBossAsync();   // nivo 3+, pa ima slobodnih poena

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PostAsync("/api/inventory/focus-stone", null)).StatusCode);
        Assert.Equal(2, (await InventoryAsync()).NextPointValue);
        var first = (await (await _client.PostAsync("/api/stats/ETI/points", null)).Content.ReadFromJsonAsync<AllocatePointResult>(Json))!;
        var second = (await (await _client.PostAsync("/api/stats/ETI/points", null)).Content.ReadFromJsonAsync<AllocatePointResult>(Json))!;

        Assert.Equal(2, first.Stat.Points);
        Assert.Equal(3, second.Stat.Points);   // drugi poen opet vredi 1
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync("/api/inventory/focus-stone", null)).StatusCode);
    }

    [Fact]
    public async Task Seven_day_streak_gives_token_that_postpones_penalty_without_breaking_streak()
    {
        await factory.SeedPenaltyAsync(yesterdayCompleted: false);
        await factory.SeedXpDaysAsync(7);
        var before = (await _client.GetFromJsonAsync<StatusView>("/api/status", Json))!;
        Assert.Contains(before.DailyQuest!.Tasks, t => t.Review && !t.Done);
        Assert.True(Item(await InventoryAsync(), "streak7").Owned);
        Assert.Equal(1, Item(await InventoryAsync(), "token").Count);

        var response = await _client.PostAsync("/api/penalty/postpone", null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var after = (await _client.GetFromJsonAsync<StatusView>("/api/status", Json))!;
        Assert.DoesNotContain(after.DailyQuest!.Tasks, t => t.Review);
        Assert.Equal(before.Streak, after.Streak);   // za razliku od preskakanja, niz ostaje
        Assert.Equal(0, Item(await InventoryAsync(), "token").Count);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync("/api/penalty/postpone", null)).StatusCode);
    }

    private async Task ClearRegionAndBeatBossAsync()
    {
        (await _client.PostAsync("/api/chapters/1/steps/Lesson", null)).EnsureSuccessStatusCode();
        (await _client.PostAsync("/api/chapters/1/steps/Exercise", null)).EnsureSuccessStatusCode();
        (await _client.PostAsJsonAsync("/api/chapters/1/test", new SubmitTestRequest([1, 1]), Json)).EnsureSuccessStatusCode();
        var boss = (await (await _client.PostAsync("/api/regions/I/boss", null)).Content.ReadFromJsonAsync<BossView>(Json))!;
        (await _client.PostAsJsonAsync($"/api/boss/{boss.AttemptId}", new SubmitTestRequest(boss.Questions.Select(_ => 1).ToList()), Json)).EnsureSuccessStatusCode();
    }

    private async Task<InventoryView> InventoryAsync() => (await _client.GetFromJsonAsync<InventoryView>("/api/inventory", Json))!;

    private static InventoryItemView Item(InventoryView inv, string key) => inv.Items.Single(i => i.Key == key);
}
