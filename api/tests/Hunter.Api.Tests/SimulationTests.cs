using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Hunter.Core.Progress;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>Simulacija intervjua (faza 3, stavka 9). Primer paket: kartice u oblastima LOG i ETI, bez zadataka na tabli.</summary>
[Collection(ApiCollection.Name)]
public sealed class SimulationTests(HunterApiFactory factory) : IAsyncLifetime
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
    public async Task Start_picks_cards_from_every_area_and_sets_45_minutes()
    {
        var sim = await StartAsync();

        Assert.Equal(2, sim.Cards.Count);
        Assert.Equal(["ETI", "LOG"], sim.Cards.Select(c => c.Area).Order());
        Assert.All(sim.Cards, c => Assert.False(string.IsNullOrWhiteSpace(c.Answer)));
        Assert.Null(sim.Board);
        Assert.Null(sim.Story);
        Assert.Equal(TimeSpan.FromMinutes(45), sim.EndsAt - sim.StartedAt);
    }

    [Fact]
    public async Task Start_includes_one_of_my_star_stories()
    {
        await _client.PostAsJsonAsync("/api/stories", new SaveStarStoryRequest("Moja priča", "S", "T", "A", "R"), Json);

        var sim = await StartAsync();

        Assert.Equal("Moja priča", sim.Story!.Title);
    }

    [Fact]
    public async Task Finish_scores_per_area_and_shows_in_history()
    {
        await _client.PostAsJsonAsync("/api/stories", new SaveStarStoryRequest("Moja priča", "S", "T", "A", "R"), Json);
        var sim = await StartAsync();
        var ratings = sim.Cards.Select(c => c.Area == "LOG" ? CardRating.Knew : CardRating.Partial).ToList();

        var response = await _client.PostAsJsonAsync($"/api/simulations/{sim.Id}/finish", new FinishSimulationRequest(ratings, null, CardRating.Knew), Json);

        response.EnsureSuccessStatusCode();
        var report = (await response.Content.ReadFromJsonAsync<SimulationReport>(Json))!;
        Assert.Equal(75, report.Overall);
        Assert.Equal(100, report.Areas.Single(a => a.Key == "LOG").Percent);
        Assert.Equal(50, report.Areas.Single(a => a.Key == "ETI").Percent);
        Assert.Equal(CardRating.Knew, report.Story);
        Assert.Null(report.Board);   // paket nema zadatke na tabli, pa se ocena zanemaruje
        var history = (await _client.GetFromJsonAsync<List<SimulationReport>>("/api/simulations", Json))!;
        Assert.Equal(report.Id, Assert.Single(history).Id);
    }

    [Fact]
    public async Task Finish_checks_count_state_and_owner()
    {
        var sim = await StartAsync();
        var ok = new FinishSimulationRequest([CardRating.Knew, CardRating.Knew], null, null);

        Assert.Equal(HttpStatusCode.BadRequest,
            (await _client.PostAsJsonAsync($"/api/simulations/{sim.Id}/finish", new FinishSimulationRequest([CardRating.Knew], null, null), Json)).StatusCode);
        var ana = factory.CreateClient();
        await HunterApiFactory.SignInAsync(ana, "ana@hunter.test");
        Assert.Equal(HttpStatusCode.NotFound, (await ana.PostAsJsonAsync($"/api/simulations/{sim.Id}/finish", ok, Json)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAsJsonAsync($"/api/simulations/{sim.Id}/finish", ok, Json)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsJsonAsync($"/api/simulations/{sim.Id}/finish", ok, Json)).StatusCode);
        Assert.Empty((await ana.GetFromJsonAsync<List<SimulationReport>>("/api/simulations", Json))!);
    }

    private async Task<SimulationView> StartAsync()
    {
        var response = await _client.PostAsync("/api/simulations", null);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<SimulationView>(Json))!;
    }
}
