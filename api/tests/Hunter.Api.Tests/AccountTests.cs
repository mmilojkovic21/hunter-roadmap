using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Hunter.Api.Data;
using Hunter.Core.Progress;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>Nalozi (faza 3): prijava, izolacija napretka po korisniku, Admin i preuzimanje starih podataka.</summary>
[Collection(ApiCollection.Name)]
public sealed class AccountTests(HunterApiFactory factory) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    public async Task InitializeAsync()
    {
        await factory.ResetProgressAsync();
        await HunterApiFactory.SignInAsync(factory.CreateClient(), HunterApiFactory.AdminEmail);   // vlasnik je Admin
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Api_requires_sign_in()
    {
        var anonymous = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/status")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsync("/api/chapters/1/steps/Lesson", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/api/health")).StatusCode);
    }

    [Fact]
    public async Task User_does_not_see_progress_of_another_user()
    {
        var ana = await SignedInAsync("ana@hunter.test");
        var bojan = await SignedInAsync("bojan@hunter.test");

        (await ana.PostAsync("/api/chapters/1/steps/Lesson", null)).EnsureSuccessStatusCode();

        var anaChapter = await ana.GetFromJsonAsync<ChapterView>("/api/chapters/1", Json);
        var bojanChapter = await bojan.GetFromJsonAsync<ChapterView>("/api/chapters/1", Json);
        Assert.Contains(Step.Lesson, anaChapter!.Completed);
        Assert.Empty(bojanChapter!.Completed);
        Assert.Equal(0, (await bojan.GetFromJsonAsync<StatusView>("/api/status", Json))!.Level.TotalXp);
        // Isti korak drugi korisnik može da završi i dobije svoj XP (jedinstveni indeks uključuje korisnika).
        Assert.Equal(HttpStatusCode.OK, (await bojan.PostAsync("/api/chapters/1/steps/Lesson", null)).StatusCode);
    }

    [Fact]
    public async Task Each_user_picks_own_active_pack()
    {
        var admin = await SignedInAsync(HunterApiFactory.AdminEmail);
        (await UploadAsync(admin, "drugi-paket")).EnsureSuccessStatusCode();
        var ana = await SignedInAsync("ana@hunter.test");

        (await ana.PostAsync("/api/packs/drugi-paket/activate", null)).EnsureSuccessStatusCode();

        Assert.Equal("drugi-paket", (await ana.GetFromJsonAsync<SettingsView>("/api/settings", Json))!.ActivePackId);
        Assert.Equal(HunterApiFactory.SeedPackId, (await admin.GetFromJsonAsync<SettingsView>("/api/settings", Json))!.ActivePackId);
    }

    [Fact]
    public async Task Only_admin_can_upload_packs()
    {
        var ana = await SignedInAsync("ana@hunter.test");

        Assert.False((await ana.GetFromJsonAsync<MeView>("/api/auth/me", Json))!.IsAdmin);
        Assert.Equal(HttpStatusCode.Forbidden, (await UploadAsync(ana, "anin-paket")).StatusCode);
    }

    [Fact]
    public async Task Upload_without_antiforgery_token_is_rejected()
    {
        var admin = await SignedInAsync(HunterApiFactory.AdminEmail);

        var response = await UploadAsync(admin, "bez-tokena", withToken: false);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Settings_without_existing_active_pack_fall_back_to_default_pack()
    {
        // Npr. preuzet red iz vremena pre naloga na svežoj bazi (ActivePackId null) ili obrisan paket.
        var ana = await SignedInAsync("ana@hunter.test");
        (await ana.GetAsync("/api/settings")).EnsureSuccessStatusCode();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<HunterDb>();
            await db.Database.ExecuteSqlAsync($"UPDATE \"Settings\" SET \"ActivePackId\" = NULL");
        }

        Assert.Equal(HttpStatusCode.OK, (await ana.GetAsync("/api/status")).StatusCode);
        Assert.Equal(HunterApiFactory.SeedPackId, (await ana.GetFromJsonAsync<SettingsView>("/api/settings", Json))!.ActivePackId);
    }

    [Fact]
    public async Task Sign_out_ends_the_session()
    {
        var ana = await SignedInAsync("ana@hunter.test");

        (await ana.PostAsync("/api/auth/logout", null)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await ana.GetAsync("/api/status")).StatusCode);
    }

    [Fact]
    public async Task First_account_becomes_admin_and_takes_over_progress_from_before_accounts()
    {
        // Stanje posle migracije AddAccounts: nema Admina, a stari napredak ima prazan UserId.
        var ownerId = await factory.UserIdAsync(HunterApiFactory.AdminEmail);
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
            await users.RemoveFromRoleAsync((await users.FindByIdAsync(ownerId))!, "Admin");
            // SQL-om, kao što ih ostavlja migracija: HunterDb.SaveChanges namerno odbija red bez korisnika.
            var db = scope.ServiceProvider.GetRequiredService<HunterDb>();
            var pack = HunterApiFactory.SeedPackId;
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO "StepCompletions" ("UserId", "PackId", "ChapterId", "Step", "CompletedAt") VALUES ('', {pack}, '1', 'Lesson', now());
                INSERT INTO "XpEvents" ("UserId", "PackId", "ChapterId", "Reason", "Amount", "CreatedAt") VALUES ('', {pack}, '1', 'Lesson', 50, now());
                INSERT INTO "Settings" ("UserId", "ActivePackId", "Theme", "Glow", "ReduceMotion", "DailyGoalMinutes", "PenaltyEnabled", "ScanLines")
                VALUES ('', {pack}, 'sistem', true, false, 90, true, true);
                """);
        }

        try
        {
            var first = await SignedInAsync("prvi@hunter.test");

            Assert.True((await first.GetFromJsonAsync<MeView>("/api/auth/me", Json))!.IsAdmin);
            Assert.Equal(50, (await first.GetFromJsonAsync<StatusView>("/api/status", Json))!.Level.TotalXp);
            Assert.Equal(90, (await first.GetFromJsonAsync<SettingsView>("/api/settings", Json))!.DailyGoalMinutes);
            // Novi kolačić već nosi ulogu: upload radi bez ponovne prijave.
            Assert.Equal(HttpStatusCode.OK, (await UploadAsync(first, "paket-vlasnika")).StatusCode);
        }
        finally
        {
            await using var scope = factory.Services.CreateAsyncScope();
            var users = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
            await users.DeleteAsync((await users.FindByEmailAsync("prvi@hunter.test"))!);
            await users.AddToRoleAsync((await users.FindByIdAsync(ownerId))!, "Admin");
        }
    }

    private async Task<HttpClient> SignedInAsync(string email)
    {
        var client = factory.CreateClient();
        await HunterApiFactory.SignInAsync(client, email);
        return client;
    }

    private static async Task<HttpResponseMessage> UploadAsync(HttpClient client, string packId, bool withToken = true)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(ApiTests.PackZip(packId));
        file.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(file, "file", "paket.zip");
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/packs") { Content = form };
        if (withToken)
            request.Headers.Add("X-XSRF-TOKEN", (await client.GetFromJsonAsync<AntiforgeryView>("/api/auth/antiforgery", Json))!.Token);
        return await client.SendAsync(request);
    }
}
