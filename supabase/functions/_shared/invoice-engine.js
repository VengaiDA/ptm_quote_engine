/**
 * PTM invoice financial primitives (v1, review branch only).
 *
 * Quotes/pricing come from the authorised quote service. This module never
 * manufactures a rate, treats a browser-entered amount as a payment, or
 * persists a financial record. The authenticated backend must supply an
 * immutable issued invoice snapshot and verified payment/refund records.
 */
export const INVOICE_CURRENCIES = Object.freeze(["USD", "ZAR", "BWP", "GBP"]);

/** @typedef {"USD"|"ZAR"|"BWP"|"GBP"} InvoiceCurrency */
/** @typedef {"receipt"|"refund"} PaymentKind */
/** @typedef {"pending"|"verified"|"rejected"} VerificationStatus */
/** @typedef {{id:string,kind:PaymentKind,status:VerificationStatus,amountMinor:number,currency:InvoiceCurrency}} PaymentEvent */
/** @typedef {{currency:InvoiceCurrency,totalMinor:number,voided?:boolean}} InvoiceSnapshot */

function requireMinor(value, field, allowZero = true) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new Error(field + " must be a " + (allowZero ? "non-negative" : "positive") + " safe integer in minor currency units");
  }
  return value;
}
function requireCurrency(value) {
  if (!INVOICE_CURRENCIES.includes(value)) throw new Error("Unsupported invoice currency");
  return value;
}
function plusSafe(left, right, field) {
  const total = left + right;
  if (!Number.isSafeInteger(total)) throw new Error(field + " exceeds safe integer precision");
  return total;
}
function assertDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Invoice date must be YYYY-MM-DD");
  }
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== value) {
    throw new Error("Invoice date is invalid");
  }
  return value;
}

/** Strict decimal-to-minor-units conversion. No binary-float rounding. */
export function moneyToMinor(value) {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) {
    throw new Error("Amount must be a non-negative decimal string with at most 2 fractional digits");
  }
  const [whole, fraction = ""] = value.split(".");
  const minor = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0,2));
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount exceeds safe integer precision");
  return Number(minor);
}
export function minorToMoney(minor) {
  requireMinor(minor, "Amount");
  return Math.floor(minor / 100) + "." + String(minor % 100).padStart(2, "0");
}

/**
 * Convert an approved USD minor-unit amount with a FROZEN currency rate
 * expressed as quote-currency major units per 1 USD (maximum 8 decimals).
 * All four supported currencies have 2 decimal minor units.
 * The caller is responsible for obtaining, approving and recording the FX
 * rate, source and timestamp. Do not use this to discover a live FX price.
 */
export function convertUsdMinor(usdMinor, fxRate) {
  requireMinor(usdMinor, "USD amount");
  if (typeof fxRate !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(fxRate)) {
    throw new Error("FX rate must be a decimal string with up to 8 fractional digits");
  }
  const [whole, fractional = ""] = fxRate.split(".");
  const scaled = BigInt(whole) * 100000000n + BigInt((fractional + "00000000").slice(0,8));
  if (scaled <= 0n) throw new Error("FX rate must be positive");
  const result = (BigInt(usdMinor) * scaled + 50000000n) / 100000000n;
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Converted total exceeds safe integer precision");
  return Number(result);
}

/** Server-only: assign sequence atomically in the database before calling. */
export function invoiceNumber(issueDate, dailySequence) {
  const date = assertDate(issueDate);
  if (!Number.isSafeInteger(dailySequence) || dailySequence < 1 || dailySequence > 99999) {
    throw new Error("Invoice daily sequence out of range");
  }
  return "PTM-INV-" + date.replace(/-/g,"") + "-" + String(dailySequence).padStart(3,"0");
}

/**
 * Payment status is DERIVED from verified immutable receipts/refunds, never
 * typed by the invoice user. Pending/unverified records never reduce balance.
 * A voided invoice keeps its financial history; refunds are not erased.
 */
export function invoiceFinancials(invoice, events) {
  if (!invoice || typeof invoice !== "object") throw new Error("Invoice snapshot required");
  if (!Array.isArray(events)) throw new Error("Payment events must be an array");
  const currency = requireCurrency(invoice.currency);
  const totalMinor = requireMinor(invoice.totalMinor, "Invoice total", false);
  let receivedMinor = 0, refundedMinor = 0;
  const used = new Set();
  for (const e of events) {
    if (!e || typeof e.id !== "string" || !e.id.trim() || used.has(e.id)) {
      throw new Error("Payment event ID is required and must be unique");
    }
    used.add(e.id);
    if (e.currency !== currency) throw new Error("Payment must be allocated in the invoice currency");
    const amount = requireMinor(e.amountMinor, "Payment amount", false);
    if (!["pending","verified","rejected"].includes(e.status)) throw new Error("Invalid verification status");
    if (!["receipt","refund"].includes(e.kind)) throw new Error("Invalid payment kind");
    if (e.status !== "verified") continue;
    if (e.kind === "receipt") receivedMinor = plusSafe(receivedMinor, amount, "Receipts");
    else refundedMinor = plusSafe(refundedMinor, amount, "Refunds");
  }
  if (refundedMinor > receivedMinor) throw new Error("Verified refunds exceed receipts");
  const netReceivedMinor = receivedMinor - refundedMinor;
  const balanceDueMinor = Math.max(0, totalMinor - netReceivedMinor);
  const overpaymentMinor = Math.max(0, netReceivedMinor - totalMinor);
  const paymentStatus = invoice.voided ? "VOID" : netReceivedMinor === 0 ? "UNPAID" : netReceivedMinor < totalMinor ? "PART PAID" : overpaymentMinor > 0 ? "OVERPAID" : "PAID IN FULL";
  return {currency,totalMinor,receivedMinor,refundedMinor,netReceivedMinor,balanceDueMinor,overpaymentMinor,paymentStatus};
}
