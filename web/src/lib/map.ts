import type { RegionView } from "../api";

/** Region koji se otvara kad adresa ne kaže koji: onaj gde je učenje u toku, pa prvi neočišćen, pa prvi. */
export function currentRegion(regions: RegionView[]): RegionView {
  const inProgress = regions.find((r) => r.levels.some((l) => l.chapters.some((c) => c.status === "InProgress")));
  return inProgress ?? regions.find((r) => r.percent < 100) ?? regions[0];
}
