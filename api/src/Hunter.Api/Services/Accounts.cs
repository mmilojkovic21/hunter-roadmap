using System.Security.Claims;
using Hunter.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hunter.Api.Services;

/// <summary>Prijavljeni korisnik iz kolačića (claim NameIdentifier); null kad zahtev nije prijavljen.</summary>
public sealed class HttpCurrentUser(IHttpContextAccessor http) : ICurrentUser
{
    public string? Id => http.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier);
}

public static class SettingsStore
{
    /// <summary>
    /// Podešavanja prijavljenog korisnika (praćena, za izmenu). Prvi put se prave, a aktivan postaje
    /// najranije uvezen paket; posle toga korisnik bira sam, pa ponovni uvoz paketa ne menja njegov izbor.
    /// </summary>
    public static async Task<UserSettings> MySettingsAsync(this HunterDb db, CancellationToken ct)
    {
        var settings = await db.Settings.FirstOrDefaultAsync(ct);
        if (settings is not null)
        {
            // Preuzet red iz vremena pre naloga (na svežoj bazi bez paketa) ili obrisan paket: dodeli podrazumevani.
            if (settings.ActivePackId is null || !await db.Packs.AnyAsync(p => p.Id == settings.ActivePackId, ct))
            {
                settings.ActivePackId = await DefaultPackIdAsync(db, ct);
                if (settings.ActivePackId is not null) await db.SaveChangesAsync(ct);
            }
            return settings;
        }

        settings = new UserSettings { ActivePackId = await DefaultPackIdAsync(db, ct) };
        db.Settings.Add(settings);
        try
        {
            await db.SaveChangesAsync(ct);
            return settings;
        }
        catch (DbUpdateException)
        {
            // Dva prva zahteva istog korisnika u isto vreme: drugi upis udari u primarni ključ, pa se čita prvi.
            db.Entry(settings).State = EntityState.Detached;
            return await db.Settings.FirstAsync(ct);
        }
    }

    private static Task<string?> DefaultPackIdAsync(HunterDb db, CancellationToken ct) =>
        db.Packs.OrderBy(p => p.ImportedAt).ThenBy(p => p.Id).Select(p => (string?)p.Id).FirstOrDefaultAsync(ct);
}

/// <summary>
/// Vlasnik aplikacije: prvi nalog postaje Admin i preuzima napredak iz vremena pre naloga
/// (redovi kojima je migracija AddAccounts dala prazan UserId).
/// </summary>
public sealed class AccountService(HunterDb db, UserManager<IdentityUser> users, RoleManager<IdentityRole> roles)
{
    public const string AdminRole = "Admin";

    /// <summary>Ako Admin još ne postoji, ovaj korisnik to postaje i preuzima stare podatke. Vraća true kad se to desilo.</summary>
    public async Task<bool> EnsureOwnerAsync(IdentityUser user, CancellationToken ct)
    {
        if (await users.IsInRoleAsync(user, AdminRole)) return false;

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Dve prve prijave u isto vreme: zaključavanje do kraja transakcije pušta jednu po jednu, pa Admin bude samo jedan.
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(4242)", ct);
        if ((await users.GetUsersInRoleAsync(AdminRole)).Count > 0) return false;

        if (!await roles.RoleExistsAsync(AdminRole))
            await roles.CreateAsync(new IdentityRole(AdminRole));
        await users.AddToRoleAsync(user, AdminRole);

        // Prazan UserId znači „pre naloga” (podrazumevana vrednost iz migracije AddAccounts). Imena tabela su u kodu,
        // a id je parametar (ExecuteSqlAsync od interpolacije pravi @p0).
        var id = user.Id;
        FormattableString[] claims =
        [
            // Podešavanja su jedan red po korisniku: ako su vlasniku već napravljena nova, stara (preuzeta) imaju prednost.
            $"DELETE FROM \"Settings\" WHERE \"UserId\" = {id} AND EXISTS (SELECT 1 FROM \"Settings\" WHERE \"UserId\" = '')",
            $"UPDATE \"Settings\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"StepCompletions\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"TestAttempts\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"XpEvents\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"DailyQuests\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"BossAttempts\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"RegionClears\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"PenaltySkips\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
            $"UPDATE \"StatPoints\" SET \"UserId\" = {id} WHERE \"UserId\" = ''",
        ];
        foreach (var sql in claims) await db.Database.ExecuteSqlAsync(sql, ct);

        await tx.CommitAsync(ct);
        return true;
    }
}
