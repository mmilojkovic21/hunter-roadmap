using Hunter.Core.Packs;
using Hunter.Core.Progress;

namespace Hunter.Api;

// Ugovor sa frontendom (vodič, pogl. 28). Tačni odgovori NIKAD ne idu u odgovor pre predaje testa.

public sealed record PackSummary(string Id, string Title, string Description, string Language, string Version,
    string? Author, int ChapterCount, int RegionCount, bool IsActive, DateTimeOffset ImportedAt);

/// <param name="Percent">Procenat očišćenih poglavlja oblasti.</param>
/// <param name="Points">Slobodni poeni dodeljeni ovoj statistici.</param>
/// <param name="Value">Vrednost na kartici: procenat + bonus od poena (FreePointRules.StatValue).</param>
public sealed record StatView(string Key, string Name, string Color, int Percent, int Done, int Total, int Points, int Value);

public sealed record ChapterRef(string Id, string Title, string? Subtitle, string RegionCode, string Level,
    ChapterStatus Status, int StepsDone, int StepsTotal, bool External, bool HasTest, int Minutes);

/// <param name="Review">Kazneni zadatak: ponovo položi test ovog poglavlja.</param>
/// <param name="Step">Korak poglavlja; null za zadatak arene.</param>
/// <param name="ArenaCards">Zadatak arene „Ponovi N kartica”: N; null za korak poglavlja.</param>
public sealed record DailyQuestTaskView(string ChapterId, string ChapterTitle, Step? Step, int Minutes, int Xp, bool Done, bool Review, int? ArenaCards);

/// <summary>Dnevni zadatak za danas. Null u statusu kad paket nema više nezavršenih koraka.</summary>
/// <param name="Penalty">Jučerašnji zadatak nije završen, pa današnji počinje ponavljanjem (kazneni zadatak).</param>
public sealed record DailyQuestView(DateOnly Day, IReadOnlyList<DailyQuestTaskView> Tasks, int DoneCount,
    int Minutes, bool Completed, int RewardPoints, bool Penalty);

public sealed record WeakPointView(string ChapterId, string ChapterTitle, string Question);

public sealed record ActivityDay(DateOnly Day, int Xp);

public sealed record StatusView(
    PackSummary Pack,
    LevelInfo Level,
    string Rank,
    string? NextRank,
    int NextRankAtPct,
    int CompletionPct,
    int DoneChapters,
    int TotalChapters,
    int Streak,
    int TodayXp,
    int DailyGoalMinutes,
    IReadOnlyList<StatView> Stats,
    int FreePoints,
    ChapterRef? Current,
    IReadOnlyList<ChapterRef> CurrentLevel,
    string? CurrentRegionTitle,
    DailyQuestView? DailyQuest,
    IReadOnlyList<WeakPointView> WeakPoints,
    IReadOnlyList<ActivityDay> Activity,
    string? ActiveTitle);   // naziv izabrane titule iz inventara (ispod imena u prozoru STATUS)

public sealed record LevelView(string Name, IReadOnlyList<ChapterRef> Chapters);

/// <param name="Boss">Stanje boss testa regiona (zaključan dok sva poglavlja nisu očišćena).</param>
/// <param name="BossQuestions">Koliko pitanja će boss imati (najviše 25; manji region daje sva svoja).</param>
public sealed record RegionView(string Code, string Title, string Stat, string StatColor, int Percent, IReadOnlyList<LevelView> Levels,
    BossState Boss, int BossQuestions, string Rank);

/// <param name="BossPassPct">Prolaz za boss test (BossRules.PassPct).</param>
/// <param name="BossXp">Nagrada za prvi poraženi boss regiona (iz paketa).</param>
public sealed record MapView(string PackId, string PackTitle, IReadOnlyList<RegionView> Regions, int BossPassPct, int BossXp);

public sealed record PublicQuestion(string Text, string? Code, IReadOnlyList<string> Options);

public sealed record ChapterView(
    string Id, string Title, string? Subtitle, int Minutes, string? ExternalRef,
    string? Intro, string? LessonMarkdown, string? DeeperMarkdown, ExerciseDef? Exercise,
    IReadOnlyList<CardDef> Cards, IReadOnlyList<PublicQuestion> Test, IReadOnlyList<SourceDef> Sources,
    IReadOnlyList<Step> Steps, IReadOnlyList<Step> Completed, ChapterStatus Status, int? BestPercent,
    int PassPct, string RegionTitle, string Level, string? PrevId, string? NextId, IReadOnlyList<int> StepXp,
    IReadOnlyList<BoardTaskDef> BoardTasks,    // zadaci na tabli sa rešenjem: vežba, ne ocenjuje se
    string Language);                          // jezik sadržaja paketa; interfejs može biti na drugom

/// <param name="QuestCompleted">Ovaj korak je završio dnevni zadatak (okidač za poruku sistema na klijentu).</param>
public sealed record XpResult(int XpAwarded, LevelInfo Level, bool LevelUp, bool QuestCompleted);

public sealed record SubmitTestRequest(IReadOnlyList<int> Answers);

public sealed record AllocatePointResult(int FreePoints, StatView Stat);

/// <summary>Započet boss test. Pitanja su bez tačnih odgovora; ocena ide preko AttemptId.</summary>
public sealed record BossView(long AttemptId, string RegionCode, string RegionTitle, int PassPct, int XpReward,
    IReadOnlyList<PublicQuestion> Questions);

public sealed record BossResultView(GradeResult Grade, XpResult Xp, bool FirstClear);

public sealed record TestResultView(GradeResult Grade, XpResult Xp, bool FirstPass);

public sealed record SettingsView(string? ActivePackId, string Theme, bool Glow, bool ReduceMotion, int DailyGoalMinutes, bool PenaltyEnabled, bool ScanLines);

/// <summary>Preskočen kazneni zadatak: niz pre prekida (za „NIZ PREKINUT · X → 0”) i da li je time završen dnevni zadatak.</summary>
public sealed record PenaltySkipResult(int StreakBefore, bool QuestCompleted);

/// <summary>Prijavljeni korisnik; IsAdmin dozvoljava upload paketa.</summary>
public record MeView(string Email, bool IsAdmin);

/// <summary>Antiforgery token; frontend ga šalje u zaglavlju X-XSRF-TOKEN.</summary>
public record AntiforgeryView(string Token);

// ---------- Intervju arena (faza 3, stavke 4 i 5) ----------

/// <summary>Kartica u današnjem redu. Odgovor ide uz pitanje: kartica nije test, korisnik ga otkriva sam.</summary>
/// <param name="IntervalDays">Trenutni interval; null za novu karticu.</param>
public sealed record ArenaCardView(string Key, string ChapterId, string ChapterTitle, string Area, string Question, string Answer,
    bool IsNew, int? IntervalDays);

/// <param name="Ready">Kartice na intervalu od bar 7 dana; ReadinessPercent je njihov udeo.</param>
public sealed record ArenaAreaView(string Key, string Name, string Color, int Cards, int Ready, int ReadinessPercent, int DueToday);

/// <param name="Area">Izabrana oblast (statistika paketa) ili null za sve.</param>
/// <param name="RatedToday">Ocenjenih kartica danas (sve oblasti).</param>
public sealed record ArenaView(string? Area, IReadOnlyList<ArenaCardView> Queue, int DueCount, int NewCount, int RatedToday,
    IReadOnlyList<ArenaAreaView> Areas);

public sealed record RateCardRequest(CardRating Rating);

/// <summary>Novo stanje kartice posle ocene: interval i dan kada se ponovo pojavljuje.</summary>
/// <param name="ShadowDissolved">Ocena je spustila senku poglavlja na 0%, pa je raspuštena.</param>
public sealed record RateCardResult(string Key, int IntervalDays, DateOnly DueOn, XpResult Xp, bool ShadowDissolved);

// ---------- STAR priče (faza 3, stavka 8) ----------

public sealed record StarStoryView(long Id, string Title, string Situation, string Task, string Action, string Result, DateTimeOffset UpdatedAt);

public sealed record SaveStarStoryRequest(string? Title, string? Situation, string? Task, string? Action, string? Result);

// ---------- Simulacija intervjua (faza 3, stavka 9) ----------

/// <summary>Kartica simulacije; odgovor ide uz pitanje, jer je simulacija samoocenjivanje.</summary>
public sealed record SimulationCardView(string Key, string Area, string AreaName, string ChapterId, string Question, string Answer);

/// <param name="EndsAt">Kraj predviđenih 45 minuta (tajmer na klijentu računa od ovoga).</param>
/// <param name="Board">Zadatak na tabli; null kad paket nema zadatke.</param>
/// <param name="Story">Nasumična STAR priča korisnika; null kad još nema nijednu.</param>
public sealed record SimulationView(long Id, DateTimeOffset StartedAt, DateTimeOffset EndsAt, IReadOnlyList<SimulationCardView> Cards,
    BoardTaskDef? Board, StarStoryView? Story);

/// <param name="Cards">Samoocena za svaku karticu, istim redom kao u SimulationView.</param>
public sealed record FinishSimulationRequest(IReadOnlyList<CardRating>? Cards, CardRating? Board, CardRating? Story);

public sealed record SimulationAreaView(string Key, string Name, int Cards, int Percent);

/// <summary>Izveštaj završene simulacije; čuva se, pa se napredak vidi kroz vreme.</summary>
public sealed record SimulationReport(long Id, DateTimeOffset StartedAt, DateTimeOffset FinishedAt, int Minutes, int Overall,
    IReadOnlyList<SimulationAreaView> Areas, CardRating? Board, CardRating? Story);

// ---------- Inventar (faza 3, stavka 11) ----------

/// <param name="Kind">"title", "badge" ili "item".</param>
/// <param name="Rarity">"common", "rare", "epic" ili "legendary" (siva, plava, ljubičasta, zlatna).</param>
/// <param name="Count">Za predmete: koliko ih ima; za titule i bedževe 1 ili 0.</param>
/// <param name="Action">Šta se može uraditi: "equip", "unequip", "use" ili null.</param>
public sealed record InventoryItemView(string Key, string Kind, string Name, string Rarity, string Description, string HowToGet,
    bool Owned, int Count, bool Active, string? Action);

/// <param name="NextPointValue">Koliko vredi sledeći dodeljen slobodni poen (2 posle kamena fokusa).</param>
public sealed record InventoryView(IReadOnlyList<InventoryItemView> Items, string? ActiveTitle, int NextPointValue);

public sealed record EquipTitleRequest(string? Key);

// ---------- Vojska senki (faza 3, stavka 12) ----------

/// <param name="Strength">Udeo kartica koje nisu pale u poslednjih 60 dana (0–100); ispod 50 je slaba.</param>
/// <param name="DueToday">Kartice ove senke na redu danas (u areni su sa ostalima).</param>
public sealed record ShadowView(string ChapterId, string Title, ShadowRank Rank, int Strength, bool Weak, int Cards, int DueToday,
    DateOnly ExtractedOn);

/// <summary>Poglavlje sa karticama koje još nije senka, sa uslovima izvlačenja.</summary>
/// <param name="CardsReady">Kartice koje su bar jednom bile na intervalu od 7 dana ili više.</param>
public sealed record ShadowCandidateView(string ChapterId, string Title, int? BestPercent, bool ExerciseDone, int CardsReady, int Cards, bool Ready);

public sealed record ShadowArmyView(IReadOnlyList<ShadowView> Shadows, IReadOnlyList<ShadowCandidateView> Candidates,
    int AverageStrength, int ShadowCardsToday);
