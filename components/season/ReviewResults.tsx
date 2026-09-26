"use client";

import { useId, useMemo, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { setReviewer } from "@/lib/ledger/actions";
import type { Competition, Organisation } from "@/lib/ledger/schema";
import { confirmDrafts, ensureCompetition, markComplete } from "@/lib/season/actions";
import { normaliseName, tidySides, type CricketDraft, type MatchDraft, type ReadContext } from "@/lib/season/draft";
import { dateWords } from "@/lib/season/words";
import { seasonLabel } from "@/lib/sport/calendar";
import { inningsTotal } from "@/lib/sport/cricket/model";
import type { ReadOut, Source } from "./AddResults";

/**
 * The review step, the same for every source: each result as read, what
 * the reader was unsure of (check) or couldn't find (missing), and a named
 * person confirming them. Anything missing must be fixed or left out.
 */

interface Row {
  draft: MatchDraft;
  include: boolean;
}

const NEW = "__new";

export default function ReviewResults({ team, club, read, kind, onBack, onDone }: { team: Organisation; club: Organisation; read: ReadOut; kind: Source; onBack: () => void; onDone: (n: number, duplicates: number) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const sport = team.sport!;
  const today = localIsoToday();
  const label = seasonLabel(sport, read.drafts.find((d) => d.date)?.date ?? today);
  const ctx: ReadContext = { clubName: club.name, teamName: team.name, aliases: club.aliases, seasonLabel: label, today };
  const league = club.parentId ? ledger.organisations.find((o) => o.id === club.parentId) : null;
  const existing = ledger.competitions.filter((c) => c.sport === sport && c.season === label);
  const csvComp = read.competitions?.[0]?.name ?? null;
  // Results already in the season are shown but unticked: confirming would skip them anyway.
  const already = (d: MatchDraft) => ledger.matches.some((m) => m.date === d.date && normaliseName(m.home) === normaliseName(d.home) && normaliseName(m.away) === normaliseName(d.away));
  const [rows, setRows] = useState<Row[]>(() => read.drafts.map((d) => ({ draft: d, include: !already(d) && (kind === "csv" || d.ourSide !== null || d.flags.every((f) => f.field !== "ourSide")) })));
  const [compId, setCompId] = useState<string>(existing[0]?.id ?? NEW);
  const [compName, setCompName] = useState(csvComp ?? (league ? `${league.name}` : "League"));
  const [compKind, setCompKind] = useState<Competition["kind"]>("league");
  const [complete, setComplete] = useState(false);
  const [name, setName] = useState(ledger.settings.reviewerName);
  const [error, setError] = useState<string | null>(null);

  const included = rows.filter((r) => r.include);
  const ours = included.filter((r) => r.draft.ourSide !== null).length;
  const missing = included.filter((r) => r.draft.flags.some((f) => f.level === "missing") && (r.draft.ourSide !== null || kind !== "csv")).length;
  const checks = included.reduce((n, r) => n + r.draft.flags.filter((f) => f.level === "check").length, 0);
  const cupLines = useMemo(() => rows.filter((r) => r.draft.competition && /cup|friendly/i.test(r.draft.competition)).length, [rows]);

  const edit = (i: number, fn: (d: MatchDraft) => MatchDraft) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, draft: fn(r.draft) } : r)));

  const confirm = () => {
    setError(null);
    if (!name.trim()) return setError("Add your name: every result is confirmed by a named person.");
    if (!included.length) return setError("Nothing is ticked to add.");
    let failed: string | null = null;
    let added = 0;
    let duplicates = 0;
    update((l0) => {
      let l = setReviewer(l0, name);
      // A league file can hold several competitions; everything else goes into the one chosen.
      const groups = new Map<string, MatchDraft[]>();
      for (const r of included) {
        const key = kind === "csv" && r.draft.competition ? r.draft.competition : "";
        groups.set(key, [...(groups.get(key) ?? []), r.draft]);
      }
      for (const [groupName, drafts] of groups) {
        let competitionId: string;
        if (groupName) {
          const c = ensureCompetition(l, { sport, name: groupName, kind: "league", season: label, leagueId: league?.id ?? null, youth: team.youth });
          if (!c.ok) return ((failed = c.error), l0);
          l = c.ledger;
          competitionId = c.value.id;
        } else if (compId !== NEW) competitionId = compId;
        else {
          const c = ensureCompetition(l, { sport, name: compName || "League", kind: compKind, season: label, leagueId: compKind === "league" ? league?.id ?? null : null, youth: team.youth });
          if (!c.ok) return ((failed = c.error), l0);
          l = c.ledger;
          competitionId = c.value.id;
        }
        const r = confirmDrafts(l, drafts, { teamId: team.id, competitionId, reviewer: name, keepOtherClubs: kind === "csv" });
        if (!r.ok) return ((failed = r.error), l0);
        l = r.ledger;
        added += r.value.added.filter((m) => m.teamId).length;
        duplicates += r.value.duplicates.filter((d) => d.ourSide !== null).length;
        if (kind === "csv" && complete) {
          const teams = read.competitions?.find((c) => c.name === groupName)?.teams ?? [];
          const done = markComplete(l, competitionId, teams, name);
          if (!done.ok) return ((failed = done.error), l0);
          l = done.ledger;
        }
      }
      return l;
    });
    if (failed) return setError(failed);
    onDone(added, duplicates);
  };

  return (
    <section className="sp-screen" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        <button type="button" className="linkbtn sp-back" onClick={onBack}>
          ← Add results
        </button>
        <h2 id={`${uid}-title`} className="display" tabIndex={-1}>
          Check the results
        </h2>
        <p className="sponsors__sub">
          {read.drafts.length} read{kind === "csv" ? `, ${ours} of them ${club.name}'s` : ""}. {checks > 0 && `${checks} thing${checks === 1 ? "" : "s"} to check. `}
          {missing > 0 ? `${missing} can't be added until something missing is filled in or it's left out.` : "Untick anything that's wrong, then confirm."}
        </p>
      </header>

      {read.unread.length > 0 && (
        <div className="notice notice--warning" role="note">
          <strong>Lines that weren&apos;t read</strong>
          <ul>
            {read.unread.map((u) => (
              <li key={u.line}>
                Line {u.line}: “{u.text.slice(0, 90)}”. {u.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {cupLines > 0 && kind !== "csv" && <p className="notice notice--muted">{cupLines} line{cupLines === 1 ? " mentions" : "s mention"} a cup or a friendly. To keep them out of the league record, untick them and add them again with the cup chosen.</p>}

      {kind !== "csv" && (
        <div className="sp-form season-comp">
          <div className="field">
            <label htmlFor={`${uid}-comp`}>Competition</label>
            <select id={`${uid}-comp`} value={compId} onChange={(e) => setCompId(e.target.value)}>
              {existing.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={NEW}>A new competition…</option>
            </select>
          </div>
          {compId === NEW && (
            <>
              <div className="field">
                <label htmlFor={`${uid}-cname`}>Its name</label>
                <input id={`${uid}-cname`} value={compName} onChange={(e) => setCompName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor={`${uid}-ckind`}>Kind</label>
                <select id={`${uid}-ckind`} value={compKind} onChange={(e) => setCompKind(e.target.value as Competition["kind"])}>
                  <option value="league">League</option>
                  <option value="cup">Cup</option>
                  <option value="friendly">Friendlies</option>
                </select>
              </div>
            </>
          )}
        </div>
      )}

      <ol className="review">
        {rows.map((r, i) => {
          const d = r.draft;
          const sum = summarise(d);
          const needsDate = !d.date || d.flags.some((x) => x.field === "date" && x.level === "missing");
          const needsSide = d.ourSide === null && kind !== "csv";
          const needsOpponent = d.ourSide !== null && d.flags.some((x) => x.field === "opponent" && x.level === "missing");
          return (
            <li key={i} className={`review__row${r.include ? "" : " review__row--out"}`}>
              <div className="review__main">
                <span className="review__match">
                  <span className={d.ourSide === "home" ? "review__us" : ""}>{d.home}</span> <b>{sum.score}</b> <span className={d.ourSide === "away" ? "review__us" : ""}>{d.away}</span>
                  {sum.tag && <span className="quiet-tag">{sum.tag}</span>}
                  {already(d) && <span className="quiet-tag">Already in the season</span>}
                </span>
                <span className="review__meta">
                  {d.date ? dateWords(d.date) : "No date"}
                  {sum.meta && ` · ${sum.meta}`}
                </span>
                {d.flags.length > 0 && (
                  <ul className="review__flags">
                    {d.flags.map((x, k) => (
                      <li key={k} className={`review__flag review__flag--${x.level}`}>
                        <b>{x.level === "check" ? "Check this: " : "Missing: "}</b>
                        {x.message}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="review__fix">
                  {needsDate && (
                    <label>
                      <span>Date</span>
                      <input type="date" value={d.date ?? ""} onChange={(e) => edit(i, (x) => ({ ...x, date: e.target.value || null, flags: x.flags.filter((fl) => !(fl.field === "date" && fl.level === "missing")) }))} />
                    </label>
                  )}
                  {needsOpponent && (
                    <label>
                      <span>Opponent</span>
                      <input
                        onBlur={(e) => {
                          const name = e.target.value.trim();
                          if (name) edit(i, (x) => ({ ...x, [x.ourSide === "home" ? "away" : "home"]: name, flags: x.flags.filter((fl) => fl.field !== "opponent") }));
                        }}
                        placeholder="Their club's name"
                        maxLength={80}
                      />
                    </label>
                  )}
                  {needsSide && (
                    <span className="review__side" role="group" aria-label="Which side were you?">
                      <span>We were</span>
                      {(["home", "away"] as const).map((s) => (
                        <button key={s} type="button" className="btn btn--sm" onClick={() => edit(i, (x) => tidySides({ ...x, ourSide: s, flags: x.flags.filter((fl) => fl.field !== "ourSide") }, ctx))}>
                          {s === "home" ? x_(d.home) : x_(d.away)}
                        </button>
                      ))}
                    </span>
                  )}
                  {d.sport === "cricket" && d.ourSide && hatTrickCandidates(d).length > 0 && (
                    <label>
                      <span>Hat-trick</span>
                      <select value={d.cricket.bowling.find((b) => b.hatTrick)?.name ?? ""} onChange={(e) => edit(i, (x) => (x.sport === "cricket" ? { ...x, cricket: { ...x.cricket, bowling: x.cricket.bowling.map((b) => ({ ...b, hatTrick: b.side === x.ourSide && b.name === e.target.value })) } } : x))}>
                        <option value="">None</option>
                        {hatTrickCandidates(d).map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {d.ourSide && sum.played && (
                    <label>
                      <span>Player of the match</span>
                      <input value={d.playerOfMatch ?? ""} onChange={(e) => edit(i, (x) => ({ ...x, playerOfMatch: e.target.value.trim() ? e.target.value : null }))} placeholder="Optional" maxLength={80} />
                    </label>
                  )}
                </div>
              </div>
              <label className="sp-check review__include">
                <input type="checkbox" checked={r.include} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} />
                <span>Add it</span>
              </label>
            </li>
          );
        })}
      </ol>

      <div className="sp-lines__foot">
        {kind === "csv" && (
          <label className="sp-check">
            <input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} />
            <span>
              This file has every result in the competition so far
              <span className="hint">Only then can a league table be worked out. Leave it unticked if any club&apos;s results are missing.</span>
            </span>
          </label>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor={`${uid}-name`}>Confirmed by</label>
          <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" maxLength={80} />
        </div>
        <button type="button" className="btn btn--primary btn--touch" onClick={confirm} disabled={!included.length || missing > 0}>
          {missing > 0 ? "Fix or untick what's missing" : `Confirm ${included.length} result${included.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </section>
  );
}

/** What a draft says, in one line, for either sport. */
function summarise(d: MatchDraft): { score: string; tag: string | null; meta: string; played: boolean } {
  if (d.sport === "football") {
    const f = d.football;
    const ourGoals = d.ourSide ? f.goals.filter((g) => g.side === d.ourSide) : [];
    return {
      score: f.homeGoals !== null && f.awayGoals !== null ? `${f.homeGoals}–${f.awayGoals}` : "v",
      tag: f.status === "played" ? null : f.status === "awarded" ? (f.walkover ? "walkover" : "awarded") : f.status,
      meta: ourGoals.map((g) => (g.ownGoal ? "own goal" : `${g.scorer ?? "?"}${g.penalty ? " (pen)" : ""}${g.assist ? `, assist ${g.assist}` : ""}`)).join(" · "),
      played: f.status === "played",
    };
  }
  const c = d.cricket;
  const of = (side: "home" | "away") => c.innings.filter((i) => i.side === side && i.runs !== null).map((i) => `${inningsTotal(i)}${i.overs ? ` (${i.overs} ov)` : ""}`).join(" & ") || "–";
  const winner = c.winner === "home" ? d.home : c.winner === "away" ? d.away : "";
  const tag =
    c.result === "win"
      ? `${winner} won${c.margin !== null ? ` by ${c.margin} ${c.marginType === "runs" ? (c.margin === 1 ? "run" : "runs") : c.margin === 1 ? "wicket" : "wickets"}` : ""}${c.dls ? " (DLS)" : ""}`
      : c.result === "conceded"
        ? `conceded, awarded to ${winner}`
        : c.result === "no_result"
          ? `no result${c.dls ? " (DLS)" : ""}`
          : c.result === "abandoned"
            ? "abandoned, no play"
            : c.result === "tie"
              ? `tied${c.dls ? " (DLS)" : ""}`
              : "drawn";
  const bats = c.batting.filter((b) => b.side === d.ourSide && b.runs !== null).sort((a, b) => b.runs! - a.runs!).slice(0, 3).map((b) => `${b.name} ${b.runs}${b.notOut ? "*" : ""}`);
  const bowls = c.bowling.filter((b) => b.side === d.ourSide && (b.wickets ?? 0) > 0).sort((a, b) => b.wickets! - a.wickets!).slice(0, 3).map((b) => `${b.name} ${b.wickets}-${b.runs ?? "?"}${b.hatTrick ? " (hat-trick)" : ""}`);
  const hasPlay = c.result !== "abandoned" && c.result !== "conceded";
  return { score: hasPlay ? `${of("home")} v ${of("away")}` : "v", tag, meta: [...bats, ...bowls].join(" · "), played: hasPlay && c.innings.some((i) => i.runs !== null) };
}

/** Our bowlers who took three or more: only they can have a hat-trick. Scorecards don't record one, so someone says. */
function hatTrickCandidates(d: CricketDraft) {
  return d.cricket.bowling.filter((b) => b.side === d.ourSide && (b.wickets ?? 0) >= 3);
}

/** A team name for a button, kept short. */
function x_(name: string) {
  return name.length > 24 ? `${name.slice(0, 22)}…` : name;
}
