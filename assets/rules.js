/* Every rule, rate and threshold this tool uses, in ONE file, each with its source and the date it was read.
   Change a figure here (or the GST rate on screen) when the rule changes. Nothing else in the tool holds a rate. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RemitRules = factory();
})(this, function () {
  "use strict";
  return {
    /* ISO 4217 minor-unit digits of the currencies a client can pay in. */
    currencies: { USD: 2, EUR: 2, GBP: 2, AUD: 2, CAD: 2, SGD: 2, AED: 2, CHF: 2, HKD: 2, NZD: 2, SAR: 2, JPY: 0 },
    local: { IN: { code: "INR", sym: "₹", unit: "paisa" }, PH: { code: "PHP", sym: "₱", unit: "centavo" } },

    /* India, CGST Rules 2017, rule 32(2)(b): the optional value of a currency-exchange supply, in rupees, on the
       gross rupee amount exchanged. The tiers are marginal (1,000 + 0.5% of the part above 1 lakh), the reading
       that makes the 5,500 base of the third tier continuous; the bare text says "of the gross amount". */
    gstConversionSlabs: {
      name: "CGST Rules 2017, rule 32(2)(b) (value of supply of currency exchange, option of the supplier)",
      tiers: [
        { upTo: 100000, base: 0, pct: "1", over: 0, min: 250 },
        { upTo: 1000000, base: 1000, pct: "0.5", over: 100000 },
        { upTo: null, base: 5500, pct: "0.1", over: 1000000, max: 60000 }
      ],
      note: "A bank may instead value the supply under rule 32(2)(a) (its rate against the RBI reference rate), and must keep its choice for the financial year. Ask your bank which it uses, or type the GST from its advice.",
      // Notified text read 29 Dec 2026. The 2017 draft and the GST Council flyer say 5,000 for the third tier; the rule says 5,500.
      sources: [
        "https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter4/rule32_v1.00.html",
        "https://cbic-gst.gov.in/valuation-rules.html",
        "https://gstcouncil.gov.in/sites/default/files/e-version-gst-flyers/Valution_in_GST_new.pdf"
      ],
      read: "2026-12-29"
    },

    /* India: GST rate on a bank's currency-exchange service and its fees. Read only from a bank's published schedule
       and secondary guides, not from the rate notification itself: the operator confirms it on screen. */
    gstRate: {
      value: "18",
      name: "GST rate on financial services (bank charges and currency exchange)",
      status: "unverified: not read in the rate notification. Check current rules.",
      sources: ["https://www.hdfc.bank.in/nri-banking/money-transfer/others/fund-transfer/fees-and-charges", "https://razorpay.com/blog/gst-foreign-exchange-india-guide/"],
      read: "2026-12-29"
    },

    /* India: proof of receipt for a GST refund on exported services. */
    fircRule: {
      name: "CGST Rules 2017, rule 89(2)(c)",
      text: "A refund claim on export of services needs a statement of the invoices with the relevant Bank Realisation Certificates or Foreign Inward Remittance Certificates.",
      sources: ["https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter10/rule89_v1.00.html", "https://cbic-gst.gov.in/pdf/circular-cgst-125.pdf"],
      read: "2026-12-29"
    },

    /* Philippines: BSP Circular 1238 (2026). Read from news and law-firm notes; the BSP site could not be read. */
    bsp1238: {
      name: "BSP Circular No. 1238 (2026), fees on InstaPay and PESONet e-payments",
      from: "2026-07-04",
      smallMerchantLimitPHP: 250000,
      text: "Since 4 July 2026 micro and small merchants with monthly gross receipts up to PHP 250,000 should pay no fee on the e-payments they receive, and the receiver should get the full amount sent.",
      status: "from secondary sources (law-firm note, news, one guide for the PHP 250,000 limit): check current rules",
      sources: ["https://www.geronimo.law/newsletter/instapay-pesonet-transfer-fee-waivers-bsp-circular-1238", "https://www.kaskasanbuddies.com.ph/articles/bsp-circular-1238-payment-transfer-fees", "https://www.gmanetwork.com/news/money/economy/993654/bsp-expects-more-banks-to-waive-interbank-transfer-fees-as-new-rules-take-effect-july-4-2026/story/"],
      read: "2026-12-22"
    }
  };
});
