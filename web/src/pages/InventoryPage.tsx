import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type InventoryItem, type ItemKind, type Rarity } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { Icon } from "../components/Icon";
import { useNewSince } from "../components/Fx";
import { Window } from "../components/Window";
import { pushToast } from "../lib/toasts";
import { sfx } from "../lib/sfx";

const FILTERS: { key: ItemKind | null; label: string }[] = [
  { key: null, label: "Sve" },
  { key: "title", label: "Titule" },
  { key: "badge", label: "Bedževi" },
  { key: "item", label: "Predmeti" },
];

const RARITY: Record<Rarity, string> = { common: "obično", rare: "retko", epic: "epsko", legendary: "legendarno" };
const KIND: Record<ItemKind, string> = { title: "Titula", badge: "Bedž", item: "Predmet" };

/** Sličica predmeta po ključu (InventoryCatalog na serveru); bedž regiona nosi oznaku svog regiona. */
function Glyph({ item }: { item: InventoryItem }) {
  if (item.kind === "badge") return <span className="inv-region"><span>{item.key.replace("badge:", "")}</span></span>;
  const icon = item.key === "streak7" ? "flame" : item.key === "first-gate" ? "gate"
    : item.key === "token" ? "sim" : item.key === "focus-stone" ? "gem" : "crown";
  return <Icon name={icon} size={30} />;
}

/**
 * Inventar (faza 3, stavka 11; kanvas „14 · Inventar i nagrade”): titule, bedževi i predmeti, izračunati iz događaja
 * na serveru. Neosvojeno je „?” sa uslovom dobijanja. Nema kupovine ni slučajnih nagrada.
 */
export function InventoryPage() {
  const qc = useQueryClient();
  const inventory = useQuery({ queryKey: ["inventory"], queryFn: api.inventory });
  const [filter, setFilter] = useState<ItemKind | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["inventory"] });
    void qc.invalidateQueries({ queryKey: ["status"] });
  };
  const equip = useMutation({
    mutationFn: api.equipTitle,
    onSuccess: (_, key) => {
      refresh();
      pushToast(key ? "[ SISTEM ] Titula postavljena" : "[ SISTEM ] Titula skinuta");
    },
  });
  // Aktiviran kamen: kratka animacija u prozoru (kamen pulsira, zrak do oznake ×2) sa svojim zvukom.
  const [stoneFx, setStoneFx] = useState(0);
  const stone = useMutation({
    mutationFn: api.useFocusStone,
    onSuccess: () => {
      refresh();
      pushToast("[ SISTEM ] Kamen fokusa aktiviran", "gold", true);
      sfx("stone");
      setStoneFx((n) => n + 1);
    },
  });

  // Predmeti osvojeni od poslednje posete: zrak odozgo, slot iskoči i zasija u boji retkosti.
  const owned = inventory.data?.items.filter((i) => i.owned).map((i) => i.key);
  const fresh = useNewSince(owned && "hunter.items", owned);
  const freshCount = fresh.size;
  useEffect(() => {
    if (freshCount === 0) return;
    pushToast(freshCount === 1 ? "[ ! ] Nov predmet u inventaru" : `[ ! ] ${freshCount} nova predmeta u inventaru`, "gold", true);
    sfx("item");;
  }, [freshCount]);

  if (inventory.isPending) return <Loading shape="tiles" />;
  if (inventory.isError) return <ErrorBox error={inventory.error} query={inventory} />;
  const items = inventory.data.items.filter((i) => filter === null || i.kind === filter);
  const item = inventory.data.items.find((i) => i.key === selected) ?? items[0];

  return (
    <div className="inventory">
      <Window title="Inventar" level={1} glass>
        <div className="arena-filter" role="group" aria-label="Vrsta">
          {FILTERS.map((f) => (
            <button key={f.label} type="button" className="btn" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
          ))}
        </div>
        {stoneFx > 0 && <StoneActivated key={stoneFx} />}
        {inventory.data.nextPointValue === 2 && <p className="inv-note" role="status">Kamen fokusa je aktivan: sledeći slobodni poen vredi 2.</p>}
        <ul className="inv-grid">
          {items.map((i) => (
            <li key={i.key}>
              <button type="button" className={`inv-slot rarity-${i.rarity}${i.owned ? "" : " locked"}${fresh.has(i.key) ? " fx-drop" : ""}`} aria-pressed={item?.key === i.key}
                aria-label={`${KIND[i.kind]}: ${i.owned ? i.name : "neosvojeno"}`} onClick={() => setSelected(i.key)}>
                <span className="inv-glyph" aria-hidden="true">{i.owned ? <Glyph item={i} /> : "?"}</span>
                {i.kind === "item" && i.count > 0 && <span className="inv-count" aria-hidden="true">×{i.count}</span>}
                {i.active && <span className="inv-active" aria-hidden="true">▸</span>}
              </button>
            </li>
          ))}
        </ul>
      </Window>

      {item && (
        <Window title="Predmet" badge="i" className="inv-detail">
          <Detail item={item} busy={equip.isPending || stone.isPending}
            onEquip={() => equip.mutate(item.key)} onUnequip={() => equip.mutate(null)} onUse={() => stone.mutate()} />
          {equip.isError && <ErrorBox error={equip.error} />}
          {stone.isError && <ErrorBox error={stone.error} />}
        </Window>
      )}
    </div>
  );
}

function Detail({ item, busy, onEquip, onUnequip, onUse }: {
  item: InventoryItem; busy: boolean; onEquip: () => void; onUnequip: () => void; onUse: () => void;
}) {
  return (
    <div className="inv-info">
      <span className={`inv-rarity rarity-${item.rarity}`}>{KIND[item.kind]} · {RARITY[item.rarity]}</span>
      <h2 className="inv-name">{item.owned ? item.name : "?"}</h2>
      {item.owned && item.description && <p>{item.description}</p>}
      {item.kind === "item" && <p className="win-label">Kod sebe: {item.count}</p>}
      <div>
        <span className="win-label">Kako se dobija</span>
        <p className="muted">{item.howToGet}</p>
      </div>
      {item.action === "equip" && <button type="button" className="btn primary" disabled={busy} onClick={onEquip}>Postavi titulu</button>}
      {item.action === "unequip" && <button type="button" className="btn" disabled={busy} onClick={onUnequip}>Skini titulu</button>}
      {item.action === "use" && <button type="button" className="btn primary" disabled={busy} onClick={onUse}>Aktiviraj kamen</button>}
      {item.active && <p className="inv-note">Titula se prikazuje u prozoru STATUS.</p>}
    </div>
  );
}

/** Kamen fokusa pulsira dvaput, pa zrak energije stigne do oznake ×2 (nove animacije, kamen fokusa: A). Samo dekor. */
function StoneActivated() {
  return (
    <div className="stone-fx" aria-hidden="true">
      <i className="stone-gem" />
      <i className="stone-beam" />
      <b className="stone-x2">×2</b>
    </div>
  );
}
