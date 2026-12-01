using Hunter.Core.Packs;

namespace Hunter.Api.Services;

/// <summary>
/// Nazivi i opisi predmeta iz inventara (UI tekst, zato ovde, a ne u Hunter.Core). Ključevi: "streak7", "first-gate",
/// "region:{kod}" (titula regiona), "badge:{kod}", "token", "focus-stone". Ko šta ima računa InventoryRules.
/// </summary>
public static class InventoryCatalog
{
    public const string StreakTitle = "streak7";
    public const string FirstGateTitle = "first-gate";
    public const string Token = "token";
    public const string FocusStone = "focus-stone";

    public static string RegionTitle(string code) => $"region:{code}";
    public static string Badge(string code) => $"badge:{code}";

    /// <summary>Naziv titule za prozor STATUS; null kad ključ ne postoji u aktivnom paketu (npr. region drugog paketa).</summary>
    public static string? TitleName(string key, IReadOnlyList<RegionDef> regions) => key switch
    {
        StreakTitle => "Onaj koji ne odustaje",
        FirstGateTitle => "Prvi gate",
        _ when key.StartsWith("region:") => regions.FirstOrDefault(r => RegionTitle(r.Code) == key) is { } r ? $"Vitez · {r.Title}" : null,
        _ => null,
    };
}
