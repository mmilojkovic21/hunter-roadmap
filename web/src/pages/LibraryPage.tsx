import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { Icon } from "../components/Icon";
import { plural, tr } from "../lib/i18n";

export function LibraryPage() {
  const qc = useQueryClient();
  const packs = useQuery({ queryKey: ["packs"], queryFn: api.packs });
  // Paketi su zajednički za sve naloge, pa nov paket učitava samo Admin (API vraća 403 ostalima).
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const input = useRef<HTMLInputElement>(null);

  const refresh = () => {
    for (const k of ["packs", "status", "map", "settings", "chapter"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const upload = useMutation({ mutationFn: api.uploadPack, onSuccess: refresh });
  const activate = useMutation({ mutationFn: api.activatePack, onSuccess: refresh });

  return (
    <>
      <header style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="kicker">{tr("[ sistem ] biblioteka", "[ system ] library")}</span>
        <h1 className="title">{tr("Biblioteka paketa", "Pack library")}</h1>
        <span className="muted">{tr("Paket je jedna oblast učenja: Full Stack, cybersecurity, nemački, medicina… Aktivan paket određuje mapu, statistike i rang.", "A pack is one field of study: full stack, cybersecurity, German, medicine… The active pack sets your map, stats and rank.")}</span>
      </header>

      {me.data?.isAdmin ? (
      <section className="sys row between" aria-label={tr("Učitaj paket", "Load a pack")}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h2 style={{ fontSize: 20 }}>{tr("Učitaj paket", "Load a pack")}</h2>
          <span className="muted" style={{ fontSize: 13 }}>{tr(".zip sa", "A .zip with")} <code>pack.json</code> {tr("i", "and")} <code>chapters.json</code> {tr("(format hunter-pack/1). Ista verzija paketa zamenjuje postojeću, napredak ostaje.", "(hunter-pack/1 format). It replaces an existing pack with the same id, and your progress stays.")}</span>
        </div>
        <input ref={input} type="file" accept=".zip" hidden aria-label={tr("Izaberi .zip paket", "Choose a .zip pack")}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ""; }} />
        <button type="button" className="btn primary" disabled={upload.isPending} onClick={() => input.current?.click()}>
          <Icon name="upload" /> {upload.isPending ? tr("Učitavam…", "Loading…") : tr("Izaberi .zip", "Choose .zip")}
        </button>
      </section>
      ) : (
        <p className="muted">{tr("Paketi su zajednički za sve naloge; nov paket učitava administrator. Ti biraš koji je aktivan za tebe.", "Packs are shared by all accounts, and an administrator loads new ones. You choose which one is active for you.")}</p>
      )}
      {upload.isError && <ErrorBox error={upload.error} />}
      {upload.isSuccess && <div className="card" role="status">{tr(`Paket „${upload.data.title}” je učitan: ${upload.data.chapterCount} poglavlja.`, `Pack “${upload.data.title}” is loaded: ${upload.data.chapterCount} chapters.`)}</div>}

      {packs.isPending ? <Loading shape="tiles" /> : packs.isError ? <ErrorBox error={packs.error} query={packs} /> : (
        <div className="grid" style={{ ["--min" as string]: "320px" }}>
          {packs.data.length === 0 && <div className="empty">{tr("Još nema paketa.", "No packs yet.")}</div>}
          {packs.data.map((p) => (
            <article key={p.id} className="card" style={p.isActive ? { borderColor: "var(--accent)", boxShadow: "var(--glow-sm)" } : undefined}>
              <div className="row between">
                <h2 style={{ fontSize: 18 }}>{p.title}</h2>
                {p.isActive && <span className="kicker">{tr("aktivan", "active")}</span>}
              </div>
              <span className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>{p.description}</span>
              <span style={{ fontFamily: "var(--mono)", fontSize: 13, color: "var(--muted-2)" }}>
                {tr(`${p.regionCount} regiona · ${p.chapterCount} poglavlja`, `${plural(p.regionCount, "region")} · ${plural(p.chapterCount, "chapter")}`)} · v{p.version}{p.author ? ` · ${p.author}` : ""}
              </span>
              {!p.isActive && (
                <button type="button" className="btn" disabled={activate.isPending} onClick={() => activate.mutate(p.id)} style={{ alignSelf: "flex-start" }}>
                  {tr("Aktiviraj", "Activate")}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
      {activate.isError && <ErrorBox error={activate.error} />}
    </>
  );
}
