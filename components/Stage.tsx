"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import type { GraphicSpec, Layout, Region } from "@/lib/graphics/common";
import { RESULT_H, RESULT_W, drawResultGraphic } from "@/lib/graphics/result";
import { marksKey } from "@/lib/graphics/sponsors";
import { STORY_H, STORY_W, drawStoryGraphic } from "@/lib/graphics/story";
import GraphicCanvas from "./GraphicCanvas";
import StartScreen from "./StartScreen";

export type View = "result" | "story" | "copy";
export type Zoom = "fit" | "full";
export type Which = "result" | "story";

interface Props {
  view: View;
  onView: (v: View) => void;
  zoom: Zoom;
  onZoom: (z: Zoom) => void;
  spec: GraphicSpec | null;
  empty: boolean;
  resultRef: RefObject<HTMLCanvasElement | null>;
  storyRef: RefObject<HTMLCanvasElement | null>;
  onRendered: (which: Which, fontsSettled: boolean, fontsLoaded: boolean) => void;
  onFocusField: (field: string) => void;
  onTryExample: () => void;
  onCreate: (clubName: string) => void;
  onDescribe: (clubName: string, description: string) => void;
  /** True while required details are missing and placeholders are drawn. */
  isDraft: boolean;
  /** One line after "Make my post", e.g. "We filled in 6 details. Check the highlighted ones." */
  notice?: string | null;
  layout: Layout;
  onLayout: (layout: Layout) => void;
  /** Changes when the graphic should build in (after Make my post). */
  buildNonce: number;
  /** Wait this long before building (while the frame morphs in from the start screen). */
  buildDelay?: number;
  /** /?demo=1 on the start screen. */
  demo?: boolean;
  children?: ReactNode;
}

const DIMS: Record<Which, { w: number; h: number }> = {
  result: { w: RESULT_W, h: RESULT_H },
  story: { w: STORY_W, h: STORY_H },
};

const LAYOUT_NAME: Record<Layout, string> = { scoreline: "Scoreline", classic: "Classic" };
const OTHER: Record<Layout, Layout> = { scoreline: "classic", classic: "scoreline" };

const TABS: Array<[View, string, string]> = [
  ["result", "Feed post", "Post"],
  ["story", "Story", "Story"],
  ["copy", "Caption & script", "Caption"],
];

export default function Stage({
  view,
  onView,
  zoom,
  onZoom,
  spec,
  empty,
  resultRef,
  storyRef,
  onRendered,
  onFocusField,
  onTryExample,
  onCreate,
  onDescribe,
  isDraft,
  notice,
  layout,
  onLayout,
  buildNonce,
  buildDelay = 0,
  demo = false,
  children,
}: Props) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const [regions, setRegions] = useState<Record<Which, Region[]>>({ result: [], story: [] });

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setVp({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setVp({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
    // Re-attach when the empty screen is swapped for the artwork viewport.
  }, [empty, spec === null]);

  const active: Which = view === "story" ? "story" : "result";
  const dims = DIMS[active];
  // Matches the viewport's CSS padding, which leaves room above and below for the stage notes.
  const phone = vp.w < 600;
  const padX = phone ? 24 : 64;
  const padY = phone ? 88 : 112;
  const fitScale = vp.w && vp.h ? Math.min((vp.w - padX) / dims.w, (vp.h - padY) / dims.h, 1) : 0.3;
  // Phones always fit (the actual-size toggle is hidden there).
  const full = zoom === "full" && vp.w > 600;
  const scale = full ? 1 : fitScale;
  const frameW = Math.round(dims.w * scale);
  const frameH = Math.round(dims.h * scale);

  useEffect(() => {
    if (zoom === "full" && viewportRef.current) viewportRef.current.scrollTo({ top: 0, left: 0 });
  }, [zoom, view]);

  const drawKey = spec ? JSON.stringify(spec.brief) + "|" + (spec.photo ? "photo" : "nophoto") + "|" + spec.fictional + "|" + spec.layout + "|" + marksKey(spec.sponsors) + "|" + (spec.notice ?? "") : "none";

  if (empty || !spec) {
    return <StartScreen onMake={onDescribe} onFillIn={onCreate} onExample={onTryExample} demo={demo} />;
  }

  return (
    <Tabs.Root asChild value={view} onValueChange={(v) => onView(v as View)}>
      <section className="stage" aria-label="Your posts">
        <div className="strip">
          <Tabs.List className="strip__tabs" aria-label="Outputs">
            {TABS.map(([key, label, short]) => (
              <Tabs.Trigger key={key} value={key} id={`tab-${key}`} className="tab">
                <span className="label-long">{label}</span>
                <span className="label-short">{short}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {view !== "copy" && (
            <div className="strip__tools">
              <button
                type="button"
                className="stylebtn"
                aria-label={`Style: ${LAYOUT_NAME[layout]}. Switch to ${LAYOUT_NAME[OTHER[layout]]}`}
                title={`Switch to ${LAYOUT_NAME[OTHER[layout]]}`}
                onClick={() => onLayout(OTHER[layout])}
              >
                <span className="stylebtn__label">Style</span>
                <span className="stylebtn__value">{LAYOUT_NAME[layout]}</span>
              </button>
              <button
                type="button"
                className="btn btn--quiet btn--sm strip__zoom"
                aria-pressed={zoom === "full"}
                onClick={() => onZoom(zoom === "full" ? "fit" : "full")}
              >
                {zoom === "full" ? "Fit to screen" : "Actual size"}
              </button>
            </div>
          )}
        </div>

        <Tabs.Content asChild value={view} forceMount>
          <div id="stage-panel" ref={viewportRef} className={`viewport ${full && view !== "copy" ? "viewport--full" : ""}`}>
            {notice && view !== "copy" && (
              <p className="stage__notice" role="status">
                {notice}
              </p>
            )}
            {view === "copy" && <div className="sheet paper">{children}</div>}
            {/* Canvases stay mounted on the Caption tab so downloads always work. */}
            <div hidden={view === "copy"} style={{ display: view === "copy" ? "none" : "contents" }}>
              <div className="artframe" data-morph="hero" key={buildNonce} style={{ width: frameW, height: frameH }}>
                {(["result", "story"] as Which[]).map((which) => (
                  <div key={which} className="art" data-active={which === active} aria-hidden={which !== active}>
                    <GraphicCanvas
                      canvasRef={which === "result" ? resultRef : storyRef}
                      width={DIMS[which].w}
                      height={DIMS[which].h}
                      label={
                        which === "result"
                          ? `Feed post image: ${spec.brief.clubName} ${spec.brief.clubScore}-${spec.brief.opponentScore} ${spec.brief.opponent}`
                          : `Story image with the score, three match notes and the next game for ${spec.brief.clubName}`
                      }
                      drawKey={drawKey}
                      buildNonce={which === active ? buildNonce : 0}
                      buildDelay={buildDelay}
                      deferNonce={which === active ? 0 : buildNonce}
                      draw={(ctx, extras) => (which === "result" ? drawResultGraphic(ctx, { ...spec, ...extras }) : drawStoryGraphic(ctx, { ...spec, ...extras }))}
                      onRendered={(r, settled, loaded) => {
                        setRegions((prev) => (JSON.stringify(prev[which]) === JSON.stringify(r) ? prev : { ...prev, [which]: r }));
                        onRendered(which, settled, loaded);
                      }}
                    />
                    {/* Mouse shortcut only: every field is reachable in the form, so these are not tab stops. */}
                    {which === active &&
                      regions[which].map((r) => (
                        <button
                          key={r.field + r.y}
                          type="button"
                          tabIndex={-1}
                          className="hit"
                          aria-label={r.label}
                          title={r.label}
                          style={{
                            left: `${(r.x / DIMS[which].w) * 100}%`,
                            top: `${(r.y / DIMS[which].h) * 100}%`,
                            width: `${(r.w / DIMS[which].w) * 100}%`,
                            height: `${(r.h / DIMS[which].h) * 100}%`,
                          }}
                          onClick={() => onFocusField(r.field)}
                        />
                      ))}
                  </div>
                ))}
              </div>
              {isDraft && (
                <p className="stage__note" role="status">
                  Some details are missing, so placeholders are shown.
                </p>
              )}
            </div>
          </div>
        </Tabs.Content>
      </section>
    </Tabs.Root>
  );
}
