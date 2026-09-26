"use client";

import { useEffect, useId, useState } from "react";
import { demoPlayCricket, DEMO_PC_TEAM_ID } from "@/lib/demo/cricket";
import type { Flag } from "@/lib/ledger/schema";
import { flag, tidySides, type CricketDraft, type ReadContext, type ReadResult } from "@/lib/season/draft";
import { CRICKET_RESULTS, CricketDataSchema, OVERS_RE, type CricketResultType } from "@/lib/sport/cricket/model";
import { mapPlayCricket, type PcDetail, type PcSummary } from "@/lib/sport/cricket/playCricket";

/**
 * Cricket results in: from Play-Cricket (through this app's server, with
 * the club's own token, which never reaches the browser), or a scorecard
 * typed into a form. Both produce drafts for the same review step.
 */

type Club = { key: string; name: string };
type Team = { id: string; name: string; nickname: string };

const EXAMPLE = "__example";

export function PlayCricketSource({ ctx, demo, onRead }: { ctx: ReadContext; demo: boolean; onRead: (r: ReadResult<CricketDraft>) => void }) {
  const uid = useId();
  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [club, setClub] = useState("");
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [team, setTeam] = useState("");
  const [season, setSeason] = useState(ctx.seasonLabel.slice(0, 4));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/play-cricket")
      .then((r) => r.json())
      .then((j: { clubs?: Club[] }) => live && setClubs(j.clubs ?? []))
      .catch(() => live && setClubs([]));
    return () => {
      live = false;
    };
  }, []);

  const options = [...(clubs ?? []), ...(demo ? [{ key: EXAMPLE, name: "Riverside CC (fictional example data, no network)" }] : [])];

  const post = async (body: unknown) => {
    const r = await fetch("/api/play-cricket", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error?.message ?? "Play-Cricket couldn't be reached.");
    return j;
  };

  const chooseClub = async (key: string) => {
    setClub(key);
    setTeams(null);
    setTeam("");
    setError(null);
    if (!key) return;
    if (key === EXAMPLE) {
      const pc = demoPlayCricket();
      setTeams(pc.teams.map((t) => ({ id: t.id, name: t.team_name, nickname: t.nickname ?? "" })));
      setTeam(DEMO_PC_TEAM_ID);
      setSeason("2026");
      return;
    }
    setBusy(true);
    try {
      const j = (await post({ action: "teams", club: key })) as { teams: Team[] };
      setTeams(j.teams);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fetchSeason = async (refresh = false) => {
    setError(null);
    setNote(null);
    if (!team) return setError("Choose the team.");
    if (!/^\d{4}$/.test(season)) return setError("The season is a year, like 2026.");
    setBusy(true);
    try {
      let summaries: PcSummary[];
      let details: Record<string, PcDetail>;
      if (club === EXAMPLE) {
        ({ summaries, details } = demoPlayCricket());
        setNote("Fictional example data, read in the browser: nothing was fetched.");
      } else {
        const j = (await post({ action: "season", club, teamId: team, season, refresh })) as { summaries: PcSummary[]; details: Record<string, PcDetail>; requests: number; fromCache: number };
        ({ summaries, details } = j);
        setNote(`${j.requests} request${j.requests === 1 ? "" : "s"} to Play-Cricket, ${j.fromCache} scorecard${j.fromCache === 1 ? "" : "s"} from the cache.`);
      }
      const drafts: CricketDraft[] = [];
      const unread: ReadResult["unread"] = [];
      summaries.forEach((s, i) => {
        const d = mapPlayCricket(s, details[String(s.id)] ?? null, team, ctx);
        if (typeof d === "string") unread.push({ line: i + 1, text: `${s.match_date} ${s.home_club_name} v ${s.away_club_name}`, reason: d });
        else drafts.push(d);
      });
      if (!drafts.length) return setError(unread.length ? "No results on Play-Cricket could be read for that team and season." : "Play-Cricket has no results for that team and season yet.");
      onRead({ drafts, unread });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sp-form">
      {clubs !== null && clubs.length === 0 && (
        <p className="notice notice--muted">
          No club has a Play-Cricket token on this server yet. The club&apos;s main admin asks the ECB help desk for one and passes it on; it goes in the server&apos;s .env.local (see .env.example), never in the browser.
        </p>
      )}
      {error && (
        <div className="notice notice--error" role="alert">
          <strong>Not fetched</strong>
          {error}
        </div>
      )}
      <div className="field">
        <label htmlFor={`${uid}-club`}>Club</label>
        <select id={`${uid}-club`} value={club} onChange={(e) => void chooseClub(e.target.value)} disabled={busy || clubs === null}>
          <option value="">{clubs === null ? "Checking…" : "Choose…"}</option>
          {options.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {teams && (
        <div className="season-comp">
          <div className="field">
            <label htmlFor={`${uid}-team`}>Team on Play-Cricket</label>
            <select id={`${uid}-team`} value={team} onChange={(e) => setTeam(e.target.value)} disabled={busy}>
              <option value="">Choose…</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.nickname ? ` (${t.nickname})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-season`}>Season</label>
            <input id={`${uid}-season`} inputMode="numeric" value={season} onChange={(e) => setSeason(e.target.value.trim())} maxLength={4} />
          </div>
        </div>
      )}
      {note && <p className="hint">{note}</p>}
      <div className="sp-form__actions">
        <button type="button" className="btn btn--primary btn--touch" onClick={() => void fetchSeason()} disabled={busy || !team}>
          {busy ? "Fetching…" : "Get the season's results"}
        </button>
        {club && club !== EXAMPLE && team && (
          <button type="button" className="linkbtn" onClick={() => void fetchSeason(true)} disabled={busy}>
            Ask Play-Cricket again (it&apos;s asked at most every few hours otherwise)
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------------- The scorecard form ---------------- */

interface BatRow {
  name: string;
  runs: string;
  balls: string;
  fours: string;
  sixes: string;
  notOut: boolean;
}
interface BowlRow {
  name: string;
  overs: string;
  maidens: string;
  runs: string;
  wickets: string;
}
interface Inn {
  runs: string;
  wickets: string;
  overs: string;
}

const RESULT_NAMES: Record<CricketResultType, string> = { win: "Won or lost", tie: "Tied", draw: "Drawn", no_result: "No result", abandoned: "Abandoned (no play)", conceded: "Conceded" };
const n = (s: string): number | null => (s.trim() === "" ? null : /^\d+$/.test(s.trim()) ? Number(s) : NaN);

export function ScorecardForm({ ctx, onRead }: { ctx: ReadContext; onRead: (r: ReadResult<CricketDraft>) => void }) {
  const uid = useId();
  const [date, setDate] = useState("");
  const [opponent, setOpponent] = useState("");
  const [venue, setVenue] = useState<"home" | "away">("home");
  const [result, setResult] = useState<CricketResultType>("win");
  const [weWon, setWeWon] = useState(true);
  const [dls, setDls] = useState(false);
  const [first, setFirst] = useState<"us" | "them">("us");
  const [ours, setOurs] = useState<Inn>({ runs: "", wickets: "", overs: "" });
  const [theirs, setTheirs] = useState<Inn>({ runs: "", wickets: "", overs: "" });
  const [bats, setBats] = useState<BatRow[]>([{ name: "", runs: "", balls: "", fours: "", sixes: "", notOut: false }]);
  const [bowls, setBowls] = useState<BowlRow[]>([{ name: "", overs: "", maidens: "", runs: "", wickets: "" }]);
  const [error, setError] = useState<string | null>(null);
  const played = result !== "abandoned" && result !== "conceded";

  const read = () => {
    setError(null);
    if (!opponent.trim()) return setError("Add the opponent.");
    const flags: Flag[] = [];
    if (!date) flags.push(flag("date", "missing", "No date."));
    const us = venue;
    const them = us === "home" ? "away" : "home";
    const inn = (i: Inn, side: "home" | "away") => ({ side, runs: n(i.runs), wickets: n(i.wickets), overs: i.overs.trim() || null, declared: false });
    const innings = played ? (first === "us" ? [inn(ours, us), inn(theirs, them)] : [inn(theirs, them), inn(ours, us)]).filter((i) => i.runs !== null || i.wickets !== null) : [];
    if (innings.some((i) => Number.isNaN(i.runs) || Number.isNaN(i.wickets))) return setError("Totals are whole numbers: runs, and wickets from 0 to 10.");
    if (innings.some((i) => i.overs !== null && !OVERS_RE.test(i.overs))) return setError("Overs are written like 38.4 (38 overs and 4 balls).");
    if (played && innings.length < 2 && result !== "no_result") flags.push(flag("innings", "check", "Only one total given."));
    // The margin, from the totals: never typed, so it can't disagree with them.
    let marginType: "runs" | "wickets" | null = null;
    let margin: number | null = null;
    const winner = result === "win" || result === "conceded" ? (weWon ? us : them) : null;
    if (result === "win" && innings.length === 2 && innings.every((i) => i.runs !== null)) {
      const [a, b] = innings;
      if (dls) flags.push(flag("margin", "check", "A DLS result: add the margin the league gives, if you know it; the totals alone don't give it."));
      else if (b.side === winner && b.wickets !== null) {
        marginType = "wickets";
        margin = 10 - b.wickets;
      } else if (a.side === winner) {
        marginType = "runs";
        margin = a.runs! - b.runs!;
      }
      if (margin !== null && margin <= 0) {
        flags.push(flag("margin", "check", "The totals don't match who won: check them."));
        marginType = null;
        margin = null;
      }
    }
    const batting = bats.filter((b) => b.name.trim()).map((b) => ({ side: us, name: b.name.trim(), runs: n(b.runs), balls: n(b.balls), fours: n(b.fours), sixes: n(b.sixes), notOut: b.notOut, howOut: null }));
    const bowling = bowls.filter((b) => b.name.trim()).map((b) => ({ side: us, name: b.name.trim(), overs: b.overs.trim() || null, maidens: n(b.maidens), runs: n(b.runs), wickets: n(b.wickets), hatTrick: false }));
    if ([...batting.flatMap((b) => [b.runs, b.balls, b.fours, b.sixes]), ...bowling.flatMap((b) => [b.maidens, b.runs, b.wickets])].some((v) => Number.isNaN(v))) return setError("Scorecard numbers are whole numbers.");
    const data = CricketDataSchema.safeParse({ result, winner, marginType, margin, dls: dls && (result === "win" || result === "tie" || result === "no_result"), innings, batting, bowling });
    if (!data.success) return setError(data.error.issues[0]?.message ?? "That scorecard doesn't add up.");
    const [home, away] = us === "home" ? [ctx.clubName, opponent.trim()] : [opponent.trim(), ctx.clubName];
    const draft = tidySides<CricketDraft>({ sport: "cricket", date: date || null, home, away, ourSide: us, venue: "", competition: null, playerOfMatch: null, flags, cricket: data.data, source: { kind: "form", ref: `Scorecard form: ${home} v ${away}${date ? ` on ${date}` : ""}` } }, ctx);
    onRead({ drafts: [draft], unread: [] });
  };

  const setBat = (i: number, patch: Partial<BatRow>) => setBats((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setBowl = (i: number, patch: Partial<BowlRow>) => setBowls((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const innField = (label: string, v: Inn, set: (v: Inn) => void) => (
    <fieldset className="scorecard__inn">
      <legend>{label}</legend>
      <label>
        <span>Runs</span>
        <input inputMode="numeric" value={v.runs} onChange={(e) => set({ ...v, runs: e.target.value })} />
      </label>
      <label>
        <span>Wickets</span>
        <input inputMode="numeric" value={v.wickets} onChange={(e) => set({ ...v, wickets: e.target.value })} />
      </label>
      <label>
        <span>Overs</span>
        <input inputMode="decimal" value={v.overs} onChange={(e) => set({ ...v, overs: e.target.value })} placeholder="45" />
      </label>
    </fieldset>
  );

  return (
    <div className="sp-form scorecard">
      {error && (
        <div className="notice notice--error" role="alert">
          <strong>Not read yet</strong>
          {error}
        </div>
      )}
      <div className="season-comp">
        <div className="field">
          <label htmlFor={`${uid}-date`}>Date</label>
          <input id={`${uid}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-opp`}>Opponent</label>
          <input id={`${uid}-opp`} value={opponent} onChange={(e) => setOpponent(e.target.value)} placeholder="Harbourside CC" maxLength={80} />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-venue`}>Where</label>
          <select id={`${uid}-venue`} value={venue} onChange={(e) => setVenue(e.target.value as "home" | "away")}>
            <option value="home">Home</option>
            <option value="away">Away</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${uid}-result`}>Result</label>
          <select id={`${uid}-result`} value={result} onChange={(e) => setResult(e.target.value as CricketResultType)}>
            {CRICKET_RESULTS.map((r) => (
              <option key={r} value={r}>
                {RESULT_NAMES[r]}
              </option>
            ))}
          </select>
        </div>
        {(result === "win" || result === "conceded") && (
          <div className="field">
            <label htmlFor={`${uid}-won`}>{result === "conceded" ? "Who conceded" : "Who won"}</label>
            <select id={`${uid}-won`} value={weWon ? "us" : "them"} onChange={(e) => setWeWon(e.target.value === "us")}>
              <option value="us">{result === "conceded" ? "They did (we were awarded it)" : "We did"}</option>
              <option value="them">{result === "conceded" ? "We did" : "They did"}</option>
            </select>
          </div>
        )}
      </div>
      {played && (
        <>
          <div className="season-comp">
            <div className="field">
              <label htmlFor={`${uid}-first`}>Batted first</label>
              <select id={`${uid}-first`} value={first} onChange={(e) => setFirst(e.target.value as "us" | "them")}>
                <option value="us">We did</option>
                <option value="them">They did</option>
              </select>
            </div>
            {(result === "win" || result === "tie" || result === "no_result") && (
              <label className="sp-check">
                <input type="checkbox" checked={dls} onChange={(e) => setDls(e.target.checked)} />
                <span>Decided with DLS</span>
              </label>
            )}
          </div>
          <div className="scorecard__totals">
            {innField("Our total", ours, setOurs)}
            {innField("Their total", theirs, setTheirs)}
          </div>
          <fieldset className="scorecard__rows">
            <legend>Our batting</legend>
            {bats.map((b, i) => (
              <div key={i} className="scorecard__row">
                <input aria-label={`Batter ${i + 1}`} value={b.name} onChange={(e) => setBat(i, { name: e.target.value })} placeholder="Name" maxLength={80} />
                <input aria-label={`Batter ${i + 1} runs`} inputMode="numeric" value={b.runs} onChange={(e) => setBat(i, { runs: e.target.value })} placeholder="Runs" />
                <input aria-label={`Batter ${i + 1} balls`} inputMode="numeric" value={b.balls} onChange={(e) => setBat(i, { balls: e.target.value })} placeholder="Balls" />
                <input aria-label={`Batter ${i + 1} fours`} inputMode="numeric" value={b.fours} onChange={(e) => setBat(i, { fours: e.target.value })} placeholder="4s" />
                <input aria-label={`Batter ${i + 1} sixes`} inputMode="numeric" value={b.sixes} onChange={(e) => setBat(i, { sixes: e.target.value })} placeholder="6s" />
                <label className="sp-check">
                  <input type="checkbox" checked={b.notOut} onChange={(e) => setBat(i, { notOut: e.target.checked })} />
                  <span>Not out</span>
                </label>
              </div>
            ))}
            {bats.length < 11 && (
              <button type="button" className="linkbtn" onClick={() => setBats((rs) => [...rs, { name: "", runs: "", balls: "", fours: "", sixes: "", notOut: false }])}>
                Add a batter
              </button>
            )}
          </fieldset>
          <fieldset className="scorecard__rows">
            <legend>Our bowling</legend>
            {bowls.map((b, i) => (
              <div key={i} className="scorecard__row">
                <input aria-label={`Bowler ${i + 1}`} value={b.name} onChange={(e) => setBowl(i, { name: e.target.value })} placeholder="Name" maxLength={80} />
                <input aria-label={`Bowler ${i + 1} overs`} inputMode="decimal" value={b.overs} onChange={(e) => setBowl(i, { overs: e.target.value })} placeholder="O" />
                <input aria-label={`Bowler ${i + 1} maidens`} inputMode="numeric" value={b.maidens} onChange={(e) => setBowl(i, { maidens: e.target.value })} placeholder="M" />
                <input aria-label={`Bowler ${i + 1} runs`} inputMode="numeric" value={b.runs} onChange={(e) => setBowl(i, { runs: e.target.value })} placeholder="R" />
                <input aria-label={`Bowler ${i + 1} wickets`} inputMode="numeric" value={b.wickets} onChange={(e) => setBowl(i, { wickets: e.target.value })} placeholder="W" />
              </div>
            ))}
            {bowls.length < 11 && (
              <button type="button" className="linkbtn" onClick={() => setBowls((rs) => [...rs, { name: "", overs: "", maidens: "", runs: "", wickets: "" }])}>
                Add a bowler
              </button>
            )}
          </fieldset>
        </>
      )}
      <div className="sp-form__actions">
        <button type="button" className="btn btn--primary btn--touch" onClick={read}>
          Check this scorecard
        </button>
      </div>
    </div>
  );
}
