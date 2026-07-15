/*
 * test.js — extracts the <script id="engine-core"> block from the demo HTML
 * and runs the real engine in node. No duplicated logic: the browser and the
 * tests execute the same source, so the tests can never quietly drift from it.
 *
 * Run:  node test.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const HTML = path.join(__dirname, "kirpa-listing-content-engine.html");

// ---- extract engine-core -------------------------------------------------
const html = fs.readFileSync(HTML, "utf8");
const m = html.match(/<script id="engine-core">([\s\S]*?)<\/script>/);
if (!m) {
  console.error("FATAL: could not find <script id=\"engine-core\"> in the HTML.");
  process.exit(1);
}
const sandbox = { module: { exports: {} }, window: undefined, console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
try {
  vm.runInContext(m[1], sandbox, { filename: "engine-core.js" });
} catch (e) {
  console.error("FATAL: engine-core failed to evaluate:", e.message);
  process.exit(1);
}
const E = sandbox.KirpaEngine || sandbox.module.exports;
if (!E || !E.localBrain) {
  console.error("FATAL: engine-core did not export KirpaEngine.");
  process.exit(1);
}

// ---- tiny assert framework ----------------------------------------------
let pass = 0, fail = 0;
const fails = [];
function ok(cond, name) {
  if (cond) { pass++; } else { fail++; fails.push(name); }
}
function eq(a, b, name) { ok(a === b, name + "  (got: " + JSON.stringify(a) + ")"); }

// ---- fixtures ------------------------------------------------------------
const baseResale = {
  community: "Dubai Marina", type: "Apartment", beds: "2", baths: "2",
  size: "1250", price: "2400000",
  features: ["High floor", "Marina view", "Upgraded kitchen"],
  transactionType: "secondary_sale", tone: "luxury", permit: "7128462913"
};

// =========================================================================
// 1. JSON CONTRACT SHAPE
// =========================================================================
const pack = E.localBrain(baseResale);
ok(pack && pack.meta && pack.channels, "contract: has meta + channels");
ok(!!pack.channels.portalDescription.title, "contract: portal has title");
ok(!!pack.channels.portalDescription.body, "contract: portal has body");
ok(!!pack.channels.instagram.caption, "contract: instagram has caption");
ok(Array.isArray(pack.channels.instagram.hashtags), "contract: instagram hashtags is array");
ok(!!pack.channels.whatsapp.text, "contract: whatsapp has text");
ok(!!pack.channels.email.subject, "contract: email has subject");
ok(!!pack.channels.email.body, "contract: email has body");
ok(!!pack.channels.reel.hook, "contract: reel has hook");
ok(!!pack.channels.reel.script, "contract: reel has script");
eq(pack.meta.transactionType, "secondary_sale", "contract: meta echoes transactionType");
eq(pack.meta.tone, "luxury", "contract: meta echoes tone");
ok(Array.isArray(pack.meta.factsUsed), "contract: meta.factsUsed is array");

// =========================================================================
// 2. COMPLIANCE GATE — the permit rule
// =========================================================================
const noPermit = E.validateCompliance(Object.assign({}, baseResale, { permit: "" }));
eq(noPermit.status, "HOLD", "gate: empty permit -> HOLD");
ok(noPermit.blockers.length >= 1, "gate: empty permit produces a blocker");

const withPermit = E.validateCompliance(baseResale);
eq(withPermit.status, "PASS", "gate: valid permit -> PASS");
eq(withPermit.blockers.length, 0, "gate: valid permit has no blockers");

const oddPermit = E.validateCompliance(Object.assign({}, baseResale, { permit: "abc" }));
eq(oddPermit.status, "PASS", "gate: odd permit still PASS (present) ...");
ok(oddPermit.warnings.length >= 1, "gate: ...but warns on unusual format");

// the pack's own compliance mirrors the standalone validator
eq(E.localBrain(Object.assign({}, baseResale, { permit: "" })).meta.compliance.status, "HOLD",
  "gate: pack.meta.compliance reflects HOLD");

// =========================================================================
// 3. OFF-PLAN DISCLOSURE RULES
// =========================================================================
const offplanBare = E.validateCompliance({
  community: "Dubai Hills", type: "Apartment", permit: "9911",
  transactionType: "offplan"
});
eq(offplanBare.status, "PASS", "offplan: permit present -> not blocked");
ok(offplanBare.warnings.length === 4, "offplan: all 4 disclosures flagged when missing");

const offplanFull = E.validateCompliance({
  community: "Dubai Hills", type: "Apartment", permit: "9911",
  transactionType: "offplan",
  developer: "Emaar", escrow: "ESC-1234", completion: "Q4 2027", brokerPhone: "+97150..."
});
eq(offplanFull.warnings.length, 0, "offplan: complete disclosures -> no warnings");

// resale should NOT get off-plan warnings
eq(E.validateCompliance(baseResale).warnings.length, 0, "offplan: resale is unaffected");

// =========================================================================
// 4. ANTI-FABRICATION GUARD
// =========================================================================
// localBrain output should be clean — it only uses supplied facts
const cleanAudit = E.auditFabrication(pack, {
  community: baseResale.community, type: baseResale.type, features: baseResale.features
});
ok(cleanAudit.clean, "fabrication: localBrain output passes clean");
eq(cleanAudit.flagged.length, 0, "fabrication: no false positives on template output");

// inject a fabricated claim not present in the facts -> must be flagged
const dirty = JSON.parse(JSON.stringify(pack));
dirty.channels.portalDescription.body += " Enjoy the private pool and sea view from every room.";
const dirtyAudit = E.auditFabrication(dirty, {
  community: baseResale.community, type: baseResale.type, features: baseResale.features
});
ok(!dirtyAudit.clean, "fabrication: injected claims are caught");
ok(dirtyAudit.flagged.indexOf("private pool") !== -1, "fabrication: flags 'private pool'");
ok(dirtyAudit.flagged.indexOf("sea view") !== -1, "fabrication: flags 'sea view'");

// a claim that IS in the supplied facts must NOT be flagged
const withPoolFacts = { community: "Palm", type: "Villa", features: ["private pool", "garden"] };
const poolPack = E.localBrain({ community: "Palm", type: "Villa", features: ["private pool", "garden"], permit: "1" });
const poolAudit = E.auditFabrication(poolPack, withPoolFacts);
ok(poolAudit.clean, "fabrication: a supplied feature is not flagged as fabricated");

// =========================================================================
// 5. TONE + PARITY
// =========================================================================
const investor = E.localBrain(Object.assign({}, baseResale, { tone: "investor" }));
eq(investor.meta.tone, "investor", "tone: investor echoed in meta");
ok(investor.channels.portalDescription.body !== pack.channels.portalDescription.body,
  "tone: investor copy differs from luxury copy");

// localBrain exposes exactly the fields the UI/live-path expect
const keys = Object.keys(pack.channels).sort().join(",");
eq(keys, "email,instagram,portalDescription,reel,whatsapp", "parity: channel keys are the fixed contract set");

// parseFeatures splits on commas/newlines/semicolons and trims
const pf = E.parseFeatures("High floor,  marina view;\nsea view");
eq(pf.length, 3, "parity: parseFeatures splits mixed delimiters");
eq(pf[1], "marina view", "parity: parseFeatures trims whitespace");

// =========================================================================
console.log("");
console.log("  Kirpa Listing-to-Content Engine — test suite");
console.log("  ------------------------------------------------");
if (fail === 0) {
  console.log("  PASS  " + pass + "/" + (pass + fail) + " assertions green");
  console.log("");
  process.exit(0);
} else {
  console.log("  FAIL  " + fail + " of " + (pass + fail) + " failed:");
  fails.forEach(function (f) { console.log("    ✗ " + f); });
  console.log("");
  process.exit(1);
}
