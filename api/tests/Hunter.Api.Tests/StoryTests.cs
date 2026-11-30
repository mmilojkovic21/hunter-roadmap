using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>STAR priče (faza 3, stavka 8): lične, sa validacijom, i ne vide ih drugi korisnici.</summary>
[Collection(ApiCollection.Name)]
public sealed class StoryTests(HunterApiFactory factory) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly HttpClient _client = factory.CreateClient();

    public async Task InitializeAsync()
    {
        await factory.ResetProgressAsync();
        await HunterApiFactory.SignInAsync(_client, HunterApiFactory.AdminEmail);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static readonly SaveStarStoryRequest Webhooks = new("Duplirani webhook-ovi",
        "Prodavnica šalje isti događaj više puta.", "Stanje mora biti tačno.", "Obrada po razlici i zaključavanje.", "Duplikati ne menjaju stanje.");

    [Fact]
    public async Task Create_edit_list_and_delete_a_story()
    {
        var created = await _client.PostAsJsonAsync("/api/stories", Webhooks, Json);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var story = (await created.Content.ReadFromJsonAsync<StarStoryView>(Json))!;

        var edited = await _client.PutAsJsonAsync($"/api/stories/{story.Id}", Webhooks with { Result = "Testovi to drže." }, Json);
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        var list = (await _client.GetFromJsonAsync<List<StarStoryView>>("/api/stories", Json))!;
        Assert.Equal("Testovi to drže.", Assert.Single(list).Result);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/stories/{story.Id}")).StatusCode);
        Assert.Empty((await _client.GetFromJsonAsync<List<StarStoryView>>("/api/stories", Json))!);
    }

    [Fact]
    public async Task Story_needs_a_title_and_parts_have_a_limit()
    {
        var response = await _client.PostAsJsonAsync("/api/stories", Webhooks with { Title = " ", Action = new string('a', 2001) }, Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("Naslov priče je obavezan.", body);
        Assert.Contains("\"action\"", body);
    }

    [Fact]
    public async Task Other_user_neither_sees_nor_changes_my_story()
    {
        var story = (await (await _client.PostAsJsonAsync("/api/stories", Webhooks, Json)).Content.ReadFromJsonAsync<StarStoryView>(Json))!;
        var ana = factory.CreateClient();
        await HunterApiFactory.SignInAsync(ana, "ana@hunter.test");

        Assert.Empty((await ana.GetFromJsonAsync<List<StarStoryView>>("/api/stories", Json))!);
        Assert.Equal(HttpStatusCode.NotFound, (await ana.PutAsJsonAsync($"/api/stories/{story.Id}", Webhooks, Json)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ana.DeleteAsync($"/api/stories/{story.Id}")).StatusCode);
        Assert.Single((await _client.GetFromJsonAsync<List<StarStoryView>>("/api/stories", Json))!);
    }
}
