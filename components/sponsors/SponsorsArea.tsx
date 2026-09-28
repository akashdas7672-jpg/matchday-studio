"use client";

import { useEffect, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import AddDeal from "./AddDeal";
import ConfirmPromises from "./ConfirmPromises";
import DealView from "./DealView";
import ImportSheet from "./ImportSheet";
import ReportView from "./ReportView";
import SeasonFile from "./SeasonFile";
import SponsorsHome from "./SponsorsHome";

/**
 * Sponsors (a section of the Season area): Add a deal -> Confirm what was
 * promised -> Watch it fill -> Share the report. One primary action per
 * screen, plain English.
 */

export type Screen = { name: "home" } | { name: "add" } | { name: "import" } | { name: "confirm"; dealId: string } | { name: "deal"; dealId: string } | { name: "report"; dealId: string };

export default function SponsorsArea({ onMessage, clubHint }: { onMessage: (text: string) => void; clubHint: string }) {
  const { ready, ledger } = useSeason();
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const main = useRef<HTMLDivElement | null>(null);
  const first = useRef(true);

  // A deal that disappears (deleted data, another tab) sends you home.
  const dealId = screen.name === "confirm" || screen.name === "deal" || screen.name === "report" ? screen.dealId : null;
  const missing = dealId !== null && ready && !ledger.deals.some((d) => d.id === dealId);
  useEffect(() => {
    if (missing) setScreen({ name: "home" });
  }, [missing]);

  // Each screen starts at the top with its heading focused, so screen readers hear where they are.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    main.current?.closest("main")?.scrollTo({ top: 0 });
    main.current?.querySelector<HTMLElement>("h1, h2")?.focus({ preventScroll: true });
  }, [screen]);

  const go = (next: Screen) => setScreen(next);

  return (
    <div ref={main} className="sponsors__inner" aria-busy={!ready}>
        {screen.name === "home" && <SponsorsHome onGo={go} onMessage={onMessage} />}
        {screen.name === "import" && (
          <ImportSheet
            onBack={() => go({ name: "home" })}
            onDone={(message) => {
              onMessage(message);
              go({ name: "home" });
            }}
          />
        )}
        {screen.name === "add" && <AddDeal clubHint={clubHint} onCancel={() => go({ name: "home" })} onAdded={(id) => go({ name: "confirm", dealId: id })} />}
        {screen.name === "confirm" && !missing && (
          <ConfirmPromises
            dealId={screen.dealId}
            onBack={() => go(ledger.deliverables.some((d) => d.dealId === screen.dealId) ? { name: "deal", dealId: screen.dealId } : { name: "home" })}
            onDone={(n) => {
              onMessage(n === 1 ? "1 promise added" : `${n} promises added`);
              go({ name: "deal", dealId: screen.dealId });
            }}
          />
        )}
        {screen.name === "deal" && !missing && <DealView dealId={screen.dealId} onGo={go} />}
        {screen.name === "report" && !missing && (
          <ReportView sponsorId={ledger.deals.find((d) => d.id === screen.dealId)!.sponsorId} onBack={() => go({ name: "deal", dealId: screen.dealId })} />
        )}
        {screen.name === "home" && <SeasonFile onMessage={onMessage} />}
    </div>
  );
}
