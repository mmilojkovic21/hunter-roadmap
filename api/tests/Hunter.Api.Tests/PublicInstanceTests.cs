using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>
/// Javna instanca (faza 4): Admin je samo podešeni mejl, registracija se može zatvoriti (osim za Admin mejl),
/// prijava i registracija su ograničene po IP adresi iza proksija, a Identity zaključava nalog posle 5 promašaja.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class PublicInstanceTests(HunterApiFactory factory) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private const string OwnerEmail = "sef@hunter.test";

    public Task InitializeAsync() => factory.ResetProgressAsync();   // briše i naloge iz prethodnih testova

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task With_configured_admin_email_only_that_account_becomes_admin()
    {
        // Mejl se poredi bez obzira na velika i mala slova, kao u Identity-ju.
        await using var app = factory.WithWebHostBuilder(b => b.UseSetting("Hunter:AdminEmail", " Sef@Hunter.test "));

        var first = app.CreateClient();
        await HunterApiFactory.SignInAsync(first, "prvi@hunter.test");
        Assert.False((await first.GetFromJsonAsync<MeView>("/api/auth/me", Json))!.IsAdmin);

        var owner = app.CreateClient();
        await HunterApiFactory.SignInAsync(owner, OwnerEmail);
        Assert.True((await owner.GetFromJsonAsync<MeView>("/api/auth/me", Json))!.IsAdmin);
    }

    [Fact]
    public async Task Closed_registration_still_accepts_the_admin_email_and_existing_sign_ins()
    {
        await using var app = factory.WithWebHostBuilder(b => b
            .UseSetting("Hunter:RegistrationOpen", "false")
            .UseSetting("Hunter:AdminEmail", OwnerEmail));
        var client = app.CreateClient();

        var stranger = await client.PostAsJsonAsync("/api/auth/register", Credentials("neko@hunter.test"));
        Assert.Equal(HttpStatusCode.BadRequest, stranger.StatusCode);
        var problem = await stranger.Content.ReadFromJsonAsync<JsonElement>(Json);
        Assert.True(problem.GetProperty("errors").TryGetProperty(AuthGuards.RegistrationClosed, out _));

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/auth/register", Credentials(OwnerEmail))).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await client.PostAsJsonAsync("/api/auth/login?useCookies=true", Credentials(HunterApiFactory.AdminEmail))).StatusCode);
    }

    [Fact]
    public async Task Sign_in_is_limited_per_client_ip_behind_the_proxy()
    {
        await using var app = BehindProxy(("RateLimiting:SignInPerMinute", "3"));
        var client = app.CreateClient();

        for (var i = 0; i < 3; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await SignInFromAsync(client, "203.0.113.1")).StatusCode);

        var blocked = await SignInFromAsync(client, "203.0.113.1");
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal(AuthGuards.TooManyRequests, (await blocked.Content.ReadFromJsonAsync<JsonElement>(Json)).GetProperty("detail").GetString());
        Assert.True(blocked.Headers.Contains("Retry-After"));

        // Druga adresa ima svoj brojač.
        Assert.Equal(HttpStatusCode.Unauthorized, (await SignInFromAsync(client, "203.0.113.2")).StatusCode);
    }

    [Fact]
    public async Task Registration_is_limited_per_client_ip_behind_the_proxy()
    {
        await using var app = BehindProxy(("RateLimiting:RegistrationPerHour", "2"));
        var client = app.CreateClient();

        for (var i = 0; i < 2; i++)
            Assert.Equal(HttpStatusCode.OK, (await RegisterFromAsync(client, "203.0.113.9", $"novi{i}@hunter.test")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await RegisterFromAsync(client, "203.0.113.9", "novi2@hunter.test")).StatusCode);
    }

    [Fact]
    public async Task Account_is_locked_after_five_wrong_passwords()
    {
        var client = factory.CreateClient();
        const string email = "zakljucan@hunter.test";
        (await client.PostAsJsonAsync("/api/auth/register", Credentials(email))).EnsureSuccessStatusCode();

        for (var i = 0; i < 5; i++)
            await client.PostAsJsonAsync("/api/auth/login?useCookies=true", new { email, password = "pogresna-lozinka" });

        var correct = await client.PostAsJsonAsync("/api/auth/login?useCookies=true", Credentials(email));
        Assert.Equal(HttpStatusCode.Unauthorized, correct.StatusCode);
        Assert.Equal("LockedOut", (await correct.Content.ReadFromJsonAsync<JsonElement>(Json)).GetProperty("detail").GetString());
    }

    private WebApplicationFactory<Program> BehindProxy((string Key, string Value) limit) =>
        factory.WithWebHostBuilder(b => b.UseSetting("ForwardedHeaders:Enabled", "true").UseSetting(limit.Key, limit.Value));

    private static object Credentials(string email) => new { email, password = HunterApiFactory.Password };

    /// <summary>Prijava nepostojećeg naloga (401, bez zaključavanja), kako je prosledi Nginx za datu adresu klijenta.</summary>
    private static Task<HttpResponseMessage> SignInFromAsync(HttpClient client, string ip) =>
        client.SendAsync(FromIp(ip, "/api/auth/login?useCookies=true", Credentials("nepostoji@hunter.test")));

    private static Task<HttpResponseMessage> RegisterFromAsync(HttpClient client, string ip, string email) =>
        client.SendAsync(FromIp(ip, "/api/auth/register", Credentials(email)));

    private static HttpRequestMessage FromIp(string ip, string url, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-Forwarded-For", ip);
        return request;
    }
}
