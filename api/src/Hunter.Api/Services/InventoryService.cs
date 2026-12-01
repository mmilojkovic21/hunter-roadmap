using Hunter.Api.Data;
using Hunter.Core.Progress;
using Microsoft.EntityFrameworkCore;

namespace Hunter.Api.Services;

/// <summary>
/// Inventar (faza 3, stavka 11): titule, bedževi i predmeti, izračunati iz događaja (InventoryRules), bez kupovine
/// i bez slučajnih nagrada. Neosvojeno se prikazuje kao „?” sa uslovom dobijanja.
/// </summary>
public sealed class InventoryService(HunterDb db, ProgressService progress, TimeProvider clock)
{
    public async Task<InventoryView?> GetAsync(CancellationToken ct)
    {
        if (await progress.GetMapAsync(ct) is not { } map) return null;
        var facts = await progress.InventoryFactsAsync(ct);
        var settings = await db.MySettingsAsync(ct);
        var streak = InventoryRules.LongestStreak(facts.ActiveDays, facts.Breaks);
        var tokens = InventoryRules.TokensHeld(InventoryRules.TokenDays(facts.ActiveDays, facts.Breaks), facts.TokenUses);
        var bosses = map.Regions.Count(r => r.Boss == BossState.Cleared);
        var stones = InventoryRules.FocusStones(bosses, facts.StonesUsed);
        var doublePoints = await db.StatPoints.CountAsync(p => p.Amount == 2, ct);
        var active = settings.ActiveTitle;

        InventoryItemView Title(string key, string name, string rarity, string description, string how, bool owned) =>
            new(key, "title", owned ? name : "?", rarity, owned ? description : "", how, owned, owned ? 1 : 0, owned && active == key,
                !owned ? null : active == key ? "unequip" : "equip");

        var items = new List<InventoryItemView>
        {
            Title(InventoryCatalog.StreakTitle, "Onaj koji ne odustaje", "epic",
                "Sedam dana zaredom učenja. Niz se gradi malim koracima, ne velikim danima.",
                $"Niz od {InventoryRules.StreakDays} dana (najduži do sada: {streak}).", streak >= InventoryRules.StreakDays),
            Title(InventoryCatalog.FirstGateTitle, "Prvi gate", "rare",
                "Prvi region sa svim očišćenim poglavljima.", "Očisti sva poglavlja jednog regiona.", map.Regions.Any(r => r.Percent == 100)),
        };
        foreach (var r in map.Regions)
            items.Add(Title(InventoryCatalog.RegionTitle(r.Code), $"Vitez · {r.Title}", "legendary",
                $"Boss regiona „{r.Title}” je pobeđen.", $"Pobedi boss test regiona „{r.Title}”.", r.Boss == BossState.Cleared));
        foreach (var r in map.Regions)
        {
            var owned = r.Boss == BossState.Cleared;
            items.Add(new InventoryItemView(InventoryCatalog.Badge(r.Code), "badge", owned ? $"Bedž · {r.Title}" : "?", "rare",
                owned ? $"Region „{r.Title}” je očišćen do kraja, sa boss testom." : "", $"Pobedi boss test regiona „{r.Title}”.",
                owned, owned ? 1 : 0, false, null));
        }
        items.Add(new InventoryItemView(InventoryCatalog.Token, "item", "Žeton odlaganja", "common",
            "Pomera današnji kazneni zadatak na sutra, a niz dana ostaje. Koristi se u prozoru kaznenog zadatka.",
            $"Jedan za svakih {InventoryRules.StreakDays} dana niza; najviše {InventoryRules.MaxTokens} kod sebe.",
            tokens > 0, tokens, false, null));
        items.Add(new InventoryItemView(InventoryCatalog.FocusStone, "item", "Kamen fokusa", "rare",
            "Sledeći dodeljen slobodni poen vredi 2.", "Nagrada za svaki pobeđen boss test.",
            stones > 0, stones, false, stones > 0 ? "use" : null));

        return new InventoryView(items, active, InventoryRules.NextPointValue(facts.StonesUsed, doublePoints));
    }

    /// <summary>Postavlja aktivnu titulu (ili je skida za null); false kad titula nije osvojena.</summary>
    public async Task<bool> EquipAsync(string? key, CancellationToken ct)
    {
        var settings = await db.MySettingsAsync(ct);
        if (key is not null)
        {
            var inventory = await GetAsync(ct);
            if (inventory?.Items.FirstOrDefault(i => i.Key == key) is not { Kind: "title", Owned: true }) return false;
        }
        settings.ActiveTitle = key;
        await db.SaveChangesAsync(ct);
        return true;
    }

    /// <summary>Aktivira kamen fokusa (događaj); false kad ga nema ili je jedan već aktiviran i nepotrošen.</summary>
    public async Task<bool> UseFocusStoneAsync(CancellationToken ct)
    {
        if (await GetAsync(ct) is not { } inventory || await progress.ActivePackIdAsync(ct) is not { } packId) return false;
        var stone = inventory.Items.Single(i => i.Key == InventoryCatalog.FocusStone);
        // Dva aktivirana a nepotrošena kamena ne bi dala poen od 4: sledeći poen vredi najviše 2.
        if (stone.Count == 0 || inventory.NextPointValue == 2) return false;
        var now = clock.GetUtcNow();
        db.ItemUses.Add(new ItemUse { PackId = packId, Item = ItemUse.FocusStone, Day = DateOnly.FromDateTime(now.UtcDateTime), CreatedAt = now });
        await db.SaveChangesAsync(ct);
        return true;
    }
}
