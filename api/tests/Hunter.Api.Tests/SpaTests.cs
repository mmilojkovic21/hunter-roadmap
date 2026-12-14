using System.Net;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>
/// Produkcija je jedan kontejner (faza 4): API servira i izgrađeni React. Rute React Router-a dobijaju index.html,
/// nepoznat /api ostaje 404, a keširanje prati to da Vite u ime fajlova u /assets stavlja heš.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class SpaTests(HunterApiFactory factory)
{
    private readonly HttpClient _client = factory.CreateClient();

    [Theory]
    [InlineData("/")]
    [InlineData("/mapa")]
    [InlineData("/poglavlje/abc")]
    public async Task React_routes_get_index_html_that_is_always_revalidated(string path)
    {
        var response = await _client.GetAsync(path);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(HunterApiFactory.IndexHtml, await response.Content.ReadAsStringAsync());
        Assert.True(response.Headers.CacheControl?.NoCache);
    }

    [Fact]
    public async Task Hashed_assets_are_cached_for_a_year()
    {
        var response = await _client.GetAsync("/assets/index-abc123.js");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(TimeSpan.FromDays(365), response.Headers.CacheControl?.MaxAge);
        Assert.Contains("immutable", response.Headers.CacheControl!.ToString());
    }

    [Theory]
    [InlineData("/api/nema-ovoga")]
    [InlineData("/api")]
    public async Task Unknown_api_address_is_404_not_the_react_page(string path)
    {
        var response = await _client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.DoesNotContain("hunter-spa", await response.Content.ReadAsStringAsync());
    }
}
