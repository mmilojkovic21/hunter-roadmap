using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Hunter.Api.Data;

// Sadržaj paketa (struktura i poglavlja) čuva se kao JSON (jsonb) jer se samo čita u celini.
// Napredak (koraci, testovi, XP) su prave tabele jer se po njima filtrira i sabira.
// Napredak pripada korisniku (IUserOwned): paketi su zajednički, a koraci, XP i podešavanja su lični.

/// <summary>
/// Red koji pripada jednom korisniku. HunterDb ga filtrira po prijavljenom korisniku (global query filter)
/// i sam upisuje UserId pri dodavanju, pa nijedan upit u servisima ne mora (ni ne može da zaboravi) da filtrira.
/// </summary>
public interface IUserOwned
{
    string UserId { get; set; }
}

public class PackEntity
{
    public required string Id { get; set; }
    public required string Title { get; set; }
    public string Description { get; set; } = "";
    public string Language { get; set; } = "";
    public string Version { get; set; } = "";
    public string? Author { get; set; }
    public int ChapterCount { get; set; }
    public required string PackJson { get; set; }      // ceo pack.json (struktura, statistike, XP pravila)
    public DateTimeOffset ImportedAt { get; set; }
    public List<ChapterEntity> Chapters { get; set; } = [];
}

public class ChapterEntity
{
    public required string PackId { get; set; }
    public required string Id { get; set; }
    public int Order { get; set; }
    public required string Title { get; set; }
    public required string ContentJson { get; set; }   // jedno poglavlje iz chapters.json
}

public class StepCompletion : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string ChapterId { get; set; }
    public required string Step { get; set; }
    public DateTimeOffset CompletedAt { get; set; }
}

public class TestAttempt : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string ChapterId { get; set; }
    public int CorrectCount { get; set; }
    public int Total { get; set; }
    public int Percent { get; set; }
    public bool Passed { get; set; }
    public int[] WrongQuestions { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Svaki osvojeni XP je događaj. Ukupan XP, nivo i niz dana se računaju iz događaja.</summary>
public class XpEvent : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public string? ChapterId { get; set; }
    public required string Reason { get; set; }
    public int Amount { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Dnevni zadatak paketa za jedan dan. Zadaci se biraju jednom i čuvaju (zaključani za taj dan);
/// da li je zadatak urađen ne čuva se ovde, nego se čita iz <see cref="StepCompletion"/>.
/// </summary>
public class DailyQuest : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public DateOnly Day { get; set; }                    // lokalni dan (Hunter:TimeZone), ne UTC
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }     // kad je završen poslednji zadatak; nagrada se računa iz ovoga
    public List<DailyQuestTask> Tasks { get; set; } = [];
}

public class DailyQuestTask
{
    public long Id { get; set; }
    public long DailyQuestId { get; set; }
    public int Order { get; set; }
    public required string ChapterId { get; set; }
    public required string Step { get; set; }
    public int Minutes { get; set; }
    /// <summary>Kazneni zadatak: ponovo položi test poglavlja (urađeno = prolaz posle nastanka zadatka).</summary>
    public bool IsReview { get; set; }
    /// <summary>
    /// Zadatak arene „Ponovi N kartica” (faza 3, stavka 7): broj kartica, a ChapterId je prazan i Step je "Arena".
    /// Urađen je kad je tog dana ocenjeno toliko različitih kartica.
    /// </summary>
    public int? ArenaCards { get; set; }
}

/// <summary>
/// Jedan boss test: server bira pitanja i pamti ih ovde, pa klijent nikad ne dobija tačne odgovore,
/// a ocena se računa nad istim pitanjima koja su poslata. Pitanje i = (ChapterIds[i], QuestionIndexes[i]).
/// </summary>
public class BossAttempt : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string RegionCode { get; set; }
    public string[] ChapterIds { get; set; } = [];
    public int[] QuestionIndexes { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? SubmittedAt { get; set; }
    public int Percent { get; set; }
    public bool Passed { get; set; }
}

/// <summary>Region čiji je boss poražen. Jedinstven indeks: Boss XP se dobija samo jednom po regionu.</summary>
public class RegionClear : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string RegionCode { get; set; }
    public DateTimeOffset ClearedAt { get; set; }
}

/// <summary>
/// Preskočen kazneni zadatak (događaj). Niz se računa iz XP događaja, a ovaj red ga prekida
/// od dana preskakanja (StreakRules.Current, brokenOn). Jednom po paketu i danu.
/// </summary>
public class PenaltySkip : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public DateOnly Day { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Jedan slobodan poen dodeljen statistici paketa. Potrošeni poeni = broj ovih redova.</summary>
public class StatPoint : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string StatKey { get; set; }
    /// <summary>Koliko poen podiže statistiku u poenima (1, ili 2 posle kamena fokusa); fond troši uvek jedan.</summary>
    public int Amount { get; set; } = 1;
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Upotreba predmeta iz inventara (događaj): žeton odlaganja ili kamen fokusa (faza 3, stavka 11).
/// Koliko predmeta korisnik ima računa se iz ovih redova i iz događaja kojima se predmeti dobijaju (InventoryRules).
/// </summary>
public class ItemUse : IUserOwned
{
    public const string PostponeToken = "PostponeToken";
    public const string FocusStone = "FocusStone";

    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string Item { get; set; }
    public DateOnly Day { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Ocena kartice sa intervjua u Intervju areni (događaj). Kutija i sledeći datum se ne čuvaju: računaju se iz istorije
/// (ReviewRules.Replay), isto kao XP. Kartica je CardKey (poglavlje + heš pitanja), ne indeks u listi.
/// </summary>
public class CardRatingEntry : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string CardKey { get; set; }
    public Hunter.Core.Progress.CardRating Rating { get; set; }
    public DateOnly Day { get; set; }                    // lokalni dan (Hunter:TimeZone), za red „danas”
    public DateTimeOffset RatedAt { get; set; }
}

/// <summary>
/// STAR priča za pitanja o iskustvu (faza 3, stavka 8; vodič, pogl. 43): Situacija, Zadatak, Akcija, Rezultat.
/// Lična je (po korisniku), ne zavisi od paketa, a koristi je i simulacija intervjua.
/// </summary>
public class StarStory : IUserOwned
{
    public const int TitleMax = 120;
    public const int PartMax = 2000;

    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string Title { get; set; }
    public string Situation { get; set; } = "";
    public string Task { get; set; } = "";
    public string Action { get; set; } = "";
    public string Result { get; set; } = "";
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>
/// Simulacija intervjua (faza 3, stavka 9): izabrane kartice sa oblastima, zadatak na tabli i STAR priča,
/// a posle završetka samoocene (nazivi CardRating). Izveštaj po oblastima se računa iz ovoga (SimulationRules.Score).
/// </summary>
public class Simulation : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
    public string[] CardKeys { get; set; } = [];
    public string[] CardAreas { get; set; } = [];        // oblast u trenutku simulacije, da izveštaj ostane isti i posle nove verzije paketa
    public string? BoardTitle { get; set; }
    public long? StoryId { get; set; }
    public string[] Ratings { get; set; } = [];          // ocena po kartici, istim redom kao CardKeys
    public string? BoardRating { get; set; }
    public string? StoryRating { get; set; }
    public int? Overall { get; set; }
}

/// <summary>
/// Senka (faza 3, stavka 12): izvučeno poglavlje (događaj). Od dana izvlačenja kartice poglavlja idu po lestvici
/// 7/14/30/60 dana (ShadowRules); kad snaga padne na 0%, senka se raspušta (DissolvedAt) i poglavlje je opet slaba tačka.
/// </summary>
public class Shadow : IUserOwned
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    public required string PackId { get; set; }
    public required string ChapterId { get; set; }
    public DateOnly ExtractedOn { get; set; }            // lokalni dan, od njega važi lestvica senke
    public DateTimeOffset ExtractedAt { get; set; }
    public DateTimeOffset? DissolvedAt { get; set; }
}

/// <summary>Podešavanja jednog korisnika (jedan red po korisniku); nastaju pri prvom čitanju.</summary>
public class UserSettings : IUserOwned
{
    public string UserId { get; set; } = "";
    public string? ActivePackId { get; set; }
    public string Theme { get; set; } = "sistem";
    public bool Glow { get; set; } = true;
    public bool ReduceMotion { get; set; }
    public int DailyGoalMinutes { get; set; } = 60;
    public bool PenaltyEnabled { get; set; } = true;
    public bool ScanLines { get; set; } = true;
    /// <summary>Izabrana titula iz inventara (ključ, npr. "streak7" ili "region:II"); prikazuje se ispod imena u prozoru STATUS.</summary>
    public string? ActiveTitle { get; set; }  // dekor pozadine (Sistem 2.0); neki ih ne vole, pa se gase
}

/// <summary>Ko je prijavljen u ovom zahtevu; null van zahteva (pokretanje, keš paketa).</summary>
public interface ICurrentUser
{
    string? Id { get; }
}

public class HunterDb(DbContextOptions<HunterDb> options, ICurrentUser currentUser) : IdentityDbContext<IdentityUser>(options)
{
    // Query filter čita ovo svojstvo pri svakom upitu, pa svaka instanca konteksta (jedan zahtev) vidi samo svoje redove.
    // Van zahteva je null, a filter UserId == null ne vraća ništa: bez prijave nema tuđeg napretka.
    public string? CurrentUserId => currentUser.Id;

    public DbSet<PackEntity> Packs => Set<PackEntity>();
    public DbSet<ChapterEntity> Chapters => Set<ChapterEntity>();
    public DbSet<StepCompletion> StepCompletions => Set<StepCompletion>();
    public DbSet<TestAttempt> TestAttempts => Set<TestAttempt>();
    public DbSet<XpEvent> XpEvents => Set<XpEvent>();
    public DbSet<UserSettings> Settings => Set<UserSettings>();
    public DbSet<DailyQuest> DailyQuests => Set<DailyQuest>();
    public DbSet<StatPoint> StatPoints => Set<StatPoint>();
    public DbSet<BossAttempt> BossAttempts => Set<BossAttempt>();
    public DbSet<RegionClear> RegionClears => Set<RegionClear>();
    public DbSet<PenaltySkip> PenaltySkips => Set<PenaltySkip>();
    public DbSet<CardRatingEntry> CardRatings => Set<CardRatingEntry>();
    public DbSet<StarStory> StarStories => Set<StarStory>();
    public DbSet<Simulation> Simulations => Set<Simulation>();
    public DbSet<ItemUse> ItemUses => Set<ItemUse>();
    public DbSet<Shadow> Shadows => Set<Shadow>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);   // Identity tabele (AspNetUsers, AspNetRoles...)

        b.Entity<PackEntity>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.PackJson).HasColumnType("jsonb");
            e.HasMany(x => x.Chapters).WithOne().HasForeignKey(c => c.PackId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ChapterEntity>(e =>
        {
            e.HasKey(x => new { x.PackId, x.Id });
            e.Property(x => x.ContentJson).HasColumnType("jsonb");
        });
        b.Entity<StepCompletion>(e =>
        {
            // Jedinstven indeks: isti korisnik ne može da završi (i naplati XP) isti korak dvaput.
            e.HasIndex(x => new { x.UserId, x.PackId, x.ChapterId, x.Step }).IsUnique();
        });
        b.Entity<TestAttempt>(e => e.HasIndex(x => new { x.UserId, x.PackId, x.ChapterId, x.CreatedAt }));
        b.Entity<XpEvent>(e => e.HasIndex(x => new { x.UserId, x.CreatedAt }));
        b.Entity<DailyQuest>(e =>
        {
            // Jedan zadatak po korisniku, paketu i danu; štiti i od dva istovremena prva učitavanja statusa.
            e.HasIndex(x => new { x.UserId, x.PackId, x.Day }).IsUnique();
            e.HasMany(x => x.Tasks).WithOne().HasForeignKey(t => t.DailyQuestId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<DailyQuestTask>().ToTable("DailyQuestTasks");
        b.Entity<StatPoint>(e => e.HasIndex(x => new { x.UserId, x.PackId }));
        b.Entity<BossAttempt>(e => e.HasIndex(x => new { x.UserId, x.PackId, x.RegionCode }));
        b.Entity<RegionClear>(e => e.HasIndex(x => new { x.UserId, x.PackId, x.RegionCode }).IsUnique());
        b.Entity<PenaltySkip>(e => e.HasIndex(x => new { x.UserId, x.PackId, x.Day }).IsUnique());
        b.Entity<UserSettings>().HasKey(x => x.UserId);
        b.Entity<Simulation>(e => e.HasIndex(x => new { x.UserId, x.FinishedAt }));
        b.Entity<ItemUse>(e => e.HasIndex(x => new { x.UserId, x.Item }));
        b.Entity<Shadow>(e => e.HasIndex(x => new { x.UserId, x.PackId, x.ChapterId }));
        b.Entity<StatPoint>().Property(x => x.Amount).HasDefaultValue(1);
        b.Entity<StarStory>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(StarStory.TitleMax);
            e.HasIndex(x => x.UserId);
        });
        b.Entity<CardRatingEntry>(e =>
        {
            e.ToTable("CardRatings");
            e.Property(x => x.Rating).HasConversion<string>().HasMaxLength(16);   // čitljivo u bazi: Forgot/Partial/Knew
            e.HasIndex(x => new { x.UserId, x.PackId, x.CardKey });
        });

        // Global query filter za svaki red koji pripada korisniku (vodič, pogl. 18: isti princip kao TenantId u Zalihama).
        b.Entity<StepCompletion>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<TestAttempt>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<XpEvent>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<DailyQuest>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<BossAttempt>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<RegionClear>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<PenaltySkip>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<StatPoint>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<UserSettings>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<CardRatingEntry>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<StarStory>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<Simulation>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<ItemUse>().HasQueryFilter(x => x.UserId == CurrentUserId);
        b.Entity<Shadow>().HasQueryFilter(x => x.UserId == CurrentUserId);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        StampOwner();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken ct = default)
    {
        StampOwner();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, ct);
    }

    /// <summary>
    /// Nov red dobija prijavljenog korisnika. Red bez korisnika se ne upisuje: filter ga posle ne bi vratio nikome,
    /// pa je to sigurno greška (npr. upis van zahteva). Testovi i preuzimanje starih podataka postavljaju UserId sami.
    /// </summary>
    private void StampOwner()
    {
        foreach (var entry in ChangeTracker.Entries<IUserOwned>().Where(e => e.State == EntityState.Added))
        {
            if (entry.Entity.UserId.Length > 0) continue;
            entry.Entity.UserId = CurrentUserId
                ?? throw new InvalidOperationException($"{entry.Entity.GetType().Name} se upisuje bez prijavljenog korisnika.");
        }
    }
}
