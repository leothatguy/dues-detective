import { useState } from "react";
import receipt from "../assets/receipt.webp";
import phoneReceipt from "../assets/receipt-phone.webp";
import { TOUR } from "../lib/demo";
import { go } from "../lib/router";
import { useWorkspaceLink } from "../lib/useWorkspaceLink";
import { OpeningNavigation } from "./Navigation";
import "./Opening.css";

export function Opening() {
  const { session, link, openGroups } = useWorkspaceLink();
  return (
    <section className="opening" aria-labelledby="opening-title">
      <div className="opening-frame">
        <OpeningNavigation />
        <div className="opening-copy">
          <h1 id="opening-title">Who paid <span>for whom?</span></h1>
          <p className="opening-intro">
            You collect money for a group. 105.00 arrives marked GARCIA and two families fit. One reply places four transfers and shows who still owes 70.00.
          </p>
          <div className="opening-actions">
            <button className="opening-primary" onClick={() => go("/demo")}>
              Try the demo
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M2 10h15m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {session.enabled && (
              <button disabled={session.loading} {...link}>
                {openGroups ? "My groups" : "Start a group"}
              </button>
            )}
          </div>
          <p className="opening-note">
            <span>Fictional club. No sign-in needed.</span>
            <span className="opening-watch">
              <a href="/watch.html">
                <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 2.5 13 8l-9 5.5z" fill="currentColor" />
                </svg>
                Watch in 49 seconds
              </a>
              <a href={TOUR} target="_blank" rel="noreferrer">2-minute tour <span aria-hidden="true">↗</span></a>
            </span>
          </p>
        </div>
        <Receipt />
        <a className="opening-compare" href="#example">
          <span>See how <span className="num">105.00</span> could fit either family</span>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3v17m-7-7 7 7 7-7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </div>
    </section>
  );
}

function Receipt() {
  const [unavailable, setUnavailable] = useState(false);
  if (unavailable) {
    return (
      <div className="opening-print opening-reprint">
        <div className="num">
          <span>2 NOV 2026</span>
          <strong>GARCIA</strong>
          <span>105.00</span>
        </div>
      </div>
    );
  }
  return (
    <picture className="opening-print">
      <source media="(width < 56rem)" srcSet={phoneReceipt} />
      <img
        src={receipt}
        alt="The GARCIA transfer of 105.00 on 2 November could cover either the Mill Road or Elm Street family."
        fetchPriority="high"
        onError={() => setUnavailable(true)}
      />
    </picture>
  );
}
