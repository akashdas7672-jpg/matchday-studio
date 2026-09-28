"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ExportTray, { type ExportKey, type ExportReadiness } from "@/components/ExportTray";
import Pitch from "@/components/Pitch";
import { SeasonProvider, useSeason } from "@/components/SeasonProvider";
import SeasonArea, { type Section } from "@/components/season/SeasonArea";
import LinkPrompt from "@/components/sponsors/LinkPrompt";
import { useGraphicSponsors } from "@/components/sponsors/useGraphicSponsors";
import type { Snap } from "@/lib/sheet";
import Inspector, { FIELD_ORDER, fieldValue, type Flag, type FocusRequest } from "@/components/Inspector";
import PackEditor, { currentCopyProblems } from "@/components/PackEditor";
import ReviewPanel, { type LiveStatus, type Mode } from "@/components/ReviewPanel";
import Stage, { type View, type Which, type Zoom } from "@/components/Stage";
import Toolbar, { type Area, type PrimaryAction } from "@/components/Toolbar";
import { hasErrors, runChecks, type Finding } from "@/lib/checks";
import { buildCopyPackText } from "@/lib/copyPack";
import { localIsoToday } from "@/lib/dates";
import { describedForm, parseMatchDescription } from "@/lib/describe";
import { factGuard } from "@/lib/factGuard";
import { draftBrief, parseForm, toForm, type FormState } from "@/lib/form";
import type { Layout } from "@/lib/graphics/common";
import { BUILD, DUR, reducedMotion } from "@/lib/motion";
import { morph } from "@/lib/morph";
import { slug } from "@/lib/format";
import { BLANK_BRIEF } from "@/lib/sample";
import { GenerateErrorSchema, GenerateResponseSchema, PackCopySchema, describeCopyIssues, type Brief, type Pack, type PackCopy } from "@/lib/schemas";
import { clearSession, loadExampleSession, type PhotoState, type SessionState } from "@/lib/session";
import { generateTemplatePack } from "@/lib/templates";
import { recordDownload } from "@/lib/ledger/actions";
import { sha256Hex } from "@/lib/ledger/hash";
import type { AssetKind } from "@/lib/ledger/schema";
import { assetLabel, sponsorsOnGraphic, suggestedSponsor } from "@/lib/sponsors/onGraphics";

const BLANK_JSON = JSON.stringify(toForm(BLANK_BRIEF));

export default function Page() {
  return (
    <SeasonProvider>
      <Studio />
    </SeasonProvider>
  );
}

function Studio() {
  // Two areas in one page, so the match you're working on survives a visit to the Season area.
  // ?area=sponsors (links from before the Season area) opens it at Sponsors.
  const [area, setAreaState] = useState<Area>("matchday");
  const [seasonStart, setSeasonStart] = useState<Section>("results");
  const setArea = (next: Area) => {
    setAreaState(next);
    const url = new URL(window.location.href);
    if (next === "season") url.searchParams.set("area", "season");
    else url.searchParams.delete("area");
    window.history.pushState({ area: next }, "", url);
  };
  useEffect(() => {
    const read = () => {
      const a = new URLSearchParams(window.location.search).get("area");
      if (a === "sponsors") setSeasonStart("sponsors");
      setAreaState(a === "season" || a === "sponsors" ? "season" : "matchday");
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const [form, setForm] = useState<FormState>(() => toForm(BLANK_BRIEF));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<PhotoState | null>(null);
  const [started, setStarted] = useState(false);
  const [brief, setBrief] = useState<Brief | null>(null); // checked snapshot used for copy
  const [findings, setFindings] = useState<Finding[]>([]);
  const [checked, setChecked] = useState(false);
  const [mode, setMode] = useState<Mode>("sample");
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);
  const [pack, setPack] = useState<Pack | null>(null);
  const [copy, setCopy] = useState<PackCopy | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [view, setView] = useState<View>("result");
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [exportOpen, setExportOpen] = useState(false);
  // Phones: where the details sheet sits (closed, half with the graphic above it, or full).
  const [sheet, setSheet] = useState<Snap>("closed");
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [rendered, setRendered] = useState<Record<Which, boolean>>({ result: false, story: false });
  const [fonts, setFonts] = useState({ settled: false, loaded: false });
  const [statuses, setStatuses] = useState<Partial<Record<ExportKey, string>>>({});
  // Downloads that count for a sponsor, so their row can ask "Posted it?".
  const [madeAssets, setMadeAssets] = useState<Partial<Record<ExportKey, string>>>({});
  const [copied, setCopied] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // Set by "Make my post": fields the reader left blank or wants checked, and the one-line summary.
  const [flags, setFlags] = useState<Record<string, Flag>>({});
  const [describeNote, setDescribeNote] = useState<string | null>(null);
  const [layout, setLayout] = useState<Layout>("scoreline");
  const [buildNonce, setBuildNonce] = useState(0);
  const [buildDelay, setBuildDelay] = useState(0);
  // Brief visible confirmation for things that happened (saved, copied, written). Announced too.
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const showToast = (text: string) => {
    setToast({ id: Date.now(), text });
    setAnnouncement(text);
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3 * DUR.hero + DUR.fast); // hold, then exit (matches --toast-hold)
    return () => clearTimeout(t);
  }, [toast]);

  const resultRef = useRef<HTMLCanvasElement | null>(null);
  const storyRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((j: LiveStatus) => setLiveStatus({ liveConfigured: Boolean(j.liveConfigured), model: String(j.model) }))
      .catch(() => setLiveStatus({ liveConfigured: false, model: "unknown" }));
  }, []);

  // Demo mode for recording the demo video: /?demo=1 types the example and presses Make my post.
  const [demo, setDemo] = useState(false);
  // Deep links for demos and recordings: ?example=1 loads the fictional match, ?view=story opens the story.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") === "1") setDemo(true);
    if (params.get("example") === "1") {
      applySession(loadExampleSession(currentSession()));
      setStarted(true);
    }
    const v = params.get("view");
    if (v === "story" || v === "copy" || v === "result") setView(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const blank = JSON.stringify(form) === BLANK_JSON;
  const empty = blank && !started && !photo;
  const parsed = useMemo(() => parseForm(form), [form]);
  const liveBrief = parsed.brief; // current form as a brief, if valid
  const previewBrief = useMemo<Brief>(() => liveBrief ?? draftBrief(form), [liveBrief, form]);
  const photoUsed = photo?.permissionConfirmed ? photo.image : null;
  // Sponsors from the season's deals: partners and logos join the strip; one text sponsor draws as it always has.
  const season = useSeason();
  const graphicSponsors = useGraphicSponsors(season.ledger, { clubName: previewBrief.clubName, matchDate: previewBrief.matchDate, sponsorName: previewBrief.sponsorName });
  const spec = useMemo(
    () => ({ brief: previewBrief, photo: photoUsed, fictional: previewBrief.demo, layout, sponsors: graphicSponsors.marks, ...(season.ledger.settings.fanMade ? { notice: season.ledger.settings.fanMade } : {}) }),
    [previewBrief, photoUsed, layout, graphicSponsors.marks, season.ledger.settings.fanMade],
  );
  // With no sponsor on the form, fill in the main sponsor whose deal covers this club and date (once; it stays editable).
  const prefilledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!season.ready || (form.sponsorName ?? "").trim()) return;
    const found = suggestedSponsor(season.ledger, { clubName: form.clubName, matchDate: form.matchDate });
    const key = `${form.clubName.trim().toLowerCase()}|${form.matchDate}`;
    if (!found || prefilledFor.current === key) return;
    prefilledFor.current = key;
    setForm((f) => ((f.sponsorName ?? "").trim() ? f : { ...f, sponsorName: found.name, sponsorWording: (f.sponsorWording ?? "").trim() ? f.sponsorWording : found.wording }));
  }, [season.ready, season.ledger, form.clubName, form.matchDate, form.sponsorName]);
  const edited = Boolean(pack && copy && JSON.stringify(copy) !== JSON.stringify(pack.copy));
  // Copy is stale when the checked facts no longer match the form, including when the form is currently incomplete.
  const stale = Boolean(pack && brief && (!liveBrief || JSON.stringify(liveBrief) !== JSON.stringify(brief)));

  const currentSession = (): SessionState => ({ form, errors, photo, pack, copy, checked, step: "brief" });
  const applySession = (next: SessionState) => {
    setForm(next.form);
    setErrors(next.errors);
    setPhoto(next.photo);
    setPack(next.pack);
    setCopy(next.copy);
    setChecked(next.checked);
    setBrief(null);
    setFindings([]);
    setReviewing(false);
    setGenError(null);
    setStatuses({});
    setMadeAssets({});
    setFlags({});
    setDescribeNote(null);
    setBuildNonce(0);
    setBuildDelay(0);
  };
  const confirmReplaceEdits = () =>
    !edited || window.confirm("You have edited the copy by hand. This will replace those edits. Continue?");

  const loadExample = () => {
    if (!confirmReplaceEdits()) return;
    // From the start screen the example graphic morphs into the stage (moment 2).
    morph("stage", () => {
      applySession(loadExampleSession(currentSession()));
      setStarted(true);
      setView((v) => (v === "copy" ? "result" : v));
    });
  };
  // Start over is confirmed in place by the toolbar / inspector control, so no popup here.
  const startBlank = () => {
    setAnnouncement("Match cleared. Describe your match or see an example.");
    applySession(clearSession(currentSession()));
    setStarted(false);
    setView("result");
  };
  const createMine = (clubName: string) => {
    morph("stage", () => {
      if (clubName.trim()) setForm((f) => ({ ...f, clubName: clubName.trim() }));
      setStarted(true);
    });
    focusField(clubName.trim() ? "opponent" : "clubName");
  };

  /**
   * "Make my post": the deterministic reader fills the form, then the volunteer
   * lands on the graphic with the blank and uncertain fields highlighted.
   * Nothing is checked or written here; Check the facts still comes first.
   */
  const describeMatch = (clubName: string, description: string) => {
    const { form: filled, details, check } = describedForm(parseMatchDescription(description, clubName, localIsoToday()), clubName);
    applySession(clearSession(currentSession()));
    setForm(filled);
    setStarted(true);
    setView("result");
    const next: Record<string, Flag> = {};
    for (const key of Object.keys(parseForm(filled).errors)) next[key] = "blank";
    for (const key of check) if (!next[key]) next[key] = "check";
    setFlags(next);
    const note = details
      ? `We filled in ${details} ${details === 1 ? "detail" : "details"}. Check the highlighted ones.`
      : "We couldn't pick out any details from that. Fill them in under Match details.";
    setDescribeNote(note);
    setAnnouncement(note);
    setBuildNonce(Date.now()); // the graphic builds in: score, then scorers, then next game
    setBuildDelay(reducedMotion() ? 0 : BUILD.afterMorph); // ...as the morphing frame lands
    // Open the group with the first highlighted field. On phones the form stays closed so the graphic shows first.
    const first = FIELD_ORDER.find((k) => next[k]);
    if (first) setFocusRequest({ field: first, nonce: Date.now() });
  };

  const updateForm = (next: FormState) => {
    setForm(next);
    if (Object.keys(errors).length) setErrors(parseForm(next).errors);
    // A highlight goes away as soon as the volunteer changes that field.
    setFlags((prev) => {
      const changed = Object.keys(prev).filter((k) => fieldValue(next, k) !== fieldValue(form, k));
      if (!changed.length) return prev;
      const rest = { ...prev };
      for (const k of changed) delete rest[k];
      return rest;
    });
  };

  const focusField = (field: string) => {
    if (window.matchMedia("(max-width: 899px)").matches) setSheet("full");
    setFocusRequest({ field, nonce: Date.now() });
  };

  /** Snapshot the current form as the checked brief and run the pre-generation checks. */
  const recheck = useCallback(() => {
    const { brief: b, errors: errs } = parseForm(form);
    setErrors(errs);
    if (!b) return null;
    setBrief(b);
    setFindings(runChecks(b));
    setChecked(false);
    setGenError(null);
    setReviewing(true);
    return b;
  }, [form]);

  // Keep the checked brief in sync while the user is on the Copy tab without a pack yet.
  useEffect(() => {
    if (view !== "copy") return;
    if (pack && !reviewing) return;
    const { brief: b } = parseForm(form);
    if (b && JSON.stringify(b) !== JSON.stringify(brief)) {
      setBrief(b);
      setFindings(runChecks(b));
      setChecked(false);
    }
    if (!b && brief) {
      setBrief(null);
      setFindings([]);
      setChecked(false);
    }
  }, [view, form, pack, reviewing, brief]);

  const generate = useCallback(async () => {
    if (!brief || hasErrors(findings)) return;
    setLoading(true);
    setGenError(null);
    try {
      let next: Pack;
      if (mode === "sample") {
        const templateCopy = generateTemplatePack(brief);
        const schemaIssues = describeCopyIssues(templateCopy);
        if (schemaIssues.length) throw new Error(`The written text didn't pass the length checks: ${schemaIssues.join(" ")}`);
        const parsedCopy = PackCopySchema.parse(templateCopy);
        const guard = factGuard(brief, parsedCopy);
        if (!guard.ok) throw new Error(`The written text didn't match your facts: ${guard.problems.join(" ")}`);
        next = { copy: parsedCopy, source: "sample-template", generatedAt: new Date().toISOString() };
      } else {
        const res = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(brief) });
        const json: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const err = GenerateErrorSchema.safeParse(json);
          throw new Error(err.success ? err.data.error.message : `Something went wrong (${res.status}). Please try again.`);
        }
        const ok = GenerateResponseSchema.safeParse(json);
        if (!ok.success) throw new Error("The AI reply came back in an unexpected form. Please try again.");
        const guard = factGuard(brief, ok.data.pack);
        if (!guard.ok) throw new Error(`The AI text didn't match your facts, so it wasn't used: ${guard.problems.join(" ")}`);
        next = { copy: ok.data.pack, source: "live-ai", model: ok.data.model, generatedAt: new Date().toISOString() };
      }
      setPack(next);
      setCopy(next.copy);
      setReviewing(false);
      showToast("Post written. Read it through before you post.");
      setStatuses((s) => ({ ...s, text: undefined }));
    } catch (e) {
      setGenError(e instanceof Error ? e.message : "Writing failed. Please try again.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brief, findings, mode, edited]);

  const regenerate = () => {
    // Regeneration always goes back through the checkpoint, which warns inline
    // that generating replaces manual edits. Nothing is lost until Generate is pressed.
    recheck();
  };

  const stamp = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const saveBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copyText = () => (brief && pack && copy ? buildCopyPackText(brief, pack, copy, edited, edited ? currentCopyProblems(brief, copy) : [], season.ledger.settings.fanMade) : "");
  const clubSlug = slug(previewBrief.clubName);

  /**
   * Every download is recorded against the promises it counts towards (the
   * sponsors shown, their active deals, this kind of post). Nothing is
   * recorded when no deal covers it. Same bytes twice: recorded once.
   */
  const recordMade = async (key: ExportKey, content: Blob | string) => {
    const kind: AssetKind = key === "result" ? "feed" : key === "story" ? "story" : "caption";
    const b = previewBrief;
    const shown = kind === "caption" ? sponsorsOnGraphic(season.ledger, { clubName: b.clubName, matchDate: b.matchDate, sponsorName: b.sponsorName }, "caption") : graphicSponsors.shown[kind];
    const clubId = shown.clubId;
    // A caption only names the main sponsor, so only it can count; graphics show everyone on the strip.
    const sponsorIds = kind === "caption" ? (shown.primary && typeof content === "string" && content.includes(shown.primary.name) ? [shown.primary.id] : []) : shown.sponsorIds;
    if (!clubId || !sponsorIds.length) return;
    const contentHash = await sha256Hex(typeof content === "string" ? content : await content.arrayBuffer());
    let assetId: string | null = null;
    season.update((l) => {
      const r = recordDownload(l, { kind, contentHash, style: kind === "caption" ? "text" : layout, clubId, matchDate: b.matchDate, label: assetLabel(b), sponsorIds });
      if (!r.ok || !r.value.placements.length) return l;
      assetId = r.value.asset.id;
      return r.ledger;
    });
    const made = assetId as string | null;
    if (made) setMadeAssets((m) => ({ ...m, [key]: made }));
  };

  const download = (key: ExportKey) => {
    if (key === "text") {
      const text = copyText();
      if (!text) return;
      saveBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), `${clubSlug}-copy-pack.txt`);
      void recordMade(key, text);
      setStatuses((s) => ({ ...s, text: `Downloaded at ${stamp()}` }));
      showToast("Caption and script saved");
      return;
    }
    const canvas = key === "result" ? resultRef.current : storyRef.current;
    if (!canvas) {
      setStatuses((s) => ({ ...s, [key]: "The image isn't ready yet." }));
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        setStatuses((s) => ({ ...s, [key]: "Couldn't save the image. Please try again." }));
        return;
      }
      saveBlob(blob, key === "result" ? `${clubSlug}-result-1080x1350.png` : `${clubSlug}-story-1080x1920.png`);
      void recordMade(key, blob);
      setStatuses((s) => ({ ...s, [key]: `Downloaded at ${stamp()}` }));
      showToast(key === "result" ? "Feed post image saved" : "Story image saved");
    }, "image/png");
  };
  const copyAll = async () => {
    const text = copyText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast("Caption and script copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatuses((s) => ({ ...s, text: "Copying was blocked by the browser. Use Download instead." }));
    }
  };

  const readiness: ExportReadiness = {
    fontsSettled: fonts.settled,
    fontsLoaded: fonts.loaded,
    resultRendered: rendered.result,
    storyRendered: rendered.story,
    briefValid: Boolean(liveBrief),
  };
  const match = empty
    ? null
    : { club: previewBrief.clubName, opponent: previewBrief.opponent, clubScore: previewBrief.clubScore, opponentScore: previewBrief.opponentScore };
  const goToCopy = () => {
    setView("copy");
    if (!pack) recheck();
  };
  // Exactly one primary action at a time. On the Check-the-facts sheet the
  // sheet's own "Write the post" button is the primary, so the toolbar has none.
  const primary: PrimaryAction | null = empty
    ? null
    : pack
      ? { label: "Download", onClick: () => setExportOpen(true) }
      : view === "copy"
        ? null
        : { label: "Next: write the post", short: "Write the post", onClick: goToCopy };

  const incomplete = Object.entries(parsed.errors).map(([field, message]) => ({ field, message }));
  const showReview = !pack || reviewing;

  return (
    <>
    <Pitch />
    <div className={`app${season.ledger.settings.fanMade ? " app--notice" : ""}`}>
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
      <a className="skip" href={area === "season" ? "#season-panel" : "#stage-panel"}>
        {area === "season" ? "Skip to the season" : "Skip to your posts"}
      </a>
      <Toolbar match={match} fictional={!empty && previewBrief.demo} primary={primary} onStartOver={startBlank} area={area} onArea={setArea} />
      {season.ledger.settings.fanMade && (
        <p className="fanmade-bar" role="note">
          {season.ledger.settings.fanMade}
        </p>
      )}
      {area === "season" ? (
        <SeasonArea onMessage={showToast} clubHint={form.clubName} initial={seasonStart} />
      ) : (
      <main className={`main ${empty ? "main--empty" : ""}`}>
        <Stage
          view={view}
          onView={(v) =>
            // Feed <-> Story reframes the same match (moment 4's cross-morph, sized to the new frame).
            morph("view", () => {
              setView(v);
              if (v === "copy" && !pack) recheck();
            })
          }
          zoom={zoom}
          onZoom={(z) => morph("view", () => setZoom(z))}
          spec={empty ? null : spec}
          empty={empty}
          resultRef={resultRef}
          storyRef={storyRef}
          onRendered={(which, settled, loaded) => {
            setRendered((r) => (r[which] ? r : { ...r, [which]: true }));
            setFonts((f) => (f.settled === settled && f.loaded === loaded ? f : { settled, loaded }));
          }}
          onFocusField={focusField}
          onTryExample={loadExample}
          onCreate={createMine}
          onDescribe={(club, text) => morph("stage", () => describeMatch(club, text))}
          buildDelay={buildDelay}
          demo={demo}
          isDraft={!liveBrief}
          notice={Object.keys(flags).length ? describeNote : null}
          layout={layout}
          onLayout={(l) => morph("style", () => setLayout(l))}
          buildNonce={buildNonce}
        >
          {showReview ? (
            <ReviewPanel
              brief={brief}
              incomplete={incomplete}
              findings={findings}
              checked={checked}
              onChecked={setChecked}
              mode={mode}
              onMode={(m) => {
                setMode(m);
                setGenError(null);
              }}
              liveStatus={liveStatus}
              photoUsed={Boolean(photoUsed)}
              loading={loading}
              error={genError}
              onGenerate={generate}
              onFocusField={focusField}
              hasExistingPack={Boolean(pack)}
              edited={edited}
              onKeepCopy={pack ? () => setReviewing(false) : undefined}
              onDownloadImages={() => setExportOpen(true)}
            />
          ) : (
            brief &&
            pack &&
            copy && (
              <PackEditor
                brief={brief}
                pack={pack}
                copy={copy}
                edited={edited}
                loading={loading}
                stale={stale}
                onCopyChange={setCopy}
                onReset={() => setCopy(pack.copy)}
                onRegenerate={regenerate}
              />
            )
          )}
        </Stage>
        <Inspector
          form={form}
          errors={errors}
          flags={flags}
          photo={photo}
          onChange={(next) => {
            setStarted(true);
            updateForm(next);
          }}
          onPhoto={setPhoto}
          focusRequest={focusRequest}
          onFocusHandled={() => setFocusRequest(null)}
          snap={sheet}
          onSnap={setSheet}
          onStartBlank={startBlank}
        />
        {/* Phones: a sticky bar with the one primary action. The Check the facts sheet has its own. */}
        {!empty && !(view === "copy" && showReview) && (
          <nav className="bottombar" aria-label="Actions">
            <button type="button" className="btn btn--ghost btn--touch" aria-expanded={sheet !== "closed"} onClick={() => setSheet("full")}>
              Edit details
            </button>
            {primary && (
              <button type="button" className="btn btn--primary btn--touch" onClick={primary.onClick}>
                {primary.short ?? primary.label}
              </button>
            )}
          </nav>
        )}
      </main>
      )}
      <ExportTray
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        readiness={readiness}
        hasPack={Boolean(pack && copy && brief)}
        problems={brief && copy ? currentCopyProblems(brief, copy) : []}
        fictional={previewBrief.demo}
        statuses={statuses}
        onDownload={download}
        onCopyText={copyAll}
        copied={copied}
        after={Object.fromEntries(Object.entries(madeAssets).map(([k, id]) => [k, <LinkPrompt key={id} target={{ assetId: id! }} trigger="Posted it? Paste the link" compact />]))}
      />
      {toast && (
        <div className="toast" key={toast.id} aria-hidden="true">
          {toast.text}
        </div>
      )}
    </div>
    </>
  );
}
