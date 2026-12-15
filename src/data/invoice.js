// Invoice maths shared by the invoice page, the list, payments and reports.

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Brings any saved invoice (old or new format) to the current shape.
// Old invoices had fixed lines with only an amount, and no "paid" field: they were
// receipts for payments, so they count as fully paid.
export function normalizeInvoice(inv) {
  const items = (inv.items || [])
    .map((it) => {
      const hasRate = it.rate !== undefined && it.rate !== null && it.rate !== '';
      return {
        description: it.description || '',
        detail: it.detail || '',
        ref: it.ref || '',
        // One amount per line: an older "2 x 300" line becomes a single 600.
        qty: 1,
        rate: hasRate ? r2((it.qty ?? 1) * it.rate) : it.amount ?? '',
      };
    })
    .filter((it) => it.description && Number(it.rate) > 0);
  const t = invoiceTotals({ ...inv, items });
  return {
    ...inv,
    items,
    discount: inv.discount ?? 0,
    paid: inv.paid === undefined || inv.paid === null ? t.total : inv.paid,
    mode: inv.mode || '',
    notes: inv.notes ?? '',
  };
}

export const lineAmount = (it) => r2((Number(it.qty) || 0) * (Number(it.rate) || 0));

export function invoiceTotals(inv) {
  const subtotal = r2((inv.items || []).reduce((s, it) => s + lineAmount(it), 0));
  const discount = Math.min(subtotal, Math.max(0, r2(inv.discount)));
  const total = r2(subtotal - discount);
  const paid = Math.min(total, Math.max(0, r2(inv.paid)));
  return { subtotal, discount, total, paid, balance: r2(total - paid) };
}

// 'Paid' | 'Partly paid' | 'Due'
export function invoiceStatus(inv) {
  const { total, paid } = invoiceTotals(normalizeInvoice(inv));
  if (total > 0 && paid >= total) return 'Paid';
  if (paid > 0) return 'Partly paid';
  return 'Due';
}

// 125050.5 -> "Indian Rupee One Lakh Twenty-Five Thousand Fifty and Fifty Paise Only"
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function upTo99(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
}
function upTo999(n) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? ONES[h] + ' Hundred' : '', rest ? upTo99(rest) : ''].filter(Boolean).join(' ');
}
function indianWords(n) {
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(indianWords(crore) + ' Crore');
  if (lakh) parts.push(upTo99(lakh) + ' Lakh');
  if (thousand) parts.push(upTo99(thousand) + ' Thousand');
  if (rest) parts.push(upTo999(rest));
  return parts.join(' ');
}
export function amountInWords(amount) {
  const a = Math.max(0, r2(amount));
  const rupees = Math.floor(a);
  const paise = Math.round((a - rupees) * 100);
  return `Indian Rupee ${indianWords(rupees)}${paise ? ` and ${upTo99(paise)} Paise` : ''} Only`;
}
