/* Landed-amount model for one inward payment over several channels. Pure functions, no DOM.
   Exact fractions (BigInt) throughout. Money is held in minor units: cents of the invoice currency, and paise
   or centavos of the money that lands. Each deduction is rounded to its minor unit, half away from zero,
   the way a statement shows it; the landed amount is the exact sum of those rounded lines. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./rules.js"));
  else root.Remit = factory(root.RemitRules);
})(this, function (R) {
  "use strict";

  /* ---- exact fractions ---- */
  function gcd(a, b) { if (a < 0n) a = -a; while (b) { var t = a % b; a = b; b = t; } return a; }
  function q(n, d) {
    n = BigInt(n); d = d === undefined ? 1n : BigInt(d);
    if (d < 0n) { n = -n; d = -d; }
    var g = gcd(n, d) || 1n;
    return { n: n / g, d: d / g };
  }
  var ZERO = q(0), ONE = q(1), HUNDRED = q(100);
  function add(a, b) { return q(a.n * b.d + b.n * a.d, a.d * b.d); }
  function sub(a, b) { return q(a.n * b.d - b.n * a.d, a.d * b.d); }
  function mul(a, b) { return q(a.n * b.n, a.d * b.d); }
  function div(a, b) { return q(a.n * b.d, a.d * b.n); }
  function cmp(a, b) { var x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; }
  function min(a, b) { return cmp(a, b) <= 0 ? a : b; }
  function max(a, b) { return cmp(a, b) >= 0 ? a : b; }
  function isZero(a) { return a.n === 0n; }
  /* Half away from zero, to a whole number: 0.5 -> 1, -0.5 -> -1. */
  function round(a) { var m = a.n < 0n ? -a.n : a.n, r = (2n * m + a.d) / (2n * a.d); return q(a.n < 0n ? -r : r); }
  function fix(a, places) {
    var s = round(mul(a, q(10n ** BigInt(places)))).n, neg = s < 0n, t = (neg ? -s : s).toString().padStart(places + 1, "0");
    return (neg ? "-" : "") + (places ? t.slice(0, -places) + "." + t.slice(-places) : t);
  }
  /* A rate as it was used: exact up to 8 decimals (at least 2), marked ≈ only if it has more. */
  function rateText(a) {
    var s = fix(a, 8);
    return (cmp(dec(s), a) === 0 ? "" : "≈") + s.replace(/(\.\d\d\d*?)0+$/, "$1");
  }
  function dec(s) { var p = String(s).split("."), f = p[1] || ""; return q(BigInt(p[0] + f), 10n ** BigInt(f.length)); }

  /* ---- reading what was typed ----
     A comma is accepted only as a well-formed thousands separator: Indian (1,00,000) or international (100,000).
     Anything else ("1,5", "1,00,00", "80,50") is refused with the text that was typed, never guessed at. */
  var INDIAN = /^[1-9]\d?(,\d\d)*,\d{3}$/, INTL = /^[1-9]\d{0,2}(,\d{3})+$/;
  function blank(s) { return String(s === undefined || s === null ? "" : s).trim() === ""; }
  function parse(s, places) {
    s = String(s === undefined || s === null ? "" : s).trim();
    var m = /^([\d,]*)(?:\.(\d*))?$/.exec(s);
    if (!m || (m[1] === "" && !m[2])) return { err: s[0] === "-" ? "cannot be negative" : "not a number" };
    var whole = m[1], frac = m[2] || "";
    if (whole.indexOf(",") >= 0) {
      if (!INDIAN.test(whole) && !INTL.test(whole)) return { err: "a comma may only separate thousands, as in 1,000 or 1,00,000; use a dot for decimals" };
      whole = whole.replace(/,/g, "");
    }
    if (whole.length > 13) return { err: "too large" };
    if (frac.length > places) return { err: places ? "at most " + places + " decimal places" : "a whole number is needed" };
    return { v: q(BigInt((whole || "0") + frac), 10n ** BigInt(frac.length)) };
  }
  /* Read one field into errs. o.places: decimals allowed; o.scale: multiply by 10^scale (to minor units).
     A blank is an error, never 0. */
  function read(s, label, o, errs) {
    if (blank(s)) { errs.push(label + " is blank." + (o.positive ? "" : " Type 0 if there is none.")); return null; }
    var r = parse(s, o.places);
    if (r.err) { errs.push(label + ": “" + String(s).trim() + "”: " + r.err + "."); return null; }
    var v = o.scale ? mul(r.v, q(10n ** BigInt(o.scale))) : r.v;
    if (o.positive && isZero(v)) { errs.push(label + " must be more than 0."); return null; }
    if (o.max !== undefined && cmp(r.v, q(o.max)) > 0) { errs.push(label + " cannot be more than " + o.max + "."); return null; }
    return v;
  }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function isDate(s) { return /^\d{4}-\d\d-\d\d$/.test(s || "") && !isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s; }

  /* ---- state ---- */
  var KINDS = {
    wire: "SWIFT bank wire to your bank account",
    platform: "Payment platform (Wise, PayPal, Payoneer or similar)"
  };
  var FIRC = {
    unknown: "Not known: ask the provider",
    each: "Issued for each payment",
    request: "Issued on request",
    none: "Not issued"
  };
  function emptyState() {
    return {
      v: 1, market: "", cur: "", amount: "", mid: "", midAsOf: "", gstRate: R.gstRate.value, gstChecked: "", smallMerchant: "",
      channels: [],
      ins: { client: "", invoice: "", purpose: "", purposeCode: "", channel: "" }
    };
  }
  function blankChannel(id, kind, name) {
    return {
      id: id, kind: kind === "wire" ? "wire" : "platform", name: name || "",
      inter: "", feePct: "", feeFixed: "", fxMode: "markup", markup: "", rate: "", localFee: "",
      gstConv: "", gstConvAmt: "", gstFees: "", domLeg: "", domFee: "", firc: "unknown",
      source: "", checkedOn: "", checkSig: "",
      pay: { bene: "", acct: "", bank: "", bankAddr: "", bic: "", charges: "", details: "", note: "" }
    };
  }
  /* The four channels the catalog names, with their structure and no figures: every number is the user's. */
  function starterChannels(newId) {
    return [blankChannel(newId(), "wire", "SWIFT bank wire"), blankChannel(newId(), "platform", "Wise"),
      blankChannel(newId(), "platform", "PayPal"), blankChannel(newId(), "platform", "Payoneer")];
  }
  /* Accept a stored or restored object only if it has the shape this version writes. */
  function cleanState(o) {
    if (!o || typeof o !== "object" || o.v !== 1 || !Array.isArray(o.channels) || !o.ins || typeof o.ins !== "object")
      throw new Error("This is not data saved by this tool.");
    var e = emptyState(), str = function (x) { return typeof x === "string" ? x : ""; };
    Object.keys(e).forEach(function (k) { if (typeof e[k] === "string") e[k] = str(o[k]); });
    if (["", "IN", "PH"].indexOf(e.market) < 0) e.market = "";
    if (e.cur && !R.currencies[e.cur]) e.cur = "";
    Object.keys(e.ins).forEach(function (k) { e.ins[k] = str(o.ins[k]); });
    e.channels = o.channels.filter(function (c) { return c && typeof c === "object" && typeof c.id === "string" && c.id; }).map(function (c) {
      var b = blankChannel(c.id, c.kind);
      Object.keys(b).forEach(function (k) { if (typeof b[k] === "string" && k !== "kind") b[k] = str(c[k]); });
      if (!b.fxMode || ["markup", "rate"].indexOf(b.fxMode) < 0) b.fxMode = "markup";
      if (!FIRC[b.firc]) b.firc = "unknown";
      var p = c.pay && typeof c.pay === "object" ? c.pay : {};
      Object.keys(b.pay).forEach(function (k) { b.pay[k] = str(p[k]); });
      return b;
    });
    return e;
  }

  /* The figures a "checked" mark vouches for. Change any of them and the mark no longer counts. */
  function sig(st, c) {
    // GST typed from a bank's advice belongs to that payment's amount, so a new amount must be checked again.
    return JSON.stringify([st.market, st.cur, c.inter, c.feePct, c.feeFixed, c.fxMode, c.markup, c.rate, c.localFee,
      c.gstConv, c.gstConvAmt, c.gstFees, c.domLeg, c.domFee, c.firc].concat(c.gstConv === "typed" ? [st.amount] : [])
      .map(function (x) { return String(x).trim(); }));
  }
  function isChecked(st, c) { return !!c.checkedOn && c.checkSig === sig(st, c); }

  /* ---- India: GST on currency conversion, rule 32(2)(b) ---- */
  /* grossMinor: rupee amount exchanged, in paise (a fraction). Returns the taxable value in paise. */
  function slabValue(grossMinor) {
    var g = div(grossMinor, HUNDRED), tiers = R.gstConversionSlabs.tiers, t;
    for (var i = 0; i < tiers.length; i++) { t = tiers[i]; if (t.upTo === null || cmp(g, q(t.upTo)) <= 0) break; }
    var v = add(q(t.base), mul(sub(g, q(t.over)), div(dec(t.pct), HUNDRED)));
    if (t.min !== undefined) v = max(v, q(t.min));
    if (t.max !== undefined) v = min(v, q(t.max));
    return mul(v, HUNDRED);
  }

  /* ---- the model ---- */
  function globals(st, today) {
    var errs = [], warn = [], g = { errors: errs, warnings: warn };
    if (!st.market) errs.push("Choose where the money lands: India (INR) or the Philippines (PHP).");
    var digits = R.currencies[st.cur];
    if (digits === undefined) errs.push("Choose the currency the client pays in.");
    g.local = R.local[st.market] || null; g.digits = digits;
    if (digits !== undefined) g.amount = read(st.amount, "Amount the client sends", { places: digits, scale: digits, positive: true }, errs);
    g.mid = read(st.mid, "Mid-market rate", { places: 6, positive: true }, errs);
    if (!isDate(st.midAsOf)) errs.push("Date of the mid-market rate is blank or not a date.");
    else if (st.midAsOf > today) errs.push("The mid-market rate is dated " + st.midAsOf + ", after today (" + today + ").");
    else if (st.midAsOf !== today) warn.push("The mid-market rate is from " + st.midAsOf + ", not today (" + today + "). Rates move every minute: a comparison against an old rate can rank channels on yesterday's numbers.");
    if (st.market === "IN") g.gstRate = read(st.gstRate, "GST rate", { places: 2, max: 100 }, errs);
    if (!errs.length) g.midValue = round(mul(div(g.amount, q(10n ** BigInt(digits))), mul(g.mid, HUNDRED))); // local minor units
    return g;
  }

  function channel(st, g, c) {
    var errs = [], warn = [], r = { id: c.id, name: String(c.name || "").trim(), kind: c.kind, errors: errs, warnings: warn, checked: isChecked(st, c), firc: c.firc };
    if (!r.name) errs.push("The channel has no name.");
    var d = g.digits, IN = st.market === "IN", PH = st.market === "PH";
    var fcy = { places: d, scale: d }, loc = { places: 2, scale: 2 };
    var inter = d === undefined ? null : read(c.inter, "Taken off by intermediary banks", fcy, errs);
    var pct = read(c.feePct, "Percentage fee", { places: 3, max: 100 }, errs);
    var fixed = d === undefined ? null : read(c.feeFixed, "Fixed fee", fcy, errs);
    var markup = null, prate = null;
    if (c.fxMode === "rate") prate = read(c.rate, "The provider's rate", { places: 6, positive: true }, errs);
    else markup = read(c.markup, "FX markup", { places: 3, max: 100 }, errs);
    var localFee = read(c.localFee, "Fee in " + (g.local ? g.local.code : "local currency"), loc, errs);
    var gstConvAmt = null, domFee = null;
    if (IN) {
      if (["none", "slab", "typed"].indexOf(c.gstConv) < 0) errs.push("Choose how GST on currency conversion is charged on this channel.");
      if (c.gstConv === "typed") gstConvAmt = read(c.gstConvAmt, "GST on conversion from the advice", loc, errs);
      if (["no", "yes"].indexOf(c.gstFees) < 0) errs.push("Choose whether GST is charged on this channel's fees.");
    }
    if (PH) {
      if (["no", "yes"].indexOf(c.domLeg) < 0) errs.push("Choose whether the money reaches your account through an InstaPay or PESONet transfer.");
      if (c.domLeg === "yes") domFee = read(c.domFee, "Fee on the InstaPay or PESONet transfer", loc, errs);
    }
    if (errs.length || g.errors.length) return r;

    var unit = q(10n ** BigInt(d)), L = r.lines = {};
    L.sent = g.amount;
    L.inter = inter;
    L.reach = sub(g.amount, inter);
    if (cmp(L.reach, ZERO) <= 0) { errs.push("The intermediary deductions take the whole amount."); return r; }
    var feeExact = add(mul(L.reach, div(pct, HUNDRED)), fixed);
    L.fee = round(feeExact);
    if (isZero(L.fee) && !isZero(feeExact)) warn.push("The provider's fee is under half a minor unit of " + st.cur + " and rounds to 0 here; it may be charged differently.");
    L.net = sub(L.reach, L.fee);
    if (cmp(L.net, ZERO) <= 0) { errs.push("The provider's fee takes the whole amount."); return r; }
    r.rate = prate !== null ? prate : mul(g.mid, sub(ONE, div(markup, HUNDRED)));
    r.markup = div(mul(sub(g.mid, r.rate), HUNDRED), g.mid); // % below mid-market
    if (cmp(r.rate, g.mid) > 0) warn.push("The rate used is better than your mid-market rate. Check that it is the provider's buying rate, taken at the same time as the mid rate.");
    if (prate === null && isZero(markup)) warn.push("No FX markup: the channel converts at your mid-market rate. Check that its fee shows what it really earns.");
    var toLocal = function (fcyMinor) { return mul(div(fcyMinor, unit), mul(r.rate, HUNDRED)); };
    L.converted = round(toLocal(L.net));
    L.localFee = localFee;
    L.gstConv = ZERO; L.gstFees = ZERO; L.domFee = ZERO;
    if (IN) {
      if (c.gstConv === "slab") { L.gstConvValue = slabValue(L.converted); L.gstConv = round(mul(L.gstConvValue, div(g.gstRate, HUNDRED))); }
      else if (c.gstConv === "typed") L.gstConv = gstConvAmt;
      if (c.gstFees === "yes") { L.feeBase = add(toLocal(L.fee), localFee); L.gstFees = round(mul(L.feeBase, div(g.gstRate, HUNDRED))); }
    }
    if (PH && c.domLeg === "yes") {
      L.domFee = domFee;
      var small = st.smallMerchant, after = st.midAsOf >= R.bsp1238.from;
      if (!isZero(domFee) && after && small === "yes")
        warn.push("You are charged " + fix(div(domFee, HUNDRED), 2) + " PHP on an InstaPay/PESONet payment you receive, but you said your monthly gross receipts are up to PHP " + R.bsp1238.smallMerchantLimitPHP.toLocaleString("en-US") + ". " + R.bsp1238.name + ": " + R.bsp1238.text + " Ask the bank or e-wallet why (" + R.bsp1238.status + ").");
      else if (!isZero(domFee) && after && small !== "no")
        warn.push("A fee is charged on the InstaPay/PESONet leg. If your monthly gross receipts are up to PHP " + R.bsp1238.smallMerchantLimitPHP.toLocaleString("en-US") + ", " + R.bsp1238.name + " says you should pay none since " + R.bsp1238.from + ". Answer the merchant-size question to check.");
    }
    L.landed = sub(sub(sub(sub(L.converted, L.gstConv), L.localFee), L.gstFees), L.domFee);
    if (cmp(L.landed, ZERO) <= 0) { errs.push("The fees and taxes take the whole amount: nothing lands."); return r; }
    r.landed = L.landed;
    r.cost = sub(g.midValue, L.landed);
    r.costPct = div(mul(r.cost, HUNDRED), g.midValue);
    r.effRate = div(div(L.landed, HUNDRED), div(g.amount, unit)); // local per one unit sent, all-in
    if (IN && c.firc !== "each") warn.push(c.firc === "none" ? "You recorded that this channel issues no FIRC/FIRA; your bank may still report an eBRC. Without proof of receipt a GST refund on exported services can be refused." : c.firc === "request" ? "FIRC/FIRA only on request: ask for it for every payment you will claim a GST refund on." : "FIRC/FIRA availability not known for this channel: ask the provider before you rely on it for a GST refund.");
    return r;
  }

  /* Rank the channels that could be worked out; say loudly which could not, and why. */
  function model(st, today) {
    var g = globals(st, today), out = { global: g, channels: [], ranked: [], unranked: [], draft: [], lookalikes: [] };
    var seen = {};
    st.channels.forEach(function (c) {
      var r = channel(st, g, c); out.channels.push(r);
      var k = norm(c.name); if (k) { (seen[k] = seen[k] || []).push(r.name); }
      (r.landed ? out.ranked : out.unranked).push(r);
    });
    Object.keys(seen).forEach(function (k) { if (seen[k].length > 1) out.lookalikes.push(seen[k]); });
    out.ranked.sort(function (a, b) { return cmp(b.landed, a.landed); });
    out.ranked.forEach(function (r, i) {
      var prev = out.ranked[i - 1];
      r.rank = prev && cmp(prev.landed, r.landed) === 0 ? prev.rank : i + 1;
      r.behind = sub(out.ranked[0].landed, r.landed);
    });
    out.ranked.forEach(function (r) { r.tied = out.ranked.some(function (o) { return o !== r && o.rank === r.rank; }); });
    out.ranked.forEach(function (r) { if (!r.checked) out.draft.push("The figures for " + r.name + " are not marked as checked against the provider's current fees."); });
    if (st.market === "IN" && !st.gstChecked) out.draft.push("The GST rate (" + String(st.gstRate).trim() + "%) is not marked as checked. It is " + R.gstRate.status);
    g.warnings.forEach(function (w) { if (/not today/.test(w)) out.draft.push(w); });
    return out;
  }

  /* ---- payment instructions for the client ---- */
  var BIC = /^[A-Z]{4}([A-Z]{2})[A-Z0-9]{2}([A-Z0-9]{3})?$/;
  function checkBic(s, market) {
    var b = String(s || "").toUpperCase().replace(/\s+/g, ""), m = BIC.exec(b);
    if (!b) return { err: "SWIFT/BIC is blank." };
    if (!m) return { err: "SWIFT/BIC “" + String(s).trim() + "” is not 8 or 11 letters and digits in the SWIFT pattern (4 bank letters, 2 country letters, 2 location characters, optional 3 branch characters)." };
    if (market && m[1] !== market) return { err: "SWIFT/BIC “" + b + "” is for country " + m[1] + ", not " + (market === "IN" ? "India (IN)" : "the Philippines (PH)") + ". Check it before a client sends money to it." };
    return { v: b };
  }
  function fmtFcy(minor, digits) { // "200000" cents -> "2,000.00"
    var s = fix(div(minor, q(10n ** BigInt(digits))), digits), p = s.split(".");
    return p[0].replace(/\B(?=(\d{3})+$)/g, ",") + (p[1] ? "." + p[1] : "");
  }
  function instructions(st, today) {
    var errs = [], warn = [], g = globals(st, today), i = st.ins;
    var c = st.channels.filter(function (x) { return x.id === i.channel; })[0];
    if (!c) errs.push("Choose the channel the client should use.");
    if (g.digits === undefined) errs.push("Choose the currency on The payment tab.");
    var amt = g.digits === undefined ? null : read(st.amount, "Amount the client sends (The payment tab)", { places: g.digits, scale: g.digits, positive: true }, errs);
    if (blank(i.invoice)) errs.push("Invoice number is blank: the client needs it as the payment reference.");
    if (blank(i.purpose)) errs.push("Purpose of payment is blank (for example, the service you invoiced).");
    if (st.market === "IN" && !blank(i.purposeCode) && !/^P\d{4}$/.test(i.purposeCode.trim().toUpperCase()))
      warn.push("Purpose code “" + i.purposeCode.trim() + "” does not look like an inward-remittance code (P and four digits). Check your bank's current list.");
    var lines = [];
    if (c) {
      var p = c.pay;
      if (c.kind === "wire") {
        ["bene:Name on the account", "acct:Account number", "bank:Bank name", "bankAddr:Bank address"].forEach(function (x) {
          var k = x.split(":"); if (blank(p[k[0]])) errs.push(k[1] + " is blank.");
        });
        var b = checkBic(p.bic, st.market); if (b.err) errs.push(b.err);
        if (["OUR", "SHA", "BEN"].indexOf(p.charges) < 0) errs.push("Choose who pays the bank charges (OUR, SHA or BEN).");
        var inter = blank(c.inter) || g.digits === undefined ? null : parse(c.inter, g.digits).v;
        if (inter && p.charges === "OUR" && !isZero(inter)) warn.push("The comparison counts " + st.cur + " " + c.inter.trim() + " taken by intermediary banks on this channel. With OUR the client should pay those, so it may land more than ranked: if so, set that deduction to 0 on Channels.");
        if (inter && (p.charges === "SHA" || p.charges === "BEN") && isZero(inter)) warn.push("The comparison counts nothing taken by intermediary banks on this channel, but with " + p.charges + " they usually deduct their charges from the amount on the way. Enter that deduction on Channels, or it is ranked too high.");
        if (!errs.length) {
          lines.push("Beneficiary name: " + p.bene.trim(), "Account number: " + p.acct.trim(), "Bank: " + p.bank.trim(), "Bank address: " + p.bankAddr.trim(), "SWIFT/BIC: " + b.v);
          lines.push("Bank charges: " + p.charges + ({
            OUR: " (please pay your bank's and any intermediary bank's charges on your side, so that " + st.cur + " " + fmtFcy(amt, g.digits) + " reaches us in full)",
            SHA: " (charges shared: your bank's charges on your side, ours on our side)",
            BEN: " (all charges deducted from the amount on its way to us)"
          })[p.charges]);
        }
      } else if (blank(p.details)) errs.push("Paste the receiving details for " + (c.name || "this channel") + " exactly as the provider shows them.");
      else lines.push(p.details.trim());
    }
    if (errs.length) return { errors: errs, warnings: warn };
    var subject = "Payment instructions for invoice " + i.invoice.trim();
    var text = [
      subject, "",
      (blank(i.client) ? "" : "To: " + i.client.trim() + "\n") + "Amount: " + st.cur + " " + fmtFcy(amt, g.digits),
      "Pay by: " + c.name.trim(), ""
    ].concat(lines, ["",
      "Reference: please quote “" + i.invoice.trim() + "” with the payment.",
      "Purpose of payment: " + i.purpose.trim() + (st.market === "IN" && !blank(i.purposeCode) ? " (RBI purpose code " + i.purposeCode.trim().toUpperCase() + ")" : "")
    ], blank(c.pay.note) ? [] : ["", c.pay.note.trim()]).join("\n");
    return { errors: [], warnings: warn, subject: subject, text: text };
  }

  return {
    q: q, add: add, sub: sub, mul: mul, div: div, cmp: cmp, round: round, fix: fix, rateText: rateText, parse: parse, read: read, norm: norm,
    KINDS: KINDS, FIRC: FIRC, emptyState: emptyState, blankChannel: blankChannel, starterChannels: starterChannels, cleanState: cleanState,
    sig: sig, isChecked: isChecked, slabValue: slabValue, model: model, instructions: instructions, checkBic: checkBic, fmtFcy: fmtFcy, rules: R
  };
});
