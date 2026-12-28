"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const M = require("../assets/remit.js");

const TODAY = "2026-12-29";
const loc = (x) => M.fix(M.div(x, M.q(100)), 2); // local minor units -> "1234.56"
let n = 0;
const id = () => "c" + (++n);
const ch = (kind, name, o) => Object.assign(M.blankChannel(id(), kind, name), o);
/* The made-up worked example on the "How it works" tab. Every figure below is worked by hand there. */
function example(o) {
  const st = M.emptyState();
  Object.assign(st, { market: "IN", cur: "USD", amount: "2,000", mid: "85", midAsOf: TODAY, gstRate: "18", gstChecked: "1" });
  st.channels = [
    ch("wire", "SWIFT bank wire", { inter: "25", feePct: "0", feeFixed: "0", markup: "1", localFee: "500", gstConv: "slab", gstFees: "yes", firc: "each" }),
    ch("platform", "Wise", { inter: "0", feePct: "0.5", feeFixed: "4", markup: "0", localFee: "0", gstConv: "none", gstFees: "no", firc: "request" }),
    ch("platform", "PayPal", { inter: "0", feePct: "4.4", feeFixed: "0.30", markup: "3.5", localFee: "0", gstConv: "none", gstFees: "yes" }),
    ch("platform", "Payoneer", { inter: "0", feePct: "0", feeFixed: "0", markup: "2", localFee: "0", gstConv: "none", gstFees: "no", firc: "none" })
  ];
  st.channels.forEach((c) => { c.checkedOn = TODAY; c.checkSig = M.sig(st, c); });
  if (o) o(st);
  return st;
}
const byName = (m, name) => m.channels.find((c) => c.name === name);

test("worked example: every line matches the hand calculation", () => {
  const m = M.model(example(), TODAY);
  assert.deepEqual(m.global.errors, []);
  assert.equal(loc(m.global.midValue), "170000.00");          // 2,000 x 85
  const s = byName(m, "SWIFT bank wire").lines;
  assert.equal(M.fix(s.reach, 0), "197500");                  // cents: 2,000 - 25
  assert.equal(loc(s.converted), "166196.25");                // 1,975 x 84.15
  assert.equal(M.fix(M.div(s.gstConvValue, M.q(100)), 5), "1330.98125"); // 1,000 + 0.5% x 66,196.25
  assert.equal(loc(s.gstConv), "239.58");                     // 18% of 1,330.98125 = 239.5766
  assert.equal(loc(s.gstFees), "90.00");                      // 18% of 500
  assert.equal(loc(s.landed), "165366.67");
  assert.equal(loc(byName(m, "Wise").landed), "168810.00");    // (2,000 - 14) x 85
  const p = byName(m, "PayPal").lines;
  assert.equal(M.fix(p.fee, 0), "8830");                      // 4.4% x 2,000 + 0.30
  assert.equal(loc(p.converted), "156807.19");                // 1,911.70 x 82.025 = 156,807.1925
  assert.equal(loc(p.gstFees), "1303.71");                    // 18% x 88.30 x 82.025 = 1,303.705
  assert.equal(loc(p.landed), "155503.48");
  assert.equal(loc(byName(m, "Payoneer").landed), "166600.00"); // 2,000 x 83.30
  assert.deepEqual(m.ranked.map((r) => r.name), ["Wise", "Payoneer", "SWIFT bank wire", "PayPal"]);
  assert.deepEqual(m.ranked.map((r) => r.rank), [1, 2, 3, 4]);
  assert.equal(loc(m.ranked[3].behind), "13306.52");
  assert.equal(M.fix(byName(m, "SWIFT bank wire").costPct, 2), "2.73"); // 4,633.33 / 170,000
  assert.deepEqual(m.draft, []);
});

/* Misleading way 1: a blank fee read as 0 makes a channel look cheapest. */
test("a blank figure is never 0: the channel is not ranked, and the reason is named", () => {
  const m = M.model(example((st) => { st.channels[2].markup = ""; st.channels[2].localFee = "  "; }), TODAY);
  assert.equal(m.ranked.length, 3);
  assert.equal(m.unranked.length, 1);
  assert.equal(m.unranked[0].name, "PayPal");
  assert.ok(m.unranked[0].errors.some((e) => /FX markup is blank\. Type 0/.test(e)));
  assert.ok(m.unranked[0].errors.some((e) => /Fee in INR is blank/.test(e)));
  const g = M.model(example((st) => { st.channels[0].gstConv = ""; }), TODAY);
  assert.ok(byName(g, "SWIFT bank wire").errors.some((e) => /GST on currency conversion/.test(e)));
  assert.equal(byName(g, "SWIFT bank wire").landed, undefined);
});

/* Misleading way 2: fees guessed or out of date, shown as if they were checked. */
test("ranking is DRAFT until each ranked channel's figures are checked, and editing a figure clears the check", () => {
  assert.deepEqual(M.model(example(), TODAY).draft, []);
  const st = example((s) => { s.channels[1].feePct = "0.45"; });
  assert.equal(M.isChecked(st, st.channels[1]), false);
  const m = M.model(st, TODAY);
  assert.deepEqual(m.draft, ["The figures for Wise are not marked as checked against the provider's current fees."]);
  // changing currency invalidates every mark
  const c = example((s) => { s.cur = "EUR"; });
  assert.equal(M.model(c, TODAY).draft.length, 4);
  const gst = M.model(example((s) => { s.gstChecked = ""; }), TODAY);
  assert.ok(gst.draft.some((d) => /GST rate \(18%\) is not marked as checked/.test(d)));
  assert.equal(M.starterChannels(id).every((c) => c.inter === "" && c.feePct === "" && c.markup === "" && c.localFee === ""), true);
});

/* Misleading way 3: a stale, future or wrong-way mid-market rate. */
test("the mid-market rate must be dated; an old one is DRAFT, a future one refused, a too-good provider rate flagged", () => {
  const old = M.model(example((s) => { s.midAsOf = "2026-12-28"; }), TODAY);
  assert.ok(old.draft.some((d) => /from 2026-12-28, not today/.test(d)));
  const fut = M.model(example((s) => { s.midAsOf = "2026-12-30"; }), TODAY);
  assert.ok(fut.global.errors.some((e) => /after today/.test(e)));
  assert.equal(fut.ranked.length, 0);
  assert.ok(M.model(example((s) => { s.midAsOf = "2026-02-30"; }), TODAY).global.errors.some((e) => /not a date/.test(e)));
  const better = M.model(example((s) => { s.channels[3].fxMode = "rate"; s.channels[3].rate = "85.50"; }), TODAY);
  assert.ok(byName(better, "Payoneer").warnings.some((w) => /better than your mid-market rate/.test(w)));
  assert.equal(M.fix(byName(better, "Payoneer").markup, 4), "-0.5882");
  const typed = M.model(example((s) => { s.channels[3].fxMode = "rate"; s.channels[3].rate = "83.30"; }), TODAY);
  assert.equal(loc(byName(typed, "Payoneer").landed), "166600.00"); // same as a 2% markup
  assert.equal(M.fix(byName(typed, "Payoneer").markup, 3), "2.000");
});

/* Misleading way 4: GST on currency conversion at the wrong slab, base or cap. */
test("rule 32(2)(b) slabs: minimum, both boundaries, the continuous tiers and the cap", () => {
  const v = (rupees) => M.fix(M.div(M.slabValue(M.mul(M.parse(rupees, 2).v, M.q(100))), M.q(100)), 2);
  assert.equal(v("10000"), "250.00");        // 1% = 100, minimum 250
  assert.equal(v("25000"), "250.00");        // exactly the minimum
  assert.equal(v("25000.01"), "250.00");     // 250.0001
  assert.equal(v("50000"), "500.00");
  assert.equal(v("100000"), "1000.00");      // top of tier 1
  assert.equal(v("100000.01"), "1000.00");   // tier 2 starts where tier 1 ends (no jump to 1,500)
  assert.equal(v("1000000"), "5500.00");     // top of tier 2 = 1,000 + 4,500
  assert.equal(v("1000100"), "5500.10");
  assert.equal(v("55500000"), "60000.00");   // 5,500 + 0.1% x 5,45,00,000 = 60,000
  assert.equal(v("90000000"), "60000.00");   // capped
  // typed GST from the bank's advice is used as typed; "none" charges nothing
  const t = M.model(example((s) => { s.channels[0].gstConv = "typed"; s.channels[0].gstConvAmt = "300"; }), TODAY);
  assert.equal(loc(byName(t, "SWIFT bank wire").lines.gstConv), "300.00");
  const none = M.model(example((s) => { s.channels[0].gstConv = "none"; }), TODAY);
  assert.equal(loc(byName(none, "SWIFT bank wire").landed), "165606.25");
  // Philippines: no GST questions at all
  const ph = M.model(example((s) => { s.market = "PH"; s.channels.forEach((c) => { c.domLeg = "no"; }); }), TODAY);
  assert.equal(loc(byName(ph, "SWIFT bank wire").landed), "165696.25"); // 166,196.25 - 500
});

/* Misleading way 5: FIRC/eBRC proof for a GST refund assumed. */
test("FIRC status is the user's record; anything but 'issued for each payment' warns, and India only", () => {
  const m = M.model(example(), TODAY);
  assert.equal(byName(m, "SWIFT bank wire").warnings.some((w) => /FIRC/.test(w)), false);
  assert.ok(byName(m, "Wise").warnings.some((w) => /only on request/.test(w)));
  assert.ok(byName(m, "PayPal").warnings.some((w) => /not known/.test(w)));
  assert.ok(byName(m, "Payoneer").warnings.some((w) => /no FIRC/.test(w)));
  assert.equal(M.emptyState().channels.length, 0);
  assert.equal(M.blankChannel("x").firc, "unknown");
  const ph = M.model(example((s) => { s.market = "PH"; s.channels.forEach((c) => { c.domLeg = "no"; }); }), TODAY);
  assert.equal(ph.channels.some((c) => c.warnings.some((w) => /FIRC/.test(w))), false);
});

/* Misleading way 6: instructions that send the client's money to the wrong place, or for the wrong amount. */
test("payment instructions: BIC pattern and country checked, amount and reference from the comparison", () => {
  const st = example((s) => {
    s.ins = { client: "Acme LLC", invoice: "INV-07", purpose: "Software development, November 2026", purposeCode: "p0802", channel: s.channels[0].id };
    Object.assign(s.channels[0].pay, { bene: "A Rao", acct: "001234567890", bank: "Some Bank", bankAddr: "Mumbai", bic: "abcd in bb 123", charges: "OUR" });
  });
  const ok = M.instructions(st, TODAY);
  assert.deepEqual(ok.errors, []);
  assert.match(ok.text, /Amount: USD 2,000\.00/);
  assert.match(ok.text, /SWIFT\/BIC: ABCDINBB123/);
  assert.match(ok.text, /so that USD 2,000\.00 reaches us in full/);
  assert.match(ok.text, /quote “INV-07”/);
  assert.match(ok.text, /RBI purpose code P0802/);
  st.channels[0].pay.bic = "ABCDUS33";
  assert.ok(M.instructions(st, TODAY).errors.some((e) => /country US, not India/.test(e)));
  st.channels[0].pay.bic = "ABCDIN1";
  assert.ok(M.instructions(st, TODAY).errors.some((e) => /not 8 or 11/.test(e)));
  st.channels[0].pay.bic = "ABCDINBB"; st.channels[0].pay.charges = "";
  assert.ok(M.instructions(st, TODAY).errors.some((e) => /OUR, SHA or BEN/.test(e)));
  st.channels[0].pay.charges = "SHA"; st.ins.invoice = " ";
  assert.ok(M.instructions(st, TODAY).errors.some((e) => /Invoice number is blank/.test(e)));
  st.ins.invoice = "INV-07"; st.ins.channel = st.channels[1].id;
  assert.ok(M.instructions(st, TODAY).errors.some((e) => /Paste the receiving details for Wise/.test(e)));
  st.channels[1].pay.details = "Account holder: A Rao\nAccount number: 123\nACH routing: 026073150";
  const w = M.instructions(st, TODAY);
  assert.match(w.text, /Pay by: Wise\n\nAccount holder: A Rao/);
  st.ins.purposeCode = "S0802";
  assert.ok(M.instructions(st, TODAY).warnings.some((x) => /P and four digits/.test(x)));
  st.ins.channel = "gone";
  assert.ok(M.instructions(st, TODAY).errors.some((e) => /Choose the channel/.test(e)));
});

test("typed numbers: comma only as a thousands separator (trap 25), and the currency's own decimals", () => {
  assert.equal(M.fix(M.parse("1,00,000", 2).v, 2), "100000.00");
  assert.equal(M.fix(M.parse("100,000.50", 2).v, 2), "100000.50");
  for (const bad of ["1,5", "1,00,00", "80,50", "0,750", "1.000,50", "2 000", "-5", "1e3"]) assert.ok(M.parse(bad, 2).err, bad);
  assert.match(M.parse("-5", 2).err, /negative/);
  assert.match(M.parse("2.123", 2).err, /at most 2 decimal places/);
  const jpy = M.model(example((s) => { s.cur = "JPY"; s.amount = "250000.5"; }), TODAY);
  assert.ok(jpy.global.errors.some((e) => /whole number/.test(e)));
  const j = M.model(example((s) => { s.cur = "JPY"; s.amount = "250,000"; s.mid = "0.55"; s.channels = [ch("platform", "W", { inter: "0", feePct: "1", feeFixed: "100", markup: "0", localFee: "0", gstConv: "none", gstFees: "no" })]; }), TODAY);
  assert.equal(loc(j.channels[0].landed), "136070.00"); // (250,000 - 2,500 - 100) x 0.55
});

test("ties share a rank; look-alike channel names are reported; fees that eat the amount are an error", () => {
  const t = M.model(example((s) => { s.channels.push(Object.assign({}, s.channels[1], { id: "dup", name: "W.I.S.E" })); }), TODAY);
  const wises = t.ranked.filter((r) => r.rank === 1);
  assert.equal(wises.length, 2);
  assert.ok(wises.every((r) => r.tied));
  assert.equal(t.ranked[2].rank, 3);
  assert.deepEqual(t.lookalikes, [["Wise", "W.I.S.E"]]);
  const eat = M.model(example((s) => { s.channels[0].inter = "2000"; s.channels[1].feePct = "100"; }), TODAY);
  assert.ok(byName(eat, "SWIFT bank wire").errors.some((e) => /take the whole amount/.test(e)));
  assert.ok(byName(eat, "Wise").errors.some((e) => /fee takes the whole amount/.test(e)));
  const tiny = M.model(example((s) => { s.amount = "1"; s.channels[1].feePct = "0.4"; s.channels[1].feeFixed = "0"; }), TODAY);
  assert.ok(byName(tiny, "Wise").warnings.some((w) => /rounds to 0/.test(w)));
});

test("Philippines: a fee on the InstaPay/PESONet leg is flagged for a small merchant after 4 July 2026 (BSP Circular 1238)", () => {
  const ph = (small, asOf, fee) => M.model(example((s) => {
    s.market = "PH"; s.smallMerchant = small; s.midAsOf = asOf;
    s.channels.forEach((c) => { c.domLeg = "no"; });
    Object.assign(s.channels[1], { domLeg: "yes", domFee: fee });
  }), asOf);
  const w = (m) => byName(m, "Wise").warnings.join(" ");
  assert.match(w(ph("yes", TODAY, "15")), /you said your monthly gross receipts are up to PHP 250,000/);
  assert.match(w(ph("", TODAY, "15")), /Answer the merchant-size question/);
  assert.doesNotMatch(w(ph("no", TODAY, "15")), /1238/);
  assert.doesNotMatch(w(ph("yes", "2026-07-03", "15")), /1238/);
  assert.doesNotMatch(w(ph("yes", TODAY, "0")), /1238/);
  assert.equal(loc(byName(ph("yes", TODAY, "15"), "Wise").landed), "168795.00"); // 168,810 - 15
  const miss = M.model(example((s) => { s.market = "PH"; }), TODAY);
  assert.ok(miss.channels[0].errors.some((e) => /InstaPay or PESONet/.test(e)));
});

test("stored data: wrong shape refused, unknown values cleaned", () => {
  assert.throws(() => M.cleanState({ v: 2 }), /not data saved by this tool/);
  assert.throws(() => M.cleanState(null));
  const st = example();
  const back = M.cleanState(JSON.parse(JSON.stringify(st)));
  assert.equal(loc(M.model(back, TODAY).ranked[0].landed), "168810.00");
  const odd = M.cleanState({ v: 1, market: "XX", cur: "BTC", channels: [{ id: "a", firc: "maybe", fxMode: "x", pay: 3 }, { nope: 1 }], ins: {} });
  assert.equal(odd.market, ""); assert.equal(odd.cur, "");
  assert.equal(odd.channels.length, 1); assert.equal(odd.channels[0].firc, "unknown"); assert.equal(odd.channels[0].fxMode, "markup");
});

test("instructions warn when OUR/SHA disagrees with the intermediary deduction used in the ranking", () => {
  const st = example((s) => {
    s.ins = { client: "", invoice: "INV-1", purpose: "Services", purposeCode: "", channel: s.channels[0].id };
    Object.assign(s.channels[0].pay, { bene: "A", acct: "1", bank: "B", bankAddr: "C", bic: "ABCDINBB", charges: "OUR" });
  });
  assert.ok(M.instructions(st, TODAY).warnings.some((w) => /counts USD 25 taken by intermediary banks/.test(w)));
  st.channels[0].pay.charges = "SHA"; st.channels[0].inter = "0";
  assert.ok(M.instructions(st, TODAY).warnings.some((w) => /counts nothing taken by intermediary banks/.test(w)));
  st.channels[0].inter = "20";
  assert.deepEqual(M.instructions(st, TODAY).warnings, []);
});

test("review: the rate shown is the rate used, so the converted line multiplies out by hand", () => {
  // USD 10,000 at mid 85.50, 0.75% markup: rate 84.85875; 9,980 x 84.85875 = 846,890.325 -> 846,890.33 (a half-paisa tie).
  const m = M.model(example((s) => { s.amount = "10,000"; s.mid = "85.50"; Object.assign(s.channels[0], { inter: "20", markup: "0.75", localFee: "0", gstFees: "no" }); }), TODAY);
  const w = byName(m, "SWIFT bank wire");
  assert.equal(M.rateText(w.rate), "84.85875");                // was shown as 84.8588, which gives 846,890.82
  assert.equal(loc(w.lines.converted), "846890.33");
  assert.equal(loc(w.lines.gstConv), "852.20");                // 18% of 1,000 + 0.5% x 7,46,890.33
  assert.equal(loc(w.landed), "846038.13");
  assert.equal(M.rateText(M.q(855, 10)), "85.50");
  assert.equal(M.rateText(M.q(1, 3)), "≈0.33333333");          // more than 8 decimals is marked, never shown as exact
});

test("review: GST typed from a bank advice loses its checked mark when the payment amount changes", () => {
  const st = example((s) => { Object.assign(s.channels[0], { gstConv: "typed", gstConvAmt: "239.58" }); s.channels[0].checkSig = M.sig(s, s.channels[0]); });
  assert.equal(M.isChecked(st, st.channels[0]), true);
  st.amount = "12,000";
  assert.equal(M.isChecked(st, st.channels[0]), false);
  assert.ok(M.model(st, TODAY).draft.some((d) => /SWIFT bank wire are not marked as checked/.test(d)));
  assert.equal(M.isChecked(st, st.channels[1]), true);         // a channel without typed GST keeps its mark
});
