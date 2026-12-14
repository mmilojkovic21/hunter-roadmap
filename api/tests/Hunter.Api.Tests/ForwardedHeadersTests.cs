using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>
/// Iza Nginx-a na serveru (faza 4) aplikaciji stiže HTTP, a X-Forwarded-Proto kaže da je korisnik na HTTPS-u.
/// Kad je ForwardedHeaders:Enabled uključeno, kolačići prijave i antiforgery-ja dobijaju Secure i šalje se HSTS;
/// bez toga (lokalno) zaglavlje se ne poštuje, jer bi ga svako mogao poslati.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class ForwardedHeadersTests(HunterApiFactory factory) : IAsyncLifetime
{
    // Ne localhost: HSTS se namerno ne šalje za localhost.
    private static readonly WebApplicationFactoryClientOptions ClientOptions = new()
    {
        HandleCookies = false,
        BaseAddress = new Uri("http://hunter.test"),
    };

    public Task InitializeAsync() => factory.ResetProgressAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Behind_the_proxy_https_from_the_proxy_makes_cookies_secure_and_sends_hsts()
    {
        await using var behindProxy = factory.WithWebHostBuilder(b => b.UseSetting("ForwardedHeaders:Enabled", "true"));
        var client = behindProxy.CreateClient(ClientOptions);

        var login = await RegisterAndSignInAsync(client, "proksi@hunter.test");
        var auth = SetCookie(login, "hunter.auth");
        Assert.Contains("secure", auth, StringComparison.OrdinalIgnoreCase);
        Assert.True(login.Headers.Contains("Strict-Transport-Security"));

        using var tokenRequest = ViaProxy(HttpMethod.Get, "/api/auth/antiforgery");
        tokenRequest.Headers.Add("Cookie", auth.Split(';')[0]);
        var token = await client.SendAsync(tokenRequest);
        token.EnsureSuccessStatusCode();
        Assert.Contains("secure", SetCookie(token, "hunter.xsrf"), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Without_the_setting_the_forwarded_scheme_is_ignored()
    {
        var client = factory.CreateClient(ClientOptions);

        var login = await RegisterAndSignInAsync(client, "lokalno@hunter.test");

        Assert.DoesNotContain("secure", SetCookie(login, "hunter.auth"), StringComparison.OrdinalIgnoreCase);
        Assert.False(login.Headers.Contains("Strict-Transport-Security"));
    }

    /// <summary>Zahtev kakav šalje Nginx sa servera: korisnik je došao preko HTTPS-a sa svoje adrese.</summary>
    private static HttpRequestMessage ViaProxy(HttpMethod method, string url)
    {
        var request = new HttpRequestMessage(method, url);
        request.Headers.Add("X-Forwarded-Proto", "https");
        request.Headers.Add("X-Forwarded-For", "203.0.113.7");
        return request;
    }

    private static async Task<HttpResponseMessage> RegisterAndSignInAsync(HttpClient client, string email)
    {
        var credentials = new { email, password = HunterApiFactory.Password };
        using var register = ViaProxy(HttpMethod.Post, "/api/auth/register");
        register.Content = JsonContent.Create(credentials);
        (await client.SendAsync(register)).EnsureSuccessStatusCode();

        var login = ViaProxy(HttpMethod.Post, "/api/auth/login?useCookies=true");
        login.Content = JsonContent.Create(credentials);
        var response = await client.SendAsync(login);
        response.EnsureSuccessStatusCode();
        return response;
    }

    private static string SetCookie(HttpResponseMessage response, string name) =>
        Assert.Single(response.Headers.GetValues("Set-Cookie"), c => c.StartsWith(name + "=", StringComparison.Ordinal));
}
