# PTM Quote Engine → Invoice extension (implementation plan, review only)

Status: **STAGED FOR REVIEW — NOT DEPLOYED**. 12 December 2026.
Reference: *PTM Architecture Decision — Quote Engine, Supabase & Lombard Operations Report* (Drive).
Approved layout: *PTM_Standard_Invoice_Reference_v1.0.pdf* (Drive).

## Decision
Extend the **existing PTM Quote Engine / Agent Lite / Admin** platform. No parallel invoice
spreadsheet or independent commercial calculator. Supabase remains the transactional
source; the same UI will expose **Quote**, **Booking**, **Payments**, **Invoice**.

## Source-of-truth flow
1. Commercial Policy approves Complete Package $70 and the 7/14/21/30-night
   5/10/15/20% ladder; management-only Flex $50 without automatic discounts.
2. Supabase stores the approved policy and actual booking/quote. Quote Engine
   calculates and persists the official quote with rate/rule lineage.
3. On confirmed or explicitly authorised booking, admin can issue an invoice
   based on the **persisted booked/agreed total**. Draft/expired enquiries must
   not become paid invoices by themselves.
4. Server allocates the **next unique official invoice number** atomically.
   Never manufacture a reference from a browser clock or random number.
5. Authorised staff record receipts/refunds with channel, reference, amount,
   timestamp, verification identity and status (pending/verified/rejected).
6. Invoice balance and payment status are computed from verified, immutable
   payment events. Unverified payments do NOT count toward balance.
7. Approved invoice template is rendered to a printable/downloadable A4 PDF
   and archived as a versioned snapshot. Do not overwrite historical PDFs.
8. Only reconciliation-backed data syncs to Lombard Operations Report;
   the report must never double-count revenue or payments.

## Invoice fields
- Unchanging invoice number (reference format `PTM-INV-YYYYMMDD-NNN`);
  issue date, invoice revision and document status.
- PTM Exclusive / COZY UP ON 5TH identity, verified Lombard address,
  Zimbabwe +263 719 216 306 and UK +44 7721 030509 contacts.
- Property, bill-to name (individual or company), booking reference, quote
  reference where known, stay dates, check-in/out, description.
- Approved booked/agreed amount, currency, discounts/adjustments (if any),
  verified receipts, refunds and remaining balance.
- Status: UNPAID, PART PAID, PAID IN FULL, OVERPAID; VOID if formally voided.
  These are **derived** financial displays, not dropdowns set by operators.
- Payment channel and receipt reference; no bank or EcoCash details invented.

## Currency policy
USD is PTM's accounting base. Supported document currencies for the requested
extension: USD, ZAR, BWP and GBP. Every non-USD document stores its **approved
FX quote/currency, conversion rate, rate source, effective timestamp and booked
base amount**. The issued snapshot is frozen. A later exchange-rate movement
must not silently rewrite the invoice or its historical payment balance.
`invoice-engine.js` converts USD minor units using an exact decimal rate
with half-up rounding; it does not fetch or approve FX.

## Agreed-rate/legacy exception
Historical PTM invoices can reflect approved individual agreements rather
than today's public rate. Support an **admin-only manual/legacy issue path**
with the agreed value, booking proof and exception reason; this must not
change the public pricing ladder or make a discount visible in Agent Lite.
Never treat a free-text amount in the agent interface as an authorised sale.

## Amendments and safety
Invoices need a controlled amendment workflow because bill-to name/date
corrections have already occurred. Keep the original invoice number and
audit revision; do not erase the issued version or verification evidence.
A paid stamp is allowed only when the verified payment ledger supports it.
Reversals/refunds have their own event IDs and evidence. Never turn a
calendar hold into an occupied/paid booking just because an invoice exists.

## Roles and rollout
- Public enquiry: no invoices, no private booking/payment data.
- Agent: official quote, booking request; invoice preview only as permitted.
- Admin: issue, record and verify payments, amend/void with audit record,
  download/share PDF.
- Phase 1 already staged here: pure invoice/payment calculations + tests.
- Phase 2 pending: review Supabase table schema, add invoice/payment/revision
  tables with RLS and server-only access; implement atomic numbering and
  authenticated admin endpoints. **Supabase is currently INACTIVE.**
- Phase 3 pending: integrate the existing quote console UI invoice tab
  (no independent pricing form), match the approved A4 PDF layout.
- Phase 4 pending: test database permissions, PDF generation, live rates,
  legacy migration and operations-report reconciliation; then deploy only
  after acceptance.

## Minimum acceptance tests
1. Approved reference invoice: Moreblessings booking $819, verified deposit
   $50, balance **$769**, PART PAID.
2. Chenjerai agreed $200, verified $200, PAID IN FULL.
3. Wheel Chocks & Safety Pty Ltd paid ZAR invoice: R4,324.34, balance R0;
   display the approved issue-date amendment without changing invoice number.
4. Pending, unverified and rejected receipts never mark a document paid.
5. Partial refund reopens balance; overpayment surfaced, not concealed.
6. Duplicate receipt IDs, mismatched currencies and unsafe numeric inputs
   fail closed; invoice numbers are unique under concurrent issues.
7. Flex remains management-only; every public quote stays Complete Package.
8. PDF matches the approved reference and can be saved/printed on iPhone.
9. No effects on existing quotes, bookings, rates or report until explicit
   deployment/migration approval.

## Gate before any live release
Restore Supabase project `frmubomhhnlqrgepmmcm`, inspect schema and
migrations, confirm September pricing cutover still active, verify live
bookings/payments and implement the above behind admin permissions.
The existing GitHub Pages root app is a local/client-side calculator,
not authority for payment receipts or invoice numbering.
