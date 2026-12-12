import { moneyToMinor, minorToMoney, convertUsdMinor, invoiceNumber, invoiceFinancials } from "./invoice-engine.js";
function eq(a,b,label){if(a!==b)throw new Error(label+": expected "+String(b)+", got "+String(a));}
function throws(fn,fragment){let caught="";try{fn()}catch(e){caught=String(e.message)}if(!caught.includes(fragment))throw new Error("Expected error containing "+fragment+"; got "+caught);}
const invoice={currency:"USD",totalMinor:81900};
Deno.test("Invoice reference follows existing PTM numbering",()=>{
  eq(invoiceNumber("2026-09-18",1),"PTM-INV-20260918-001","standard");
  eq(invoiceNumber("2026-11-02",19),"PTM-INV-20261102-019","sequence");
  throws(()=>invoiceNumber("2026-02-30",1),"invalid");
});
Deno.test("Approved sample deposit yields $769 outstanding",()=>{
  const result=invoiceFinancials(invoice,[{id:"deposit-1",kind:"receipt",status:"verified",amountMinor:5000,currency:"USD"}]);
  eq(result.paymentStatus,"PART PAID","status");
  eq(result.balanceDueMinor,76900,"balance");
  eq(result.netReceivedMinor,5000,"received");
});
Deno.test("Full payment has zero balance",()=>{
  const result=invoiceFinancials({currency:"USD",totalMinor:20000},[{id:"pay1",kind:"receipt",status:"verified",amountMinor:20000,currency:"USD"}]);
  eq(result.paymentStatus,"PAID IN FULL","status");
  eq(result.balanceDueMinor,0,"balance");
});
Deno.test("Pending and rejected entries do not count as cash",()=>{
  const result=invoiceFinancials(invoice,[
    {id:"p1",kind:"receipt",status:"pending",amountMinor:81900,currency:"USD"},
    {id:"p2",kind:"receipt",status:"rejected",amountMinor:81900,currency:"USD"}]);
  eq(result.paymentStatus,"UNPAID","status");
  eq(result.netReceivedMinor,0,"cash");
});
Deno.test("Verified refunds reopen the outstanding balance",()=>{
  const result=invoiceFinancials({currency:"USD",totalMinor:20000},[
    {id:"paid",kind:"receipt",status:"verified",amountMinor:20000,currency:"USD"},
    {id:"return",kind:"refund",status:"verified",amountMinor:5000,currency:"USD"}]);
  eq(result.paymentStatus,"PART PAID","status");
  eq(result.balanceDueMinor,5000,"balance");
});
Deno.test("Overpayments are identified, not hidden",()=>{
  const result=invoiceFinancials({currency:"USD",totalMinor:20000},[{id:"over",kind:"receipt",status:"verified",amountMinor:21000,currency:"USD"}]);
  eq(result.paymentStatus,"OVERPAID","status");
  eq(result.overpaymentMinor,1000,"overpaid");
  eq(result.balanceDueMinor,0,"balance");
});
Deno.test("Unknown currency, duplicate references and refund excess fail closed",()=>{
  throws(()=>invoiceFinancials({currency:"EUR",totalMinor:100},[]),"currency");
  throws(()=>invoiceFinancials(invoice,[{id:"same",kind:"receipt",status:"pending",amountMinor:1,currency:"USD"},{id:"same",kind:"receipt",status:"verified",amountMinor:1,currency:"USD"}]),"unique");
  throws(()=>invoiceFinancials(invoice,[{id:"z",kind:"receipt",status:"verified",amountMinor:1,currency:"ZAR"}]),"currency");
  throws(()=>invoiceFinancials(invoice,[{id:"r",kind:"refund",status:"verified",amountMinor:1,currency:"USD"}]),"exceed receipts");
});
Deno.test("Exact decimal calculations and FX snapshots",()=>{
  eq(moneyToMinor("819.00"),81900,"major-to-minor");
  eq(moneyToMinor("4324.34"),432434,"ZAR 2 decimals");
  eq(minorToMoney(432434),"4324.34","minor-to-major");
  eq(convertUsdMinor(20000,"21.6217"),432434,"hypothetical example FX conversion");
  eq(convertUsdMinor(1,"1.5"),2,"round half up");
  throws(()=>moneyToMinor("23.456"),"at most 2");
  throws(()=>convertUsdMinor(100,"0"),"positive");
});
Deno.test("Voiding preserves financial history",()=>{
  const result=invoiceFinancials({currency:"USD",totalMinor:20000,voided:true},[{id:"old",kind:"receipt",status:"verified",amountMinor:20000,currency:"USD"}]);
  eq(result.paymentStatus,"VOID","state");
  eq(result.receivedMinor,20000,"history");
});
