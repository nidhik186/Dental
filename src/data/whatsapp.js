// WhatsApp links. They open WhatsApp with the message typed in; the person at the
// clinic presses send. (A link can carry text only, it cannot attach a PDF.)
import { CLINIC, DOCTOR } from '../config.js';
import { invoiceTotals, lineAmount, normalizeInvoice } from './invoice.js';

const rs = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

// Digits with country code, or '' if it doesn't look like a full number.
export function waNumber(phone) {
  let n = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (n.length === 10) n = '91' + n;
  return n.length >= 11 && n.length <= 15 ? n : '';
}

// Without a number WhatsApp asks which contact to send to.
export const waUrl = (phone, text) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

export function invoiceMessage(saved) {
  const inv = normalizeInvoice(saved);
  const t = invoiceTotals(inv);
  const date = new Date(inv.date + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const lines = [
    `Dear ${inv.title} ${inv.name},`,
    '',
    `Here is your invoice from ${DOCTOR}'s dental clinic.`,
    '',
    `*Invoice ${inv.id}* · ${date}`,
    ...inv.items.map((it) => `• ${it.description}${it.detail ? ` (${it.detail})` : ''}: ${rs(lineAmount(it))}`),
    '',
  ];
  if (t.discount > 0) lines.push(`Discount: ${rs(t.discount)}`);
  lines.push(`*Total: ${rs(t.total)}*`);
  if (t.paid > 0) lines.push(`Paid: ${rs(t.paid)}${inv.mode ? ` (${inv.mode})` : ''}`);
  lines.push(t.balance > 0 ? `*Balance due: ${rs(t.balance)}*` : 'Fully paid. Thank you!');
  lines.push('', `For any questions, please call ${CLINIC.phone}.`);
  return lines.join('\n');
}
