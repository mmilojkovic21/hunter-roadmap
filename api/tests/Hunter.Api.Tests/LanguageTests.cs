using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>Jezik zahteva (Accept-Language): nazivi i poruke su na engleskom, a sadržaj i ključevi kartica ostaju isti.</summary>
[Collection(ApiCollection.Name)]
public sealed class LanguageTests(HunterApiFactory factory) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    private readonly HttpClient _sr = factory.CreateClient();
    private readonly HttpClient _en = factory.CreateClient();

    public async Task InitializeAsync()
    {
        await factory.ResetProgressAsync();
        _en.DefaultRequestHeaders.Add("Accept-Language", "en");
        await HunterApiFactory.SignInAsync(_sr, HunterApiFactory.AdminEmail);
        await HunterApiFactory.SignInAsync(_en, HunterApiFactory.AdminEmail);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Names_follow_request_language_and_do_not_leak_between_requests()
    {
        var en = (await _en.GetFromJsonAsync<MapView>("/api/map", Json))!;
        var sr = (await _sr.GetFromJsonAsync<MapView>("/api/map", Json))!;

        Assert.Equal("Part I · Antiquity", en.Regions[0].Title);
        Assert.Equal("FOUNDATIONS", en.Regions[0].Levels[0].Name);
        Assert.Equal("Deo I · Antika", sr.Regions[0].Title);
        Assert.Equal(sr.Regions.Select(r => r.Code), en.Regions.Select(r => r.Code));
    }

    [Fact]
    public async Task Inventory_and_errors_are_translated()
    {
        var inv = (await _en.GetFromJsonAsync<InventoryView>("/api/inventory", Json))!;
        Assert.Equal("Focus stone", inv.Items.Single(i => i.Key == "focus-stone").Name);

        var refused = await _en.PostAsync("/api/regions/I/boss", null);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("unlocks", await refused.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Card_keys_are_the_same_in_both_languages()
    {
        var en = (await _en.GetFromJsonAsync<ArenaView>("/api/arena", Json))!;
        var sr = (await _sr.GetFromJsonAsync<ArenaView>("/api/arena", Json))!;

        Assert.Equal(sr.Queue.Select(c => c.Key), en.Queue.Select(c => c.Key));
        Assert.Equal("Ethics", en.Areas.Single(a => a.Key == "ETI").Name);
    }
}
