// Fills a new invoice from the patient's record: the treatments that are
// In progress or Done (Planned ones are only estimates) and the money received.
import { invoiceTotals, normalizeInvoice } from './invoice.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// Identifies a treatment. Saved on the invoice line as "ref", so the same
// treatment isn't billed twice even if the wording on the invoice is edited.
const refOf = (x) => `${x.tooth || ''}|${x.procedure || ''}`.toLowerCase().slice(0, 200);

// invoices: the patient's other invoices. payments: newest first.
// Returns { items, paid, mode, skipped, unmatched } - items is empty when there is nothing to bill.
export function fillFromRecord(patient, invoices = [], payments = [], selfId = '') {
  const others = invoices.filter((i) => i.id !== selfId);
  const billed = {};
  for (const inv of others) for (const it of inv.items || []) if (it.ref) billed[it.ref] = (billed[it.ref] || 0) + 1;

  const items = [];
  let skipped = 0;
  let skippedCost = 0;
  for (const x of patient.plan || []) {
    const cost = r2(x.cost);
    if (x.status === 'Planned' || !(cost > 0)) continue;
    const ref = refOf(x);
    if (billed[ref]) {
      billed[ref] -= 1;
      skipped += 1;
      skippedCost += cost;
      continue;
    }
    const tooth = x.tooth && !/^all$/i.test(x.tooth) ? `Tooth ${x.tooth}` : '';
    items.push({ description: x.procedure || 'Treatment', detail: [tooth, x.sub].filter(Boolean).join(' · '), qty: 1, rate: cost, ref });
  }

  // Money received goes to treatments on earlier invoices first; the rest is for these.
  let available = Math.max(0, r2(Number(patient.paid || 0) - skippedCost));
  if (!items.length && available > 0) {
    // A payment with no treatment entered: bill what isn't on an invoice yet.
    const receipted = others
      .filter((i) => !(i.items || []).some((it) => it.ref))
      .reduce((s, i) => s + invoiceTotals(normalizeInvoice(i)).paid, 0);
    available = Math.max(0, r2(available - receipted));
    if (available > 0) items.push({ description: 'Dental treatment', detail: payments[0]?.note || '', qty: 1, rate: available });
  }
  // Receipts and older invoices don't say which treatment they were for, so they
  // can't be matched: the page asks the user to check them.
  const unmatched = others.filter((i) => !(i.items || []).some((it) => it.ref)).map((i) => i.id);
  const total = r2(items.reduce((s, it) => s + it.rate, 0));
  const paid = Math.min(total, available);
  return { items, paid, mode: paid > 0 ? payments[0]?.mode || '' : '', skipped, unmatched };
}
