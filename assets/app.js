/* Screens. All arithmetic is in remit.js; everything typed is put on the page as text, never as HTML. */
(function () {
  "use strict";
  var KEY = "omsme-inward-remittance", M = window.Remit, R = M.rules, panel = document.getElementById("panel"), msg = document.getElementById("store-msg");
  var st, tab = "pay", blocked = false;

  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function newId() { return (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).replace(/[^a-z0-9]/g, ""); }
  function fresh() { var s = M.emptyState(); s.channels = M.starterChannels(newId); return s; }

  /* ---- storage: one comparison, in this browser ---- */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { say("This browser does not allow saving. Nothing you enter will be kept."); }
    st = fresh(); blocked = false;
    if (raw === null) return;
    try { st = M.cleanState(JSON.parse(raw)); }
    catch (e) {
      blocked = true; // keep the unreadable data; do not save over it
      st = fresh();
      say("The data saved in this browser could not be read, so nothing is being saved now. Press “Start again” under How it works to replace it.");
    }
  }
  function say(t) { msg.textContent = t; }
  function save() {
    if (blocked) return false;
    try { localStorage.setItem(KEY, JSON.stringify(st)); if (/^Not saved/.test(msg.textContent)) say(""); return true; }
    catch (e) { say("Not saved: the browser refused to store your figures."); return false; }
  }
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY && e.key !== null) return;
    load(); say("Your figures were changed in another window of this browser, so this screen was reloaded."); render();
  });

  /* ---- small DOM helpers ---- */
  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k in el && k !== "list") el[k] = v;
      else if (v !== null && v !== false && v !== undefined) el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) put(el, arguments[i]);
    return el;
  }
  function put(el, kid) {
    if (Array.isArray(kid)) kid.forEach(function (k) { put(el, k); });
    else if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  }
  function btn(text, cls, fn, o) { return h("button", Object.assign({ type: "button", className: "btn " + cls, onclick: fn }, o), text); }
  var uid = 0;
  /* A text box bound to obj[key]: every keystroke is saved and the live figures redrawn, the box itself is kept. */
  function text(obj, key, o) {
    o = o || {};
    return h(o.area ? "textarea" : "input", Object.assign({ autocomplete: "off", maxLength: o.max || 40, value: obj[key] || "",
      oninput: function (e) { obj[key] = e.target.value; if (o.after) o.after(); save(); live(); } }, o.area ? { rows: o.rows || 3 } : { type: "text", inputMode: o.mode || "decimal" },
      o.placeholder ? { placeholder: o.placeholder } : {}, o.id ? { id: o.id } : {}));
  }
  /* A select bound to obj[key]. Every option carries an explicit value; "" is "not chosen yet". */
  function choose(obj, key, opts, o) {
    o = o || {};
    return h("select", { onchange: function (e) { obj[key] = e.target.value; if (o.after) o.after(); save(); if (o.rerender) render(); else live(); } },
      opts.map(function (x) { return h("option", { value: x[0], selected: obj[key] === x[0] }, x[1]); }));
  }
  function field(label, hint, input) {
    input.id = input.id || "f" + (++uid);
    return h("div", { className: "field" }, h("label", { htmlFor: input.id }, label, hint ? h("span", { className: "hint" }, " " + hint) : null), input);
  }
  function card() { var s = h("section", { className: "card" }); put(s, [].slice.call(arguments)); return s; }
  function errorList(title, errs) { return h("div", { className: "errors", role: "alert" }, h("strong", {}, title), h("ul", {}, errs.map(function (e) { return h("li", {}, e); }))); }
  function verdict(cls, head, lines) { return h("div", { className: "verdict " + cls }, h("strong", {}, head), (lines || []).map(function (l) { return h("p", {}, l); })); }
  function warnList(ws) { return ws.length ? h("ul", { className: "warns" }, ws.map(function (w) { return h("li", {}, w); })) : null; }
  function src(urls) { return h("span", {}, urls.map(function (u, i) { return [i ? ", " : "", h("a", { href: u, rel: "noopener noreferrer" }, new URL(u).hostname.replace(/^www\./, ""))]; })); }

  /* ---- words and numbers ---- */
  function L() { return R.local[st.market] || { code: "local", sym: "", unit: "minor unit" }; }
  function group(s, indian) { // "1234567.50" -> 12,34,567.50 (India) or 1,234,567.50
    var neg = s[0] === "-"; if (neg) s = s.slice(1);
    var p = s.split("."), i = p[0];
    i = indian && i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ",") + "," + i.slice(-3) : i.replace(/\B(?=(\d{3})+$)/g, ",");
    return (neg ? "−" : "") + i + (p[1] ? "." + p[1] : "");
  }
  function money(x) { // local minor units (fraction)
    var s = group(M.fix(M.div(x, M.q(100)), 2), st.market === "IN");
    return s[0] === "−" ? "−" + L().sym + s.slice(1) : L().sym + s;
  }
  function fcy(x) { var d = R.currencies[st.cur]; return st.cur + " " + M.fmtFcy(x, d); }
  function rate(x) { return M.fix(x, 4); }

  /* ---- 1 the payment ---- */
  function payment() {
    var curOpts = [["", "— choose —"]].concat(Object.keys(R.currencies).map(function (c) { return [c, c]; }));
    var market = h("div", { className: "field" }, h("span", { className: "fine", id: "mk-l" }, "Where the money lands"),
      h("div", { className: "seg", role: "group", "aria-labelledby": "mk-l" }, [["IN", "India · ₹ INR"], ["PH", "Philippines · ₱ PHP"]].map(function (x) {
        return h("button", { type: "button", "aria-pressed": String(st.market === x[0]), onclick: function () { setMarket(x[0]); } }, x[1]);
      })));
    // not choose(): the old currency must still be in st.cur when setCur clears what was typed in it
    var curSel = h("select", { onchange: function (e) { setCur(e.target.value); } }, curOpts.map(function (x) { return h("option", { value: x[0], selected: st.cur === x[0] }, x[1]); }));
    var midLabel = "Mid-market rate: 1 " + (st.cur || "unit") + " = ? " + L().code;
    var kids = [market,
      h("div", { className: "row2" },
        field("Currency the client pays in", "", curSel),
        field("Amount the client sends" + (st.cur ? ", " + st.cur : ""), "the invoice amount", text(st, "amount", { placeholder: "e.g. 1,500.00" }))),
      h("div", { className: "row2" },
        field(midLabel, "from a rate source you trust, right now", text(st, "mid", { placeholder: "up to 6 decimals", after: function () { if (!st.midAsOf) { st.midAsOf = today(); var d = document.getElementById("midAsOf"); if (d) d.value = st.midAsOf; } } })),
        field("Date of that rate", "", h("input", { type: "date", id: "midAsOf", value: st.midAsOf, max: today(), oninput: function (e) { st.midAsOf = e.target.value; save(); live(); } }))),
      h("p", { className: "fine", id: "mid-line", "aria-live": "polite" }),
      h("p", { className: "fine" }, "The tool fetches nothing: it cannot see today's rate. The mid-market rate is the midpoint between buying and selling on the wholesale market, the yardstick each channel's rate is measured against.")];
    if (st.market === "IN") {
      var gr = text(st, "gstRate", { placeholder: "%", after: function () { st.gstChecked = ""; var b = document.getElementById("gst-ok"); if (b) b.checked = false; } });
      kids.push(h("h3", {}, "GST (India)"),
        field("GST rate on bank fees and currency conversion, %", "", gr),
        h("p", { className: "fine" }, "Pre-filled " + R.gstRate.value + "% from " + R.gstRate.read + " sources: ", src(R.gstRate.sources), ". " + R.gstRate.status),
        h("label", { className: "check" }, h("input", { type: "checkbox", id: "gst-ok", checked: !!st.gstChecked, onchange: function (e) { st.gstChecked = e.target.checked ? today() : ""; save(); live(); } }),
          h("span", {}, "I have checked this GST rate against the current rules. Until then the comparison is marked DRAFT.")));
    }
    if (st.market === "PH") {
      kids.push(h("h3", {}, "Your business size (Philippines)"),
        field("Are your monthly gross receipts up to PHP " + R.bsp1238.smallMerchantLimitPHP.toLocaleString("en-US") + "?", "used only to check InstaPay/PESONet receiving fees",
          choose(st, "smallMerchant", [["", "— choose —"], ["yes", "Yes, up to that"], ["no", "No, more than that"], ["unsure", "Not sure"]])),
        h("p", { className: "fine" }, R.bsp1238.name + ". " + R.bsp1238.text + " Status: " + R.bsp1238.status + ". Sources: ", src(R.bsp1238.sources), "."));
    }
    return [card.apply(null, [h("h2", {}, "The payment")].concat(kids))];
  }
  /* A figure typed in one currency means nothing in another: clear it, and say what was cleared. */
  function clearFigures(keys) {
    var n = 0;
    st.channels.forEach(function (c) { keys.forEach(function (k) { if (String(c[k]).trim()) { c[k] = ""; n++; } }); });
    return n;
  }
  function setMarket(m) {
    if (st.market === m) return;
    var had = st.market, n = 0;
    st.market = m;
    if (had) {
      n = clearFigures(["localFee", "gstConvAmt", "domFee", "rate"]) + (String(st.mid).trim() ? 1 : 0);
      st.mid = ""; st.midAsOf = "";
      say(n ? "Changed to " + L().code + ": " + n + " figures typed in the old currency (mid rate, local fees, provider rates) were cleared. Type them again." : "");
    }
    save(); render();
  }
  function setCur(c) {
    var had = st.cur, n = 0;
    st.cur = c;
    if (had && had !== c) {
      n = clearFigures(["inter", "feeFixed", "rate"]) + ["amount", "mid"].filter(function (k) { return String(st[k]).trim(); }).length;
      st.amount = ""; st.mid = ""; st.midAsOf = "";
      say(n ? "Changed from " + had + " to " + (c || "no currency") + ": " + n + " figures in " + had + " (amount, mid rate, fixed fees, deductions, provider rates) were cleared. Type them again." : "");
    }
    save(); render();
  }
  function midLine() {
    var el = document.getElementById("mid-line"); if (!el) return;
    var m = M.model({ market: st.market, cur: st.cur, amount: st.amount, mid: st.mid, midAsOf: st.midAsOf || today(), gstRate: "0", channels: [] }, today()).global;
    if (m.errors.length) { el.textContent = "The amount at mid-market appears here once currency, amount and rate are filled in."; return; }
    el.textContent = "At mid-market, " + fcy(m.amount) + " = " + money(m.midValue) + ". Read the other way: 1 " + L().code + " = " + M.fix(M.div(M.q(1), m.mid), 6) + " " + st.cur + ". If that looks upside down, the rate was typed the wrong way round.";
  }

  /* ---- 2 channels ---- */
  function channels() {
    var c0 = R.local[st.market] ? L().code : "local currency", f0 = st.cur || "invoice currency";
    var head = card(h("h2", {}, "Channels and their fees"),
      h("p", { className: "fine" }, "Type each channel's fees from its current fee page or, better, from a recent statement of a real payment. Nothing is pre-filled: published fees change, and a guessed figure would rank channels wrongly. A blank box stops that channel from being ranked; type 0 where a fee really is none."),
      !st.market || !st.cur ? verdict("warnv", "Choose the country and currency on The payment first", ["Fees are typed in " + f0 + " and " + c0 + "."]) : null);
    var list = st.channels.map(function (c, i) { return channelCard(c, i, c0, f0); });
    return [head].concat(list, [h("div", { className: "btnrow noprint" },
      btn("Add a bank wire", "primary", function () { st.channels.push(M.blankChannel(newId(), "wire")); save(); render(); }),
      btn("Add a platform", "ghost", function () { st.channels.push(M.blankChannel(newId(), "platform")); save(); render(); }))]);
  }
  function channelCard(c, i, c0, f0) {
    var IN = st.market === "IN", PH = st.market === "PH";
    var uncheck = function () { var b = document.getElementById("ok-" + c.id); if (b) b.checked = M.isChecked(st, c); };
    var t = function (key, o) { o = o || {}; o.after = uncheck; return text(c, key, o); };
    var kids = [
      h("div", { className: "asset-head" }, h("h2", {}, "Channel " + (i + 1)),
        btn("Remove", "ghost small danger noprint", function () {
          if (!window.confirm("Remove " + (c.name || "this channel") + " and its figures?")) return;
          st.channels.splice(i, 1); if (st.ins.channel === c.id) st.ins.channel = ""; save(); render();
        })),
      h("div", { className: "row2" },
        field("Name", "", text(c, "name", { mode: "text", placeholder: "e.g. my bank's wire", max: 60 })),
        field("Kind", "", choose(c, "kind", [["wire", M.KINDS.wire], ["platform", M.KINDS.platform]], { rerender: true }))),
      h("h3", {}, "Taken off in " + f0),
      h("div", { className: "row3" },
        field("By intermediary banks", "on the way, before it arrives", t("inter", { placeholder: f0 })),
        field("Percentage fee, %", "on what arrives", t("feePct", { placeholder: "%" })),
        field("Fixed fee", "per payment, " + f0, t("feeFixed", { placeholder: f0 }))),
      h("h3", {}, "Conversion to " + c0),
      h("div", { className: "row2" },
        field("How you know its rate", "", choose(c, "fxMode", [["markup", "Markup below mid-market, %"], ["rate", "The rate it gave, 1 " + f0 + " = ? " + c0]], { rerender: true, after: function () { c.markup = ""; c.rate = ""; } })),
        c.fxMode === "rate" ? field("Its rate", "1 " + f0 + " in " + c0, t("rate", { placeholder: "up to 6 decimals" })) : field("FX markup, %", "how far below mid-market it converts", t("markup", { placeholder: "%" }))),
      h("h3", {}, "Taken off in " + c0),
      h("div", { className: "row2" }, field("Fee in " + c0, "inward-remittance, credit or withdrawal fee", t("localFee", { placeholder: c0 })))
    ];
    if (IN) {
      kids.push(h("div", { className: "row2" },
        field("GST on currency conversion", "", choose(c, "gstConv", [["", "— choose —"], ["none", "None charged"], ["slab", "Rule 32(2)(b) slabs, worked out here"], ["typed", "The amount on my bank's advice"]], { rerender: true, after: uncheck })),
        c.gstConv === "typed" ? field("GST on conversion, " + c0, "as on the advice for this same amount", t("gstConvAmt", { placeholder: c0 })) :
          field("GST on this channel's fees", "", choose(c, "gstFees", [["", "— choose —"], ["no", "No"], ["yes", "Yes, at the GST rate"]], { after: uncheck }))));
      if (c.gstConv === "typed") kids.push(h("div", { className: "row2" }, field("GST on this channel's fees", "", choose(c, "gstFees", [["", "— choose —"], ["no", "No"], ["yes", "Yes, at the GST rate"]], { after: uncheck }))));
      kids.push(field("FIRC / FIRA for a GST export refund", "what this provider does, as far as you know", choose(c, "firc", Object.keys(M.FIRC).map(function (k) { return [k, M.FIRC[k]]; }), { after: uncheck })));
    }
    if (PH) {
      kids.push(h("div", { className: "row2" },
        field("Reaches your account through InstaPay or PESONet?", "e.g. a withdrawal from the platform", choose(c, "domLeg", [["", "— choose —"], ["no", "No"], ["yes", "Yes"]], { rerender: true, after: uncheck })),
        c.domLeg === "yes" ? field("Fee charged to you on that transfer, PHP", "", t("domFee", { placeholder: "PHP" })) : null));
    }
    var ok = h("input", { type: "checkbox", id: "ok-" + c.id, checked: M.isChecked(st, c), onchange: function (e) {
      if (e.target.checked) { c.checkedOn = today(); c.checkSig = M.sig(st, c); } else { c.checkedOn = ""; c.checkSig = ""; }
      save(); live();
    } });
    kids.push(h("h3", {}, "Where these figures come from"),
      field("Source", "fee page, statement or advice, and its date", text(c, "source", { mode: "text", max: 200, placeholder: "e.g. statement of 12 Dec for invoice 41" })),
      h("label", { className: "check" }, ok, h("span", {}, "I have checked every figure above against that source. Changing any figure later removes this mark.")),
      h("div", { className: "status", id: "cs-" + c.id, "aria-live": "polite" }));
    var s = card.apply(null, kids); s.classList.add("channel"); return s;
  }
  function channelStatus(m) {
    st.channels.forEach(function (c, i) {
      var el = document.getElementById("cs-" + c.id), r = m.channels[i]; if (!el) return;
      var stale = c.checkedOn && !M.isChecked(st, c) ? ["Figures changed since you marked them checked on " + c.checkedOn + ": check them again."] : [];
      if (m.global.errors.length) el.replaceChildren(verdict("warnv", "Waiting for The payment", ["Fill in the country, currency, amount and mid-market rate first."]));
      else if (r.errors.length) el.replaceChildren(errorList("Not ranked until these are fixed:", r.errors));
      else el.replaceChildren(verdict(r.checked ? "good" : "warnv", "Lands " + money(r.landed) + (r.checked ? "" : " (figures not marked checked)"), stale), warnList(r.warnings));
    });
  }

  /* ---- 3 compare ---- */
  function compare() {
    return [card(h("h2", {}, "What lands on each channel"), h("div", { id: "cmp" }),
      h("div", { className: "btnrow noprint" }, btn("Print / save as PDF", "ghost", function () { live(); window.print(); })))];
  }
  function compareLive(m) {
    var el = document.getElementById("cmp"); if (!el) return;
    var g = m.global, kids = [h("p", { className: "fine" }, "Worked out " + today() + (st.midAsOf ? " against a mid-market rate of " + String(st.mid).trim() + " dated " + st.midAsOf : "") + ".")];
    if (g.errors.length) { el.replaceChildren(errorList("Cannot compare yet. On The payment:", g.errors)); return; }
    kids.push(h("p", {}, "At mid-market, " + fcy(g.amount) + " is worth " + money(g.midValue) + ". Each channel below is ranked by what reaches your account after every deduction you entered."));
    if (m.draft.length) kids.push(h("div", { className: "draft" }, "DRAFT"), errorList("Not a checked comparison yet:", m.draft));
    m.lookalikes.forEach(function (names) { kids.push(verdict("warnv", "Look-alike channel names: " + names.join(" / "), ["These may be the same channel typed twice. Rename or remove one so the ranking does not count it twice."])); });
    if (!m.ranked.length) kids.push(verdict("bad", "No channel can be ranked", ["Every channel has a blank or wrong figure. See the list below and the Channels tab."]));
    m.ranked.forEach(function (r) { kids.push(resultCard(r, m)); });
    if (m.unranked.length) kids.push(errorList("Not ranked (" + m.unranked.length + "): figures missing or wrong", m.unranked.map(function (r) { return (r.name || "A channel with no name") + ": " + r.errors.join(" "); })));
    if (st.market === "IN") kids.push(h("p", { className: "fine" }, R.fircRule.name + ": " + R.fircRule.text + " The FIRC line on each channel is what you recorded, not something this tool knows. Sources: ", src(R.fircRule.sources), "."));
    el.replaceChildren.apply(el, kids);
  }
  function resultCard(r, m) {
    var x = r.lines, IN = st.market === "IN", PH = st.market === "PH", best = r.rank === 1;
    var rows = [["Client sends", fcy(x.sent)], ["Taken by intermediary banks", "− " + fcy(x.inter)], ["Arrives", fcy(x.reach)],
      ["Provider fee", "− " + fcy(x.fee)], ["Left to convert", fcy(x.net)], ["Rate used (1 " + st.cur + ")", M.rateText(r.rate) + " " + L().code + ", " + M.fix(r.markup, 3) + "% below mid"],
      ["Converted amount", money(x.converted)]];
    if (IN) rows.push([x.gstConvValue ? "GST on conversion (" + String(st.gstRate).trim() + "% of the rule 32(2)(b) value " + money(x.gstConvValue) + ")" : "GST on conversion", "− " + money(x.gstConv)]);
    rows.push(["Fee in " + L().code, "− " + money(x.localFee)]);
    if (IN) rows.push(["GST on fees", "− " + money(x.gstFees)]);
    if (PH) rows.push(["InstaPay/PESONet fee", "− " + money(x.domFee)]);
    rows.push(["Lands in your account", money(r.landed)]);
    rows[rows.length - 1].total = true;
    var table = h("table", { className: "breakdown lines" }, h("caption", { className: "vh" }, "How " + r.name + " gets from what is sent to what lands"),
      h("tbody", {}, rows.map(function (row) { return h("tr", { className: row.total ? "total" : "" }, h("th", { scope: "row" }, row[0]), h("td", { className: "num" }, row[1])); })));
    return h("section", { className: "result " + (best ? "best" : "") },
      h("div", { className: "result-head" }, h("span", { className: "rank" }, "#" + r.rank + (r.tied ? " (tie)" : "")), h("h3", {}, r.name),
        r.checked ? h("span", { className: "pill" }, "figures checked") : h("span", { className: "pill unchk" }, "figures not checked")),
      h("div", { className: "landed" }, money(r.landed)),
      h("p", { className: "fine" }, (best ? (r.tied ? "Lands the most, tied." : "Lands the most of the channels ranked.") : money(r.behind) + " less than the best. ") +
        " Costs " + money(r.cost) + " against mid-market (" + M.fix(r.costPct, 2) + "%). All-in rate 1 " + st.cur + " = " + rate(r.effRate) + " " + L().code + "." +
        (IN ? " FIRC/FIRA: " + M.FIRC[r.firc] + "." : "")),
      table, warnList(r.warnings));
  }

  /* ---- 4 payment instructions ---- */
  function instructionsTab() {
    var m = M.model(st, today()), i = st.ins;
    if (!i.channel && m.ranked.length) { i.channel = m.ranked[0].id; save(); }
    var opts = [["", "— choose —"]].concat(st.channels.map(function (c) { return [c.id, c.name || "(no name)"]; }));
    var c = st.channels.filter(function (x) { return x.id === i.channel; })[0];
    var kids = [h("h2", {}, "Payment instructions for your client"),
      h("p", { className: "fine" }, "The message is prepared here for you to send. This tool sends nothing and keeps no record of sending."),
      field("Channel the client should use", "", choose(i, "channel", opts, { rerender: true })),
      h("div", { id: "ins-best", "aria-live": "polite" }),
      h("div", { className: "row2" },
        field("Invoice number", "the payment reference", text(i, "invoice", { mode: "text", max: 40 })),
        field("Client name", "optional", text(i, "client", { mode: "text", max: 80 }))),
      field("Purpose of payment", "what you invoiced", text(i, "purpose", { mode: "text", max: 140, placeholder: "e.g. design services, November" }))];
    if (st.market === "IN") kids.push(field("RBI purpose code", "optional: from your bank's current list of inward codes", text(i, "purposeCode", { mode: "text", max: 8, placeholder: "P and four digits" })));
    if (c) {
      var p = c.pay;
      kids.push(h("h3", {}, "Your receiving details for " + (c.name || "this channel")));
      if (c.kind === "wire") {
        kids.push(h("div", { className: "row2" }, field("Name on the account", "", text(p, "bene", { mode: "text", max: 100 })), field("Account number", "", text(p, "acct", { mode: "text", max: 40 }))),
          h("div", { className: "row2" }, field("Bank name", "", text(p, "bank", { mode: "text", max: 100 })), field("SWIFT/BIC", "8 or 11 characters", text(p, "bic", { mode: "text", max: 20 }))),
          field("Bank address", "", text(p, "bankAddr", { mode: "text", max: 200 })),
          field("Who pays the bank charges", "", choose(p, "charges", [["", "— choose —"], ["OUR", "OUR: the client pays all charges"], ["SHA", "SHA: shared"], ["BEN", "BEN: all taken from the amount"]])));
      } else kids.push(field("Receiving details, exactly as the provider shows them", "account details, payment link or email", text(p, "details", { area: true, rows: 5, max: 1000 })));
      kids.push(field("Extra note to the client", "optional", text(p, "note", { area: true, max: 400 })));
    }
    kids.push(h("div", { id: "ins-out", "aria-live": "polite" }));
    return [card.apply(null, kids)];
  }
  function instructionsLive(m) {
    var out = document.getElementById("ins-out"); if (!out) return;
    var best = document.getElementById("ins-best"), i = st.ins, r = m.channels.filter(function (x) { return x.id === i.channel; })[0];
    if (best) {
      var top = m.ranked[0];
      best.replaceChildren(!r ? "" : !r.landed ? verdict("warnv", "This channel is not ranked", ["Its figures are blank or wrong on the Channels tab, so you cannot see what it would land."]) :
        r.rank !== 1 ? verdict("warnv", "Not the channel that lands the most", [top.name + " lands " + money(r.behind) + " more on the figures you entered."]) :
        verdict("good", "The channel that lands the most on your figures" + (m.draft.length ? " (DRAFT comparison)" : ""), []));
    }
    var res = M.instructions(st, today());
    if (res.errors.length) { out.replaceChildren(errorList("Not ready to send yet:", res.errors)); return; }
    var pre = h("pre", { tabIndex: 0, "aria-label": "Payment instructions text", className: "msg" }, res.text);
    var copied = h("span", { className: "fine", "aria-live": "polite" });
    out.replaceChildren(h("h3", {}, "The message"), warnList(res.warnings), pre,
      h("div", { className: "btnrow noprint" },
        btn("Copy the message", "primary", function () {
          (navigator.clipboard ? navigator.clipboard.writeText(res.text) : Promise.reject(new Error("no clipboard"))).then(function () { copied.textContent = "Copied. Paste it into your email or chat; nothing has been sent."; },
            function () { copied.textContent = "This browser would not copy. Select the text above and copy it yourself."; });
        }),
        h("a", { className: "btn ghost", href: "mailto:?subject=" + encodeURIComponent(res.subject) + "&body=" + encodeURIComponent(res.text) }, "Open in my email app")),
      copied);
  }

  /* ---- tabs ---- */
  var screens = { pay: payment, channels: channels, compare: compare, ins: instructionsTab };
  function live() { var m = M.model(st, today()); midLine(); channelStatus(m); compareLive(m); instructionsLive(m); }
  function render() {
    document.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tab === tab)); });
    document.getElementById("help").hidden = tab !== "help";
    panel.replaceChildren(); if (screens[tab]) put(panel, screens[tab]());
    live();
  }
  document.querySelectorAll("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { tab = b.dataset.tab; render(); }); });
  document.getElementById("reset").addEventListener("click", function () {
    if (!window.confirm("Delete every figure and receiving detail kept in this browser and start again?")) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing stored */ }
    blocked = false; st = fresh(); say(""); save(); tab = "pay"; render();
  });
  // "Today" is taken when the page is looked at or printed, never kept from when it was opened.
  window.addEventListener("focus", live);
  window.addEventListener("beforeprint", live);
  load(); render();
})();
