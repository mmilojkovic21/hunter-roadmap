using Hunter.Api.Data;
using Hunter.Api.Services;
using Hunter.Core;
using Hunter.Core.Packs;
using Hunter.Core.Progress;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hunter.Api;

public static class Endpoints
{
    private static readonly HashSet<string> Themes = ["sistem", "monarh", "crveni", "zlatni"];

    public static void MapHunterApi(this WebApplication app)
    {
        // ---------- accounts ----------
        // Identity's endpoints (register, login, refresh, manage); login with ?useCookies=true sets the
        // HttpOnly auth cookie. Frontend and API share one origin behind nginx, so a cookie beats a JWT in
        // localStorage, which any XSS could read (guide, ch. 15).
        // Registration can be closed (Hunter:RegistrationOpen) except for the configured Admin email; sign-in and
        // registration are rate-limited per client IP behind the proxy (AuthGuards). Identity locks an account
        // after 5 wrong passwords.
        var auth = app.MapGroup("/api/auth").WithRegistrationGate();
        auth.MapIdentityApi<IdentityUser>();

        // Who is signed in. The owner becomes Admin: the account with Hunter:AdminEmail on a public instance,
        // otherwise the first account ever, which also takes over the progress made before accounts existed.
        // The cookie is then reissued so it carries the new role.
        auth.MapGet("/me", async Task<Results<Ok<MeView>, UnauthorizedHttpResult>> (
            HttpContext http, UserManager<IdentityUser> users, SignInManager<IdentityUser> signIn, AccountService accounts, CancellationToken ct) =>
        {
            if (await users.GetUserAsync(http.User) is not { } user) return TypedResults.Unauthorized();
            if (await accounts.EnsureOwnerAsync(user, ct)) await signIn.RefreshSignInAsync(user);
            return TypedResults.Ok(new MeView(user.Email ?? user.UserName ?? "", await users.IsInRoleAsync(user, AccountService.AdminRole)));
        }).RequireAuthorization();

        auth.MapPost("/logout", async (SignInManager<IdentityUser> signIn) =>
        {
            await signIn.SignOutAsync();
            return TypedResults.NoContent();
        }).RequireAuthorization();

        // Antiforgery token for form posts (pack upload). The cookie now carries identity, so a foreign site
        // could post a form with it; the token in the X-XSRF-TOKEN header proves the request came from our page.
        auth.MapGet("/antiforgery", (HttpContext http, IAntiforgery antiforgery) =>
            TypedResults.Ok(new AntiforgeryView(antiforgery.GetAndStoreTokens(http).RequestToken!))).RequireAuthorization();

        // Everything else needs a signed-in user; the query filter in HunterDb then shows only their rows.
        var api = app.MapGroup("/api").RequireAuthorization();

        // ---------- packs ----------
        api.MapGet("/packs", (ProgressService s, CancellationToken ct) => s.ListPacksAsync(ct));

        api.MapPost("/packs", async Task<Results<Ok<PackSummary>, ValidationProblem, BadRequest<string>>> (
            IFormFile file, PackImporter importer, ProgressService s, CancellationToken ct) =>
        {
            if (file.Length is 0 or > PackReader.MaxZipBytes) return TypedResults.BadRequest(Lang.Tr("Fajl je prazan ili veći od 20 MB.", "The file is empty or larger than 20 MB."));
            if (!file.FileName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) return TypedResults.BadRequest(Lang.Tr("Očekuje se .zip paket.", "A .zip pack is expected."));

            await using var stream = file.OpenReadStream();
            var result = PackReader.FromZip(stream);
            if (!result.Success)
                return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["pack"] = result.Errors.ToArray() });

            await importer.ImportAsync(result.Pack!, ct);
            var summary = (await s.ListPacksAsync(ct)).First(p => p.Id == result.Pack!.Pack.Id);
            return TypedResults.Ok(summary);
        })
        // Packs are shared by every user, so only an Admin may add or replace one. Antiforgery stays on (the default
        // for form endpoints): the request must carry the token from /api/auth/antiforgery.
        .RequireAuthorization(AccountService.AdminRole);

        api.MapPost("/packs/{id}/activate", async Task<Results<NoContent, NotFound>> (string id, HunterDb db, CancellationToken ct) =>
        {
            if (!await db.Packs.AnyAsync(p => p.Id == id, ct)) return TypedResults.NotFound();
            // Each user picks their own active pack; packs themselves are shared.
            var settings = await db.MySettingsAsync(ct);
            settings.ActivePackId = id;
            await db.SaveChangesAsync(ct);
            return TypedResults.NoContent();
        });

        // ---------- status, map, chapters ----------
        api.MapGet("/status", async Task<Results<Ok<StatusView>, NotFound>> (ProgressService s, CancellationToken ct) =>
            await s.GetStatusAsync(ct) is { } v ? TypedResults.Ok(v) : TypedResults.NotFound());

        api.MapGet("/map", async Task<Results<Ok<MapView>, NotFound>> (ProgressService s, CancellationToken ct) =>
            await s.GetMapAsync(ct) is { } v ? TypedResults.Ok(v) : TypedResults.NotFound());

        api.MapGet("/chapters/{id}", async Task<Results<Ok<ChapterView>, NotFound>> (string id, ProgressService s, CancellationToken ct) =>
            await s.GetChapterAsync(id, ct) is { } v ? TypedResults.Ok(v) : TypedResults.NotFound());

        api.MapPost("/chapters/{id}/steps/{step}", async Task<Results<Ok<XpResult>, BadRequest<string>>> (
            string id, Step step, ProgressService s, CancellationToken ct) =>
        {
            var (result, error) = await s.CompleteStepAsync(id, step, ct);
            return result is not null ? TypedResults.Ok(result) : TypedResults.BadRequest(error!);
        });

        api.MapPost("/chapters/{id}/test", async Task<Results<Ok<TestResultView>, BadRequest<string>>> (
            string id, SubmitTestRequest body, ProgressService s, CancellationToken ct) =>
        {
            var (result, error) = await s.SubmitTestAsync(id, body.Answers ?? [], ct);
            return result is not null ? TypedResults.Ok(result) : TypedResults.BadRequest(error!);
        });

        // ---------- region boss test ----------
        api.MapPost("/regions/{code}/boss", async Task<Results<Ok<BossView>, BadRequest<string>>> (
            string code, ProgressService s, CancellationToken ct) =>
        {
            var (result, error) = await s.StartBossAsync(code, ct);
            return result is not null ? TypedResults.Ok(result) : TypedResults.BadRequest(error!);
        });

        api.MapPost("/boss/{attemptId:long}", async Task<Results<Ok<BossResultView>, BadRequest<string>>> (
            long attemptId, SubmitTestRequest body, ProgressService s, CancellationToken ct) =>
        {
            var (result, error) = await s.SubmitBossAsync(attemptId, body.Answers ?? [], ct);
            return result is not null ? TypedResults.Ok(result) : TypedResults.BadRequest(error!);
        });

        // ---------- free points ----------
        api.MapPost("/stats/{key}/points", async Task<Results<Ok<AllocatePointResult>, BadRequest<string>>> (
            string key, ProgressService s, CancellationToken ct) =>
        {
            var (result, error) = await s.AllocatePointAsync(key, ct);
            return result is not null ? TypedResults.Ok(result) : TypedResults.BadRequest(error!);
        });

        // Skipping the penalty quest: breaks the streak at once (StreakRules), with no other penalty.
        api.MapPost("/penalty/skip", async Task<Results<Ok<PenaltySkipResult>, Conflict<string>>> (ProgressService s, CancellationToken ct) =>
        {
            var (result, error) = await s.SkipPenaltyAsync(ct);
            return result is not null ? TypedResults.Ok(result) : TypedResults.Conflict(error!);
        });

        // ---------- interview arena ----------
        // Today's review queue (optionally one area = one pack stat) and readiness per area (guide, ch. 43, 48).
        api.MapGet("/arena", async Task<Results<Ok<ArenaView>, NotFound>> (string? area, ArenaService s, CancellationToken ct) =>
            await s.GetAsync(area, ct) is { } v ? TypedResults.Ok(v) : TypedResults.NotFound());

        // A rating is an event; the card's interval and due day are replayed from its ratings (ReviewRules).
        // XP comes from ProgressService (small, capped per day), so the arena service stays free of XP rules.
        api.MapPost("/arena/cards/{key}/rate", async Task<Results<Ok<RateCardResult>, NotFound>> (
            string key, RateCardRequest body, ArenaService arena, ProgressService progress, CancellationToken ct) =>
        {
            if (await arena.RateAsync(key, body.Rating, ct) is not { } r) return TypedResults.NotFound();
            var xp = await progress.ArenaRatedAsync(r.ChapterId, r.FirstToday, ct);
            return TypedResults.Ok(new RateCardResult(r.Key, r.IntervalDays, r.DueOn, xp, r.ShadowDissolved));
        });

        // ---------- interview simulation ----------
        // 45 minutes: 10 cards from every area (weakest first), one whiteboard task, one STAR story; self-assessed.
        api.MapPost("/simulations", async Task<Results<Ok<SimulationView>, NotFound>> (SimulationService s, CancellationToken ct) =>
            await s.StartAsync(ct) is { } v ? TypedResults.Ok(v) : TypedResults.NotFound());

        api.MapPost("/simulations/{id:long}/finish", async Task<Results<Ok<SimulationReport>, NotFound, Conflict<string>, BadRequest<string>>> (
            long id, FinishSimulationRequest body, SimulationService s, CancellationToken ct) =>
        {
            var (report, error) = await s.FinishAsync(id, body, ct);
            return error switch
            {
                SimulationService.FinishError.NotFound => TypedResults.NotFound(),
                SimulationService.FinishError.AlreadyFinished => TypedResults.Conflict(Lang.Tr("Simulacija je već završena.", "This simulation is already finished.")),
                SimulationService.FinishError.WrongCount => TypedResults.BadRequest(Lang.Tr("Treba ocena za svaku karticu simulacije.", "Every simulation card needs a rating.")),
                _ => TypedResults.Ok(report!),
            };
        });

        // Finished simulations, newest first: progress per area over time.
        api.MapGet("/simulations", (SimulationService s, CancellationToken ct) => s.HistoryAsync(ct));

        // ---------- STAR stories ----------
        // Personal answers to "tell me about a time when..." (guide, ch. 43); per user through the query filter.
        api.MapGet("/stories", async (HunterDb db, CancellationToken ct) =>
            (await db.StarStories.AsNoTracking().OrderByDescending(x => x.UpdatedAt).ToListAsync(ct)).Select(ToView).ToList());

        api.MapPost("/stories", async Task<Results<Created<StarStoryView>, ValidationProblem>> (
            SaveStarStoryRequest body, HunterDb db, TimeProvider clock, CancellationToken ct) =>
        {
            if (ValidateStory(body) is { } errors) return TypedResults.ValidationProblem(errors);
            var story = new StarStory { Title = "" };
            Apply(story, body, clock);
            db.StarStories.Add(story);
            await db.SaveChangesAsync(ct);
            return TypedResults.Created($"/api/stories/{story.Id}", ToView(story));
        });

        api.MapPut("/stories/{id:long}", async Task<Results<Ok<StarStoryView>, NotFound, ValidationProblem>> (
            long id, SaveStarStoryRequest body, HunterDb db, TimeProvider clock, CancellationToken ct) =>
        {
            if (ValidateStory(body) is { } errors) return TypedResults.ValidationProblem(errors);
            // Another user's story is "not found": the query filter hides it, so there is nothing to tell apart.
            if (await db.StarStories.FirstOrDefaultAsync(x => x.Id == id, ct) is not { } story) return TypedResults.NotFound();
            Apply(story, body, clock);
            await db.SaveChangesAsync(ct);
            return TypedResults.Ok(ToView(story));
        });

        api.MapDelete("/stories/{id:long}", async Task<Results<NoContent, NotFound>> (long id, HunterDb db, CancellationToken ct) =>
            await db.StarStories.Where(x => x.Id == id).ExecuteDeleteAsync(ct) > 0 ? TypedResults.NoContent() : TypedResults.NotFound());

        // ---------- shadow army ----------
        // Mastered chapters become shadows: their cards climb to 60 days, and a shadow is as strong as the cards that hold.
        api.MapGet("/shadows", async Task<Results<Ok<ShadowArmyView>, NotFound>> (ShadowService s, CancellationToken ct) =>
            await s.GetAsync(ct) is { } v ? TypedResults.Ok(v) : TypedResults.NotFound());

        // Extraction is a manual action (and an event), only for a chapter that meets ShadowRules.IsReady.
        api.MapPost("/shadows/{chapterId}/extract", async Task<Results<Ok<ShadowView>, Conflict<string>>> (
            string chapterId, ShadowService s, CancellationToken ct) =>
        {
            var (shadow, error) = await s.ExtractAsync(chapterId, ct);
            return shadow is not null ? TypedResults.Ok(shadow) : TypedResults.Conflict(error!);
        });

        // ---------- inventory ----------
        // Titles, badges and items are computed from events (InventoryRules): nothing to buy, nothing random.
        api.MapGet("/inventory", async Task<Results<Ok<InventoryView>, NotFound>> (InventoryService s, CancellationToken ct) =>
            await s.GetAsync(ct) is { } v ? TypedResults.Ok(v) : TypedResults.NotFound());

        api.MapPut("/inventory/title", async Task<Results<NoContent, BadRequest<string>>> (EquipTitleRequest body, InventoryService s, CancellationToken ct) =>
            await s.EquipAsync(body.Key, ct) ? TypedResults.NoContent() : TypedResults.BadRequest(Lang.Tr("Ta titula još nije osvojena.", "You haven't earned that title yet.")));

        api.MapPost("/inventory/focus-stone", async Task<Results<NoContent, Conflict<string>>> (InventoryService s, CancellationToken ct) =>
            await s.UseFocusStoneAsync(ct) ? TypedResults.NoContent() : TypedResults.Conflict(Lang.Tr("Nema kamena fokusa ili je jedan već aktivan.", "You have no focus stone, or one is already active.")));

        // A postponement token: today's penalty review moves to tomorrow and, unlike skipping, the streak stays.
        api.MapPost("/penalty/postpone", async Task<Results<Ok<PenaltySkipResult>, Conflict<string>>> (ProgressService s, CancellationToken ct) =>
        {
            var (result, error) = await s.PostponePenaltyAsync(ct);
            return result is not null ? TypedResults.Ok(result) : TypedResults.Conflict(error!);
        });

        // ---------- settings ----------
        api.MapGet("/settings", async (HunterDb db, CancellationToken ct) =>
        {
            var s = await db.MySettingsAsync(ct);
            return new SettingsView(s.ActivePackId, s.Theme, s.Glow, s.ReduceMotion, s.DailyGoalMinutes, s.PenaltyEnabled, s.ScanLines);
        });

        api.MapPut("/settings", async Task<Results<Ok<SettingsView>, BadRequest<string>>> (SettingsView body, HunterDb db, CancellationToken ct) =>
        {
            if (!Themes.Contains(body.Theme)) return TypedResults.BadRequest(Lang.Tr($"Nepoznata tema '{body.Theme}'.", $"Unknown theme '{body.Theme}'."));
            if (body.DailyGoalMinutes is < 10 or > 600) return TypedResults.BadRequest(Lang.Tr("Dnevni cilj mora biti 10–600 minuta.", "The daily goal must be 10–600 minutes."));
            var s = await db.MySettingsAsync(ct);
            s.Theme = body.Theme;
            s.Glow = body.Glow;
            s.ReduceMotion = body.ReduceMotion;
            s.DailyGoalMinutes = body.DailyGoalMinutes;
            s.PenaltyEnabled = body.PenaltyEnabled;
            s.ScanLines = body.ScanLines;
            await db.SaveChangesAsync(ct);
            return TypedResults.Ok(new SettingsView(s.ActivePackId, s.Theme, s.Glow, s.ReduceMotion, s.DailyGoalMinutes, s.PenaltyEnabled, s.ScanLines));
        });
    }

    private static StarStoryView ToView(StarStory s) => new(s.Id, s.Title, s.Situation, s.Task, s.Action, s.Result, s.UpdatedAt);

    private static void Apply(StarStory story, SaveStarStoryRequest body, TimeProvider clock)
    {
        story.Title = body.Title!.Trim();
        story.Situation = body.Situation?.Trim() ?? "";
        story.Task = body.Task?.Trim() ?? "";
        story.Action = body.Action?.Trim() ?? "";
        story.Result = body.Result?.Trim() ?? "";
        story.UpdatedAt = clock.GetUtcNow();
    }

    /// <summary>Title is required; every part has a length limit (the messages are shown in the UI, so they follow its language).</summary>
    private static Dictionary<string, string[]>? ValidateStory(SaveStarStoryRequest b)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(b.Title)) errors["title"] = [Lang.Tr("Naslov priče je obavezan.", "The story needs a title.")];
        else if (b.Title.Trim().Length > StarStory.TitleMax) errors["title"] = [Lang.Tr($"Naslov može imati najviše {StarStory.TitleMax} znakova.", $"The title can have at most {StarStory.TitleMax} characters.")];
        foreach (var (field, value) in new[] { ("situation", b.Situation), ("task", b.Task), ("action", b.Action), ("result", b.Result) })
            if (value?.Trim().Length > StarStory.PartMax) errors[field] = [Lang.Tr($"Najviše {StarStory.PartMax} znakova.", $"At most {StarStory.PartMax} characters.")];
        return errors.Count > 0 ? errors : null;
    }
}
