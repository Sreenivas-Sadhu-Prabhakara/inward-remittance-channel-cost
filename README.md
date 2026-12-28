# Inward-remittance channel cost comparator

A free, single-page tool that shows what a foreign client's payment really **lands as** in your account over
each channel you could ask them to use: a SWIFT bank wire, Wise, PayPal, Payoneer or any other. It follows the
money through intermediary-bank deductions, the provider's percentage and fixed fees, the FX markup against
the mid-market rate, the local fee and, in India, GST on currency conversion and on fees. It ranks the
channels by what lands, and prepares the payment instructions to send the client. Part of the **Open MSME**
family of free tools for micro and small businesses in **India and the Philippines**.

## What it does

1. **The payment**: where the money lands (India, INR or the Philippines, PHP), the currency and amount the
   client sends, and the mid-market rate with its date. The tool fetches nothing, so the rate is yours to type.
2. **Channels**: for each channel, the fees from its fee page or, better, from a statement of a real payment.
   Nothing is pre-filled. A blank box stops that channel from being ranked. Each channel has a "checked
   against this source" tick; changing any figure removes it.
3. **Compare**: each channel's line-by-line path from what is sent to what lands, its cost against
   mid-market in money and per cent, its all-in rate, and its rank. Channels that cannot be worked out are
   listed with the reason, never dropped. The comparison is stamped **DRAFT** until every ranked channel and,
   in India, the GST rate are ticked as checked, and while the mid-market rate is not from today. Print or
   save it as a PDF.
4. **Instructions**: the message to send your client for the channel you choose: amount, receiving
   details, reference, purpose, and for a wire the SWIFT/BIC and who pays the charges. The tool says when the
   channel you chose is not the one that lands the most. Copy it, or open it in your email app. **The tool
   sends nothing.**

## Who it's for

Freelancers, IT and service exporters and small exporters in India and the Philippines who receive
foreign-currency payments and want to know, before sharing payment details, which channel leaves them the
most.

## The named rules it implements

| Rule | What the tool does with it | Source | Read |
|---|---|---|---|
| CGST Rules 2017, rule 32(2)(b): value of currency-exchange supply | Optional per channel: taxable value 1% up to ₹1,00,000 (minimum ₹250); ₹1,000 + 0.5% of the part above ₹1,00,000 up to ₹10,00,000; ₹5,500 + 0.1% of the part above ₹10,00,000, maximum ₹60,000. GST = your GST rate × value. The tiers are applied marginally (see Scope). | https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter4/rule32_v1.00.html (notified text: ₹250 minimum, ₹1,000 + 0.5%, ₹5,500 + 0.1%, ₹60,000 maximum; the site sends an incomplete certificate chain, so some clients refuse it). The 2017 draft (https://cbic-gst.gov.in/valuation-rules.html) and the GST Council flyer say ₹5,000 for the third tier; the notified rule says ₹5,500. | 2026-12-29 |
| GST rate on bank charges and currency exchange, 18% | Pre-filled and editable; shown as **unverified** and keeps the comparison DRAFT until ticked. Read only in a bank's fee schedule and secondary guides, not in the rate notification. | https://www.hdfc.bank.in/nri-banking/money-transfer/others/fund-transfer/fees-and-charges ; https://razorpay.com/blog/gst-foreign-exchange-india-guide/ | 2026-12-29 |
| CGST Rules 2017, rule 89(2)(c): BRC/FIRC for a refund on export of services | Each channel records whether the provider issues a FIRC/FIRA (default "not known"); anything other than "issued for each payment" is flagged. The tool never says you are eligible for a refund. | https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter10/rule89_v1.00.html ; https://cbic-gst.gov.in/pdf/circular-cgst-125.pdf | 2026-12-29 |
| BSP Circular No. 1238 (2026): fees on InstaPay/PESONet e-payments | Since 4 July 2026 merchants with monthly gross receipts up to PHP 250,000 should pay no fee on e-payments they receive. A fee on a channel's InstaPay/PESONet leg is flagged if you say you are under that size (and you are asked when you have not said). It does not call any transfer fee illegal. From secondary sources only. | https://www.geronimo.law/newsletter/instapay-pesonet-transfer-fee-waivers-bsp-circular-1238 ; https://www.kaskasanbuddies.com.ph/articles/bsp-circular-1238-payment-transfer-fees ; https://www.gmanetwork.com/news/money/economy/993654/bsp-expects-more-banks-to-waive-interbank-transfer-fees-as-new-rules-take-effect-july-4-2026/story/ | 2026-12-22 |
| RBI purpose codes for inward remittances | Optional in the instructions; only the shape (P and four digits) is checked. The list is not held. | https://www.dbs.com/in/iwov-resources/pdf/banking/remittance/inward-remittance-purpose-code-description-list.pdf | 2026-12-29 |
| SWIFT/BIC format | 8 or 11 characters (4 bank letters, 2 country letters, 2 location, optional 3 branch); a wire's BIC must carry the country you receive in (IN or PH). | ISO 9362 structure | — |

Every figure above lives in one file, `assets/rules.js`, with its source and date. No provider fee or
exchange rate is built in anywhere.

## Install and run

A static page: no build step, no dependencies, no network calls. Serve the folder and open it:

```sh
python3 -m http.server 8137
```

Then visit <http://localhost:8137/>. Tests of the arithmetic: `node --test` (Node 18 or later).

## How the arithmetic works

All amounts are exact fractions held in minor units (cents of the invoice currency; paise or centavos),
never binary floats. Arrives = sent − intermediary deduction. Provider fee = % × arrives + fixed, rounded to
the cent. Converted = (arrives − fee) × the channel's rate (mid × (1 − markup), or the rate it gave), rounded
to the paisa/centavo. Then the local fee, GST on conversion and GST on fees (India: GST on fees is on the
provider fee converted at the channel's rate plus the local fee), or the InstaPay/PESONet fee (Philippines),
each rounded half away from zero. Lands = converted − those lines. Cost = sent × mid − lands. The worked
example on the How it works tab uses made-up figures and is repeated as a test.

## Ways it could mislead you, and what it does about each

1. **A blank fee counted as zero**, making a channel look cheapest: a blank is never 0; the channel is listed
   as not ranked, with the reason.
2. **Guessed or stale fees** shown as fact: no figures are seeded; each channel carries a source and a
   "checked" tick that any later change removes; the ranking is DRAFT until every ranked channel is ticked.
3. **A stale, future or inverted mid-market rate**: the rate needs a date (filled with today when you type
   it); a rate not from today keeps the comparison DRAFT, a future date is refused, the rate is shown read
   the other way round, and a channel rate better than mid-market is flagged.
4. **GST on conversion at the wrong slab or on the wrong channel**: the method is a choice per channel (none,
   rule 32(2)(b) slabs, or the amount on your bank's advice), never assumed; the slabs are tested at the
   minimum, both thresholds and the cap.
5. **FIRC/eBRC assumed for a GST refund**: availability is your record, "not known" by default, flagged
   beside the result.
6. **Payment instructions that send money to the wrong place**: BIC pattern and country checked; amount,
   currency and reference come from the comparison; a warning when the channel chosen does not land the
   most, or when OUR/SHA does not match the intermediary deduction the ranking used.

Also: commas only as thousands separators (`1,5` and `1,00,00` are refused), each currency's own decimals
(JPY has none), changing the currency or country clears every figure typed in the old one and says how
many, look-alike channel names are reported, and ties share a rank.

## Scope and accuracy (what it does NOT do)

- It knows no provider's fees or rates and fetches nothing. Your ranking is only as good as the figures you
  type; a recent statement beats a marketing page.
- Rule 32(2)(b) says the 0.5% and 0.1% are "of the gross amount of currency exchanged"; the tool applies them
  to the part above ₹1 lakh and ₹10 lakh, the reading that makes the ₹5,500 base continuous. A bank may read it
  otherwise or use rule 32(2)(a). If your advice shows the GST, type that amount instead.
- It does not decide whether a payment is an export of services, whether a refund will be granted, or whether
  a FIRC/FIRA or eBRC will be accepted.
- It does not compute the FEMA export-realisation period or file an export declaration form, and asks
  for none. See Export Proceeds Radar (another Open MSME tool) for realisation and eBRC tracking.
- Fees charged to the client on their side, input tax credit on GST paid, platform holding periods and the
  days each channel takes are not modelled.
- Philippine rules on documents for inward foreign-currency payments, and BSP rules beyond Circular 1238's fee
  rule, were not checked.
- The instructions are a message you send yourself; nothing is sent or tracked.

## Your data

Figures and receiving details (account numbers included) are kept in this browser's `localStorage` on this
device only, readable by anyone who can use this browser profile and by browser extensions you have allowed
on the page. Nothing leaves the page. Other devices and other browsers do not see it. "Start again" on the How
it works tab deletes it; so does clearing the site's data. If the stored data is damaged it is kept, not
overwritten, until you choose to start again.

MIT licensed.
