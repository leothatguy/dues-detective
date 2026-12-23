import { useState } from "react";
import receipt from "../assets/receipt.webp";
import phoneReceipt from "../assets/receipt-phone.webp";
import { go } from "../lib/router";
import { useSession } from "../lib/useSession";
import { Navigation } from "./Navigation";
import "./Opening.css";

export function Opening() {
  const session = useSession();
  return (
    <section className="opening" aria-labelledby="opening-title">
      <div className="opening-frame">
        <Navigation opening />
        <div className="opening-copy">
          <h1 id="opening-title">Who paid <span>for whom?</span></h1>
          <p className="opening-intro">
            Two families owe 105.00 each. One bank transfer just says GARCIA. Who still needs a reminder?
          </p>
          <div className="opening-actions">
            <button className="opening-primary" onClick={() => go("/demo")}>
              Try the demo batch
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M2 10h15m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {session.enabled && (
              <button disabled={session.loading} onClick={() => session.signedIn ? go("/groups") : session.signIn()}>
                Use your own files
              </button>
            )}
          </div>
          <p className="opening-note">Fictional club data. No sign-in needed.</p>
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
