using System.Text.Json.Serialization;
using Hunter.Api;
using Hunter.Api.Data;
using Hunter.Api.Services;
using Hunter.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<HunterDb>(o =>
    o.UseNpgsql(builder.Configuration.GetConnectionString("Db")
        ?? throw new InvalidOperationException("Nedostaje ConnectionStrings:Db")));

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(_ =>
{
    // Dan za niz učenja računa se po tvom vremenu, ne po UTC-u servera.
    var id = builder.Configuration["Hunter:TimeZone"] ?? "Europe/Belgrade";
    try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
    catch (TimeZoneNotFoundException) { return TimeZoneInfo.Utc; }
});
builder.Services.AddSingleton<PackCatalog>();   // singleton: keš paketa (vidi komentar u klasi)
builder.Services.AddScoped<PackImporter>();
builder.Services.AddScoped<ProgressService>();
builder.Services.AddScoped<AccountService>();
builder.Services.AddScoped<ArenaService>();
builder.Services.AddScoped<SimulationService>();
builder.Services.AddScoped<InventoryService>();
builder.Services.AddScoped<ShadowService>();

// ---------- nalozi (faza 3) ----------
// Identity sa kolačićem: frontend i API su na istoj adresi (nginx), pa nema CORS-a ni tokena u JavaScript-u.
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
builder.Services.AddIdentityApiEndpoints<IdentityUser>(o =>
    {
        // Dužina umesto obaveznih znakova (NIST SP 800-63B); lockout posle 5 promašaja (podrazumevano).
        o.Password.RequiredLength = 8;
        o.Password.RequireDigit = false;
        o.Password.RequireUppercase = false;
        o.Password.RequireLowercase = false;
        o.Password.RequireNonAlphanumeric = false;
        o.User.RequireUniqueEmail = true;
    })
    .AddRoles<IdentityRole>()
    .AddEntityFrameworkStores<HunterDb>();
builder.Services.ConfigureApplicationCookie(o =>
{
    o.Cookie.Name = "hunter.auth";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Strict;            // kolačić ne ide uz zahteve sa drugih sajtova
    o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;  // lokalno je HTTP; iza HTTPS-a postaje Secure
    o.ExpireTimeSpan = TimeSpan.FromDays(30);
    o.SlidingExpiration = true;
    // API ne preusmerava na stranicu za prijavu: vraća 401/403, a frontend sam prikaže Prijavu.
    o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
});
builder.Services.AddAuthorizationBuilder()
    .AddPolicy(AccountService.AdminRole, p => p.RequireRole(AccountService.AdminRole));
builder.Services.AddAntiforgery(o =>
{
    o.HeaderName = "X-XSRF-TOKEN";
    o.Cookie.Name = "hunter.xsrf";
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;  // podrazumevano nikad nije Secure; iza HTTPS-a jeste
});

// Iza Nginx-a na serveru (faza 4) aplikacija vidi HTTP i adresu proksija. X-Forwarded-Proto i -For joj kažu
// originalnu šemu i klijenta, pa kolačići dobijaju Secure, a ograničenje po IP-u vidi pravog korisnika (vodič, pogl. 37).
// Port aplikacije je objavljen samo na 127.0.0.1, pa do nje stiže samo taj proksi: zato se liste pouzdanih
// proksija prazne (podrazumevano se veruje samo loopback-u, a Nginx dolazi preko Docker mreže).
// Isključeno podrazumevano: lokalno bi svako mogao da pošalje ta zaglavlja.
var behindProxy = builder.Configuration.GetValue<bool>("ForwardedHeaders:Enabled");
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = 1;          // samo poslednja adresa u X-Forwarded-For (ona koju je dopisao Nginx), ne ono što je klijent poslao
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
});
builder.Services.AddAuthRateLimit(builder.Configuration);   // prijava i registracija po IP-u, samo iza proksija
// Ključevi kojima je kolačić šifrovan: u kontejneru moraju u volumen, inače svaki rebuild odjavi sve korisnike.
if (builder.Configuration["Hunter:KeysPath"] is { Length: > 0 } keysPath)
    builder.Services.AddDataProtection().PersistKeysToFileSystem(new DirectoryInfo(keysPath)).SetApplicationName("hunter-roadmap");

builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();            // greške kao ProblemDetails, bez stack trace-a u produkciji
builder.Services.AddHealthChecks();

var app = builder.Build();

if (behindProxy)
{
    app.UseForwardedHeaders();   // prvi, da svi posle njega vide pravu šemu i IP
    // Preusmerenje sa HTTP-a na HTTPS radi Nginx; browser se ovim upućuje da ostane na HTTPS-u.
    app.UseHsts();
}
app.UseExceptionHandler();
app.UseStatusCodePages();
// Jezik zahteva (sr/en) iz Accept-Language; frontend ga šalje uvek, bez zaglavlja je srpski. Lambda je async, da
// AsyncLocal važi samo za ovaj zahtev.
app.Use(async (http, next) =>
{
    Lang.Set(http.Request.Headers.AcceptLanguage);
    await next(http);
});
// Izgrađeni React u produkciji (jedan kontejner, faza 4); lokalno wwwroot ne postoji.
app.UseStaticFiles(SpaFiles.Assets);
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.UseAntiforgery();

// Baza i seed pri pokretanju. Migracije (a ne EnsureCreated) jer EnsureCreated ne ume
// da izmeni postojeću šemu, a nove funkcije dodaju tabele i kolone (vodič, pogl. 12).
// Ponavljanje pokušaja: u docker compose-u API može da krene pre nego što baza primi veze.
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<HunterDb>();
    var log = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    for (var attempt = 1; ; attempt++)
    {
        try
        {
            await db.Database.MigrateAsync();
            break;
        }
        catch (Exception ex) when (attempt < 10)
        {
            log.LogWarning("Baza još nije spremna ({Message}), pokušaj {Attempt}/10", ex.Message, attempt);
            await Task.Delay(TimeSpan.FromSeconds(2));
        }
    }
    var seedPath = app.Configuration["Hunter:PacksPath"] ?? Path.Combine(AppContext.BaseDirectory, "packs");
    await scope.ServiceProvider.GetRequiredService<PackImporter>().SeedFromFolderAsync(seedPath, CancellationToken.None);
}

app.MapHealthChecks("/api/health");
app.MapHunterApi();
// Nepoznata API adresa je 404, ne React stranica; svaka druga adresa bez ekstenzije je ruta React Router-a.
app.Map("/api/{**path}", () => Results.NotFound()).ExcludeFromDescription();
app.MapFallbackToFile("index.html", SpaFiles.IndexPage);

app.Run();

public partial class Program;   // za integracione testove (WebApplicationFactory), faza 2
