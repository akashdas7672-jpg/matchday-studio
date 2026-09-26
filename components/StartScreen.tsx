"use client";

import { useEffect, useRef, useState } from "react";
import { DUR, TYPING, reducedMotion, typingDelays } from "@/lib/motion";
import { RESULT_H, RESULT_W, drawResultGraphic } from "@/lib/graphics/result";
import type { GraphicSpec } from "@/lib/graphics/common";
import { RIVERSIDE_EXAMPLE } from "@/lib/sample";
import { BriefSchema } from "@/lib/schemas";
import GraphicCanvas from "./GraphicCanvas";

interface Props {
  /** Read the description and go straight to the graphic. */
  onMake: (clubName: string, description: string) => void;
  /** Open the empty form, carrying over the club name if typed. */
  onFillIn: (clubName: string) => void;
  onExample: () => void;
  /** /?demo=1: type the example and press Make my post, for recording the demo video. */
  demo?: boolean;
}

/** What demo mode types: the club, then the sentence from the placeholder. */
export const DEMO_CLUB = "Riverside Athletic";

/** The fictional example, drawn by the same renderer as the real posts. It carries the burned-in "fictional" tag. */
const EXAMPLE_SPEC: GraphicSpec = { brief: BriefSchema.parse(RIVERSIDE_EXAMPLE), photo: null, fictional: true, layout: "scoreline" };

export const DESCRIBE_PLACEHOLDER = "We drew 2–2 with Oakfield. Sam and Priya scored. Next game Saturday at home vs Hillside.";

export default function StartScreen({ onMake, onFillIn, onExample, demo = false }: Props) {
  const [club, setClub] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const clubRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const makeRef = useRef<HTMLButtonElement | null>(null);

  // Demo mode (DESIGN.md, Motion, moment 8). Any real key or tap hands control back at once.
  useEffect(() => {
    if (!demo) return;
    let stopped = false;
    const timers: number[] = [];
    const wait = (ms: number) => new Promise<void>((r) => timers.push(window.setTimeout(r, ms)));
    const stop = (e: Event) => {
      if (e.isTrusted) stopped = true;
    };
    window.addEventListener("keydown", stop, true);
    window.addEventListener("pointerdown", stop, true);
    const type = async (el: HTMLInputElement | HTMLTextAreaElement | null, value: string, set: (v: string) => void) => {
      el?.focus({ preventScroll: true });
      const delays = typingDelays(value);
      for (let i = 1; i <= value.length && !stopped; i++) {
        set(value.slice(0, i));
        await wait(delays[i - 1]);
      }
    };
    (async () => {
      await wait(DUR.hero + DUR.base); // let the floodlights come up first
      if (reducedMotion()) {
        setClub(DEMO_CLUB);
        setText(DESCRIBE_PLACEHOLDER);
        await wait(DUR.hero);
      } else {
        await type(clubRef.current, DEMO_CLUB, setClub);
        await wait(TYPING.beat);
        await type(textRef.current, DESCRIBE_PLACEHOLDER, setText);
        await wait(DUR.hero);
      }
      if (stopped || !makeRef.current) return;
      // A visible press, then the real submit.
      makeRef.current.focus({ preventScroll: true });
      makeRef.current.setAttribute("data-pressed", "");
      await wait(DUR.fast);
      makeRef.current?.removeAttribute("data-pressed");
      if (!stopped) formRef.current?.requestSubmit();
    })();
    return () => {
      stopped = true;
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("keydown", stop, true);
      window.removeEventListener("pointerdown", stop, true);
    };
  }, [demo]);
  const exampleRef = useRef<HTMLCanvasElement | null>(null);

  return (
    <section className="stage stage--empty" aria-label="Start">
      <div className="viewport" id="stage-panel">
        <div className="start">
          <form
            ref={formRef}
            className="start__form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) {
                setError("Tell us what happened first, or fill in the details yourself.");
                textRef.current?.focus();
                return;
              }
              onMake(club, text);
            }}
          >
            <h1 className="display">Make your matchday posts</h1>
            <p className="start__sub">Type what happened. You get a feed post, a story and a caption to check.</p>
            <div className="field start__club">
              <label htmlFor="start-club">Your club</label>
              <input id="start-club" ref={clubRef} value={club} onChange={(e) => setClub(e.target.value)} maxLength={60} autoComplete="organization" />
            </div>
            <div className="field">
              <label htmlFor="start-what">What happened?</label>
              <textarea
                id="start-what"
                ref={textRef}
                rows={4}
                maxLength={600}
                value={text}
                placeholder={DESCRIBE_PLACEHOLDER}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "start-what-err" : undefined}
                onChange={(e) => {
                  setText(e.target.value);
                  if (error) setError(null);
                }}
              />
              {error && (
                <span className="error" id="start-what-err" role="alert">
                  {error}
                </span>
              )}
            </div>
            <button ref={makeRef} type="submit" className="btn btn--primary btn--touch start__make">
              Make my post
            </button>
            <div className="start__links">
              <button type="button" className="linkbtn" onClick={() => onFillIn(club)}>
                Fill in the details myself
              </button>
              <button type="button" className="linkbtn" onClick={onExample}>
                See an example
              </button>
            </div>
          </form>
          <figure className="start__example">
            <div className="start__art" data-morph="hero">
              <GraphicCanvas
                canvasRef={exampleRef}
                width={RESULT_W}
                height={RESULT_H}
                label="Example feed post for a fictional match: Riverside Athletic 2–1 Harbourside Rovers"
                drawKey="start-example"
                draw={(ctx) => drawResultGraphic(ctx, EXAMPLE_SPEC)}
              />
            </div>
            <figcaption>Example</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
