# Kirpa · Listing-to-Content Engine

One property in, five channel-ready marketing pieces out — written only from the
facts you enter, and held back from publishing until a Trakheesi permit number is
attached.

This is a self-contained demo: a single HTML file, no build step, deployable to
GitHub Pages as-is.

---

## What it does

Enter a listing (community, type, beds/baths, size, price, standout features, listing
type, tone, permit number) and it produces, in one pass:

- **Portal description** — long-form copy for Property Finder / Bayut
- **Instagram caption** — with hashtags
- **WhatsApp blurb** — short broadcast message
- **Marketing email** — subject + body
- **Reel script** — a 15-second hook and shot list

Two things sit around the generation, and they're the point of the demo:

1. **A permit gate.** In Dubai, every property advert — portal, social, WhatsApp,
   print — must carry a valid Trakheesi permit number before it goes out, and
   advertising without one is a RERA violation. So the engine won't produce a
   *publishable* pack without a permit number: every output is stamped **DRAFT — do
   not publish** until one is entered, and off-plan listings additionally require the
   developer name, escrow account, completion date, and broker phone that Dubai
   mandates on off-plan ads.

2. **A fabrication guard.** The copy is generated only from the facts you supply.
   A post-generation audit flags any hallucination-prone claim (sea view, private
   pool, "fully upgraded", etc.) that appears in the copy but wasn't in your facts,
   so nobody publishes an amenity the property doesn't have.

---

## What's real vs. what isn't — read this before demoing

Honesty matters more than looking clever, so the boundaries are explicit:

- **The permit gate checks presence and format only.** It confirms a permit number
  is present and looks plausible. It does **not** verify the number against the live
  DLD Trakheesi system — that's credential-gated and isn't faked here. Same clean
  separation as the Listing Desk tool: rule-based checks are buildable now; live
  verification needs credentials.
- **The copy generation tries the live model first.** It calls Claude (Sonnet) and,
  if that isn't reachable — which it won't be on plain GitHub Pages without a key —
  it falls back to a built-in template engine (`localBrain`). The fallback is
  clearly labelled **"Offline draft (template)"** in the UI; it never pretends to be
  the model. Live output reads noticeably better; the fallback exists so the demo
  always works.
- **The fabrication guard is a heuristic**, not a guarantee. It catches the common
  invented claims; it isn't a proof that every line is grounded.

---

## Architecture (one source of truth)

All the pure, testable logic — the permit gate, the off-plan rules, the fabrication
audit, and the offline template engine — lives in one block inside the HTML:

```
<script id="engine-core"> ... </script>
```

The browser runs it. The node test suite (`test.js`) **extracts that same block and
runs it**, so the tests can't drift from what ships. The DOM wiring and the live
model call sit in a separate script and aren't unit-tested (network + DOM).

The generated pack always matches this contract, whether it came from the live model
or the offline fallback:

```json
{
  "meta": {
    "permitNumber": "...",
    "transactionType": "secondary_sale | rental | offplan",
    "tone": "luxury | accessible | investor",
    "factsUsed": ["..."],
    "compliance": { "status": "PASS | HOLD", "blockers": [], "warnings": [] },
    "source": "live | offline"
  },
  "channels": {
    "portalDescription": { "title": "", "body": "" },
    "instagram":        { "caption": "", "hashtags": [] },
    "whatsapp":         { "text": "" },
    "email":            { "subject": "", "body": "" },
    "reel":             { "hook": "", "script": "" }
  }
}
```

---

## Run the tests

```bash
node test.js
```

35 assertions cover the contract shape, the permit gate (empty → HOLD, present →
PASS), the off-plan disclosure rules, the fabrication guard (clean template passes;
injected claims get flagged; supplied features don't), tone variation, and
contract parity between the offline and live paths.

---

## Deploy

It's one file. Drop `kirpa-listing-content-engine.html` into a GitHub Pages repo (or
any static host) and open it. No server, no keys, no build.

---

## Files

- `kirpa-listing-content-engine.html` — the demo (self-contained)
- `test.js` — node test harness (extracts and runs `engine-core`)
- `README.md` — this file
