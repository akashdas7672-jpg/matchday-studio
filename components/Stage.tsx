"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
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
  isDraft: boolean;
  children?: ReactNode;
}

const DIMS: Record<Which, { w: number; h: number }> = {
  result: { w: RESULT_W, h: RESULT_H },
  story: { w: STORY_W, h: STORY_H },
};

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
  }, []);

  const active: Which = view === "story" ? "story" : "result";
  const dims = DIMS[active];
  const pad = vp.w < 600 ? 24 : 48;
  const fitScale = vp.w && vp.h ? Math.min((vp.w - pad) / dims.w, (vp.h - pad) / dims.h, 1) : 0.3;
  const scale = zoom === "full" ? 1 : fitScale;
  const frameW = Math.round(dims.w * scale);
  const frameH = Math.round(dims.h * scale);

  // When switching to 100%, start scrolled to the top-left so the header is visible.
  useEffect(() => {
    if (zoom === "full" && viewportRef.current) viewportRef.current.scrollTo({ top: 0, left: 0 });
  }, [zoom, view]);

  const drawKey = spec ? JSON.stringify(spec.brief) + "|" + (spec.photo ? "photo" : "nophoto") + "|" + spec.fictional : "none";

  return (
    <Tabs.Root asChild value={view} onValueChange={(v) => onView(v as View)}>
      <section className="stage" aria-label="Artwork stage">
        <div className="strip">
          <Tabs.List className="strip__tabs" aria-label="Outputs">
            {(
              [
                ["result", "Result", "1080 × 1350"],
                ["story", "Story", "1080 × 1920"],
                ["copy", "Copy", "caption · voiceover · CTA"],
              ] as Array<[View, string, string]>
            ).map(([key, label, sub]) => (
              <Tabs.Trigger key={key} value={key} id={`tab-${key}`} className="tab">
                <span className="display">{label}</span>
                <small>{sub}</small>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {view !== "copy" && (
            <div className="strip__tools">
              <ToggleGroup.Root
                type="single"
                className="seg"
                aria-label="Zoom"
                value={zoom}
                onValueChange={(v) => {
                  if (v) onZoom(v as Zoom);
                }}
              >
                <ToggleGroup.Item value="fit">Fit</ToggleGroup.Item>
                <ToggleGroup.Item value="full">100%</ToggleGroup.Item>
              </ToggleGroup.Root>
            </div>
          )}
        </div>

        <Tabs.Content asChild value={view} forceMount>
          <div id="stage-panel" ref={viewportRef} className={`viewport ${zoom === "full" && view !== "copy" ? "viewport--full" : ""}`}>
        {view === "copy" && <div className="sheet">{children}</div>}
        {(empty || !spec) && view !== "copy" && (
          <div className="empty" role="region" aria-label="No artwork yet">
            <div className="display">No artwork yet</div>
            <p>Pick a starting point. The stage shows the real graphic as soon as there are facts to draw.</p>
            <div className="empty__actions">
              <button type="button" className="btn btn--primary btn--touch" onClick={onTryExample}>
                Try a fictional match
              </button>
              <button type="button" className="btn btn--ghost btn--touch" onClick={onCreate}>
                Create my match
              </button>
            </div>
          </div>
        )}
        {spec && !empty && (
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
                        ? `Result graphic: ${spec.brief.clubName} ${spec.brief.clubScore}-${spec.brief.opponentScore} ${spec.brief.opponent}`
                        : `Story graphic with score, three match notes and next fixture for ${spec.brief.clubName}`
                    }
                    drawKey={drawKey}
                    draw={(ctx) => (which === "result" ? drawResultGraphic(ctx, spec) : drawStoryGraphic(ctx, spec))}
                    onRendered={(r, settled, loaded) => {
                      setRegions((prev) => (JSON.stringify(prev[which]) === JSON.stringify(r) ? prev : { ...prev, [which]: r }));
                      onRendered(which, settled, loaded);
                    }}
                  />
                  {which === active &&
                    regions[which].map((r) => (
                      <button
                        key={r.field + r.y}
                        type="button"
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
                      >
                        <span className="hit__tag" aria-hidden="true">
                          {r.label}
                        </span>
                      </button>
                    ))}
                </div>
              ))}
            </div>
            <div className="stage__meta" aria-hidden="true">
              <span>
                <b>{active === "result" ? "Result" : "Story"}</b> {dims.w} × {dims.h} px
              </span>
              <span>{zoom === "full" ? "100%" : `${Math.round(scale * 100)}% fit`}</span>
              {isDraft && <span>Draft: placeholders fill any blank facts</span>}
              {spec.fictional && <span>Fictional example data</span>}
            </div>
          </div>
        )}
          </div>
        </Tabs.Content>
      </section>
    </Tabs.Root>
  );
}
