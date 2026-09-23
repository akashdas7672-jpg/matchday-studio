"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import type { GraphicSpec, Region } from "@/lib/graphics/common";
import { RESULT_H, RESULT_W, drawResultGraphic } from "@/lib/graphics/result";
import { STORY_H, STORY_W, drawStoryGraphic } from "@/lib/graphics/story";
import GraphicCanvas from "./GraphicCanvas";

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
  onCreate: () => void;
  /** True while required details are missing and placeholders are drawn. */
  isDraft: boolean;
  children?: ReactNode;
}

const DIMS: Record<Which, { w: number; h: number }> = {
  result: { w: RESULT_W, h: RESULT_H },
  story: { w: STORY_W, h: STORY_H },
};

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
  isDraft,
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
  const pad = vp.w < 600 ? 24 : 48;
  const fitScale = vp.w && vp.h ? Math.min((vp.w - pad) / dims.w, (vp.h - pad) / dims.h, 1) : 0.3;
  // Phones always fit (the actual-size toggle is hidden there).
  const full = zoom === "full" && vp.w > 600;
  const scale = full ? 1 : fitScale;
  const frameW = Math.round(dims.w * scale);
  const frameH = Math.round(dims.h * scale);

  useEffect(() => {
    if (zoom === "full" && viewportRef.current) viewportRef.current.scrollTo({ top: 0, left: 0 });
  }, [zoom, view]);

  const drawKey = spec ? JSON.stringify(spec.brief) + "|" + (spec.photo ? "photo" : "nophoto") + "|" + spec.fictional : "none";

  if (empty || !spec) {
    return (
      <section className="stage stage--empty" aria-label="Start">
        <div className="viewport" id="stage-panel">
          <div className="empty">
            <h1 className="display">Make your matchday posts</h1>
            <p>Enter the score and what happened. You get a feed image, a story image and a ready-to-edit caption.</p>
            <div className="empty__actions">
              <button type="button" className="btn btn--primary btn--touch" onClick={onCreate}>
                Start with my match
              </button>
              <button type="button" className="btn btn--quiet btn--touch" onClick={onTryExample}>
                Try a fictional example
              </button>
            </div>
          </div>
        </div>
      </section>
    );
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
            <button
              type="button"
              className="btn btn--quiet btn--sm strip__zoom"
              aria-pressed={zoom === "full"}
              onClick={() => onZoom(zoom === "full" ? "fit" : "full")}
            >
              {zoom === "full" ? "Fit to screen" : "Actual size"}
            </button>
          )}
        </div>

        <Tabs.Content asChild value={view} forceMount>
          <div id="stage-panel" ref={viewportRef} className={`viewport ${full && view !== "copy" ? "viewport--full" : ""}`}>
            {view === "copy" && <div className="sheet">{children}</div>}
            {/* Canvases stay mounted on the Caption tab so downloads always work. */}
            <div hidden={view === "copy"} style={{ display: view === "copy" ? "none" : "contents" }}>
              <div className="artframe" style={{ width: frameW, height: frameH }}>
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
                      draw={(ctx) => (which === "result" ? drawResultGraphic(ctx, spec) : drawStoryGraphic(ctx, spec))}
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
