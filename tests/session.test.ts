import { describe, expect, it } from "vitest";
import { clearSession, initialSession, loadExampleSession, type PhotoState, type SessionState } from "@/lib/session";
import { toForm } from "@/lib/form";
import { RIVERSIDE_EXAMPLE } from "@/lib/sample";
import { generateTemplatePack } from "@/lib/templates";
import { makeBrief } from "./helpers";

const fakePhoto: PhotoState = {
  name: "player.jpg",
  dataUrl: "data:image/jpeg;base64,AAAA",
  image: {} as HTMLImageElement,
  permissionConfirmed: true,
};

function busySession(): SessionState {
  const copy = generateTemplatePack(makeBrief({ clubName: "Someone Else FC" }));
  return {
    form: toForm({ ...RIVERSIDE_EXAMPLE, clubName: "Someone Else FC" }),
    errors: { clubName: "x" },
    photo: fakePhoto,
    pack: { copy, source: "sample-template", generatedAt: "2026-09-09T10:00:00Z" },
    copy,
    checked: true,
    step: "pack",
  };
}

describe("loading the fictional example", () => {
  it("clears the photo and its consent tick along with pack, copy and confirmation", () => {
    const next = loadExampleSession(busySession());
    expect(next.photo).toBeNull();
    expect(next.pack).toBeNull();
    expect(next.copy).toBeNull();
    expect(next.checked).toBe(false);
    expect(next.errors).toEqual({});
    expect(next.step).toBe("brief");
    expect(next.form.clubName).toBe("Riverside Athletic");
    expect(next.form.demo).toBe(true);
  });
  it("does not mutate the previous state", () => {
    const before = busySession();
    const snapshot = JSON.stringify({ ...before, photo: before.photo?.name });
    loadExampleSession(before);
    expect(JSON.stringify({ ...before, photo: before.photo?.name })).toBe(snapshot);
  });
});

describe("start blank", () => {
  it("returns the initial session", () => {
    const next = clearSession(busySession());
    expect(next).toEqual(initialSession());
    expect(next.photo).toBeNull();
    expect(next.form.clubName).toBe("");
  });
});
