using System.Net;
using System.Net.Http.Json;
using Hunter.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;
using Xunit;

namespace Hunter.Api.Tests;

/// <summary>
/// Pravi API (Program.cs) nad pravom PostgreSQL bazom u kontejneru.
/// Pri startu API primeni migracije i uveze primer paket iz packs/, kao u produkciji.
/// Jedna baza za sve testove (brže od kontejnera po testu); <see cref="ResetProgressAsync"/> briše napredak između testova.
/// </summary>
public sealed class HunterApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string SeedPackId = "primer-filozofija";
    public const string Password = "lozinka-za-test";

    /// <summary>Vlasnik: prvi nalog u bazi, pa postaje Admin (AccountService.EnsureOwnerAsync).</summary>
    public const string AdminEmail = "vlasnik@hunter.test";

    /// <summary>Sadržaj lažnog index.html u wwwroot-u, da test prepozna React stranicu.</summary>
    public const string IndexHtml = "<!doctype html><title>hunter-spa</title>";

    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder("postgres:17").Build();

    // Mali wwwroot kao u produkcijskom image-u (deploy/Dockerfile): index.html i jedan fajl u /assets.
    private readonly DirectoryInfo _webRoot = Directory.CreateTempSubdirectory("hunter-wwwroot-");

    public async Task InitializeAsync() => await _db.StartAsync();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await base.DisposeAsync();
        await _db.DisposeAsync();
        _webRoot.Delete(recursive: true);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // "Testing" umesto "Development": appsettings.Development.json bi ubacio localhost bazu.
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Db", _db.GetConnectionString());
        builder.UseSetting("Hunter:PacksPath", Path.Combine(AppContext.BaseDirectory, "packs"));
        File.WriteAllText(Path.Combine(_webRoot.FullName, "index.html"), IndexHtml);
        Directory.CreateDirectory(Path.Combine(_webRoot.FullName, "assets"));
        File.WriteAllText(Path.Combine(_webRoot.FullName, "assets", "index-abc123.js"), "console.log(1)");
        builder.UseWebRoot(_webRoot.FullName);
    }

    /// <summary>
    /// Briše napredak svih korisnika, podešavanja, ostale pakete i naloge osim vlasnika. Van zahteva nema
    /// prijavljenog korisnika, pa query filter ne bi vratio ništa: zato IgnoreQueryFilters.
    /// Podešavanja se posle prave iznova, sa seed paketom kao aktivnim (jedini preostali paket).
    /// </summary>
    public async Task ResetProgressAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<HunterDb>();
        await db.XpEvents.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.DailyQuests.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.StatPoints.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.BossAttempts.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.RegionClears.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.PenaltySkips.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.StepCompletions.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.TestAttempts.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.Settings.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.CardRatings.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.StarStories.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.Simulations.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.ItemUses.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.Shadows.IgnoreQueryFilters().ExecuteDeleteAsync();
        await db.Packs.Where(p => p.Id != SeedPackId).ExecuteDeleteAsync();
        await db.Users.Where(u => u.Email != AdminEmail).ExecuteDeleteAsync();
    }

    /// <summary>Napravi nalog (ako ga nema) i prijavi klijent kolačićem; /me pri prvoj prijavi vlasnika daje mu Admin.</summary>
    public static async Task SignInAsync(HttpClient client, string email)
    {
        var register = await client.PostAsJsonAsync("/api/auth/register", new { email, password = Password });
        if (register.StatusCode != HttpStatusCode.OK && register.StatusCode != HttpStatusCode.BadRequest)
            register.EnsureSuccessStatusCode();   // 400 = nalog već postoji
        (await client.PostAsJsonAsync("/api/auth/login?useCookies=true", new { email, password = Password })).EnsureSuccessStatusCode();
        (await client.GetAsync("/api/auth/me")).EnsureSuccessStatusCode();
    }

    public async Task<string> UserIdAsync(string email)
    {
        await using var scope = Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
        return (await users.FindByEmailAsync(email))!.Id;
    }

    /// <summary>XP vlasnika za svaki od prethodnih <paramref name="days"/> dana (niz dana), upisano direktno.</summary>
    public async Task SeedXpDaysAsync(int days)
    {
        var owner = await UserIdAsync(AdminEmail);
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<HunterDb>();
        for (var i = 1; i <= days; i++)
            db.XpEvents.Add(new XpEvent { UserId = owner, PackId = SeedPackId, Reason = "Lesson", Amount = 10, CreatedAt = DateTimeOffset.UtcNow.AddDays(-i) });
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// Stanje za kazneni zadatak: test poglavlja 1 položen juče (sa jednom greškom, pa je slaba tačka)
    /// i jučerašnji dnevni zadatak, završen ili ne. Upisuje se direktno, jer API ne ume da „vrati sat”.
    /// </summary>
    public async Task SeedPenaltyAsync(bool yesterdayCompleted)
    {
        var owner = await UserIdAsync(AdminEmail);   // van zahteva nema prijave, pa se vlasnik reda upisuje sam
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<HunterDb>();
        var zone = scope.ServiceProvider.GetRequiredService<TimeZoneInfo>();
        var yesterdayAt = DateTimeOffset.UtcNow.AddDays(-1);
        var yesterday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(yesterdayAt, zone).DateTime);

        db.StepCompletions.Add(new StepCompletion { UserId = owner, PackId = SeedPackId, ChapterId = "1", Step = "Test", CompletedAt = yesterdayAt });
        db.XpEvents.Add(new XpEvent { UserId = owner, PackId = SeedPackId, ChapterId = "1", Reason = "Test", Amount = 80, CreatedAt = yesterdayAt });   // juče je bilo učenja (niz)
        db.TestAttempts.Add(new TestAttempt
        {
            UserId = owner, PackId = SeedPackId, ChapterId = "1", CorrectCount = 1, Total = 2, Percent = 50, Passed = true,
            WrongQuestions = [0], CreatedAt = yesterdayAt
        });
        db.DailyQuests.Add(new DailyQuest
        {
            UserId = owner, PackId = SeedPackId, Day = yesterday, CreatedAt = yesterdayAt,
            CompletedAt = yesterdayCompleted ? yesterdayAt : null,
            Tasks = [new DailyQuestTask { Order = 0, ChapterId = "1", Step = "Lesson", Minutes = 9 }]
        });
        await db.SaveChangesAsync();
    }
}

/// <summary>Svi API testovi dele jednu bazu, pa se izvršavaju redom (xUnit ne paralelizuje unutar kolekcije).</summary>
[CollectionDefinition(Name)]
public sealed class ApiCollection : ICollectionFixture<HunterApiFactory>
{
    public const string Name = "api";
}
