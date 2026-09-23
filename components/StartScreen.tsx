"use client";

import { useRef, useState } from "react";

interface Props {
  /** Read the description and go straight to the graphic. */
  onMake: (clubName: string, description: string) => void;
  /** Open the empty form, carrying over the club name if typed. */
  onFillIn: (clubName: string) => void;
  onExample: () => void;
}

export const DESCRIBE_PLACEHOLDER = "We drew 2–2 with Oakfield. Sam and Priya scored. Next game Saturday at home vs Hillside.";

export default function StartScreen({ onMake, onFillIn, onExample }: Props) {
  const [club, setClub] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  return (
    <section className="stage stage--empty" aria-label="Start">
      <div className="viewport" id="stage-panel">
        <div className="start">
          <form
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
            <div className="field start__club">
              <label htmlFor="start-club">Your club</label>
              <input id="start-club" value={club} onChange={(e) => setClub(e.target.value)} maxLength={60} autoComplete="organization" />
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
            <button type="submit" className="btn btn--primary btn--touch start__make">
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
        </div>
      </div>
    </section>
  );
}
