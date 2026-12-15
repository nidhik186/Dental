// The clinic invoice: a clean A4 layout (logo and clinic details, bill-to,
// line items with amounts, totals, amount in words, notes, signature).
// With `onChange` it is editable on screen; printing always shows the clean
// filled-in version (inputs are swapped for text with .print-only).
import { CLINIC, INVOICE_ITEMS } from '../config.js';
import { amountInWords, invoiceTotals, lineAmount } from '../data/invoice.js';

const TITLES = ['Mr.', 'Mrs.', 'Miss', 'Ms.', 'Master', 'Baby'];
const MODES = ['UPI', 'Cash', 'Card', 'Bank transfer'];
// Suggestions for the item name (any other text can be typed).
const ITEM_SUGGESTIONS = [...INVOICE_ITEMS, 'Scaling & Polishing', 'Crown (Zirconia)', 'Crown (PFM)', 'Bridge', 'Denture', 'X-ray (IOPA)', 'OPG', 'Teeth Whitening', 'Aligners', 'Medicines'];

export const fmtDMY = (d) => (d ? d.split('-').reverse().join('/') : '');
export const money = (n) => (Number(n) ? Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '');
const rs = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const longDate = (d) => (d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

export function ClinicLogo({ size = 86 }) {
  // Molar crown on a threaded implant, line drawing.
  return (
    <svg width={size * 0.8} height={size} viewBox="0 0 80 100" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path
        strokeWidth="5"
        d="M16 8c-8 2-12 9-11 18 1 8 4 13 9 17 5 4 13 6 26 6s21-2 26-6c5-4 8-9 9-17 1-9-3-16-11-18-6-2-11 0-15 3-3 2-6 3-9 3s-6-1-9-3c-4-3-9-5-15-3z"
      />
      <path strokeWidth="3.2" d="M15 22c3 9 9 15 25 15s22-6 25-15" />
      <path strokeWidth="3.2" d="M40 14v23" />
      <path strokeWidth="5" d="M16 52h48l-9 40c-1 4-4 6-8 6H33c-4 0-7-2-8-6z" />
      {[60, 67, 74, 81, 88].map((y, i) => (
        <path key={y} strokeWidth="4" d={`M${22 + i * 1.6} ${y}h${36 - i * 3.2}`} />
      ))}
    </svg>
  );
}

// An editable value: an input on screen, plain text when printed (or when read-only).
function Edit({ edit, value, display = value, onChange, className = '', input = 'input', ...rest }) {
  if (!edit) return <span className={className}>{display}</span>;
  const Tag = input;
  return (
    <>
      <Tag className={'zi-in screen-only ' + className} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest} />
      <span className={'print-only ' + className}>{display}</span>
    </>
  );
}

export default function InvoicePaper({ inv, onChange, patientList = [] }) {
  const edit = Boolean(onChange);
  const set = (k, v) => onChange({ ...inv, [k]: v });
  const setItem = (i, k, v) => onChange({ ...inv, items: inv.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)) });
  const addItem = () => onChange({ ...inv, items: [...inv.items, { description: '', detail: '', qty: 1, rate: '' }] });
  const removeItem = (i) => onChange({ ...inv, items: inv.items.filter((_, j) => j !== i) });
  const t = invoiceTotals(inv);
  const patient = patientList.find((p) => p.id === inv.patientId);
  const num = (v) => v.replace(/[^\d.]/g, '');
  const shownItems = edit ? inv.items : inv.items.filter((it) => it.description && lineAmount(it) > 0);

  return (
    <div className="inv-paper zi">
      {/* Header: clinic on the left, INVOICE on the right */}
      <header className="zi-head">
        <div className="zi-clinic">
          <div className="zi-logo"><ClinicLogo size={64} /></div>
          <div>
            <div className="zi-doctor">{CLINIC.doctor} <small>{CLINIC.degree}</small></div>
            <div>{CLINIC.speciality}</div>
            <div>Regd. No.: {CLINIC.regdNo}</div>
            <div>{CLINIC.address1} {CLINIC.address2}</div>
            <div>Phone: {CLINIC.phone}</div>
          </div>
        </div>
        <div className="zi-title">
          <div className="zi-word">INVOICE</div>
          <div className="zi-no"># {inv.id || 'New'}</div>
          <div className="zi-due-label">Balance Due</div>
          <div className="zi-due">{rs(t.balance)}</div>
        </div>
      </header>

      {/* Bill to + invoice facts */}
      <section className="zi-meta">
        <div className="zi-billto">
          <div className="zi-label">Bill To</div>
          <div className="zi-name">
            {edit ? (
              <>
                <select className="zi-in zi-title-sel screen-only" value={inv.title} onChange={(e) => set('title', e.target.value)} aria-label="Title">
                  {TITLES.map((x) => <option key={x}>{x}</option>)}
                </select>
                <input
                  className="zi-in zi-name-in screen-only"
                  value={inv.name}
                  list="zi-patients"
                  placeholder="Patient name"
                  aria-label="Patient name"
                  autoComplete="off"
                  onChange={(e) => {
                    const v = e.target.value;
                    const p = patientList.find((x) => x.name === v);
                    onChange({ ...inv, name: v, patientId: p ? p.id : '', title: p ? (p.gender === 'Female' ? 'Mrs.' : 'Mr.') : inv.title });
                  }}
                />
                <datalist id="zi-patients">{patientList.map((p) => <option key={p.id} value={p.name}>{p.id} · {p.phone}</option>)}</datalist>
                <span className="print-only">{inv.title} {inv.name}</span>
              </>
            ) : (
              <span>{inv.title} {inv.name}</span>
            )}
          </div>
          {(inv.patientId || patient?.phone) && (
            <div className="zi-sub">{[inv.patientId, patient?.phone].filter(Boolean).join(' · ')}</div>
          )}
          {patient?.address && <div className="zi-sub">{patient.address}</div>}
        </div>
        <table className="zi-facts">
          <tbody>
            <tr>
              <td>Invoice Date :</td>
              <td><Edit edit={edit} value={inv.date} display={longDate(inv.date)} onChange={(v) => set('date', v)} type="date" aria-label="Invoice date" /></td>
            </tr>
            {inv.patientId && <tr><td>Patient ID :</td><td>{inv.patientId}</td></tr>}
            {(edit || inv.mode) && (
              <tr>
                <td>Payment Mode :</td>
                <td>
                  {edit ? (
                    <>
                      <select className="zi-in screen-only" value={inv.mode || ''} onChange={(e) => set('mode', e.target.value)} aria-label="Payment mode">
                        <option value="">—</option>
                        {MODES.map((m) => <option key={m}>{m}</option>)}
                      </select>
                      <span className="print-only">{inv.mode}</span>
                    </>
                  ) : inv.mode}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Line items */}
      <table className="zi-items">
        <thead>
          <tr>
            <th className="c-n">#</th>
            <th className="c-d">Item &amp; Description</th>
            <th className="c-a">Amount</th>
            {edit && <th className="c-x screen-only" aria-label="Remove" />}
          </tr>
        </thead>
        <tbody>
          {shownItems.map((it, i) => (
            <tr key={i}>
              <td className="c-n">{i + 1}</td>
              <td className="c-d">
                <div className="zi-item">
                  <Edit edit={edit} value={it.description} onChange={(v) => setItem(i, 'description', v)} list="zi-items-list" placeholder="Treatment or item" aria-label={`Item ${i + 1}`} spellCheck autoCapitalize="sentences" />
                </div>
                {(edit || it.detail) && (
                  <div className={'zi-detail' + (it.detail ? '' : ' screen-only')}>
                    <Edit edit={edit} value={it.detail} onChange={(v) => setItem(i, 'detail', v)} placeholder="Description (e.g. tooth 36, sitting 2)" aria-label={`Description for item ${i + 1}`} spellCheck autoCapitalize="sentences" />
                  </div>
                )}
              </td>
              <td className="c-a"><Edit edit={edit} value={it.rate} display={lineAmount(it).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} onChange={(v) => setItem(i, 'rate', num(v))} inputMode="decimal" placeholder="0" aria-label={`Amount for item ${i + 1}`} /></td>
              {edit && (
                <td className="c-x screen-only">
                  {inv.items.length > 1 && <button type="button" className="zi-del" onClick={() => removeItem(i)} aria-label={`Remove item ${i + 1}`} title="Remove line">×</button>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {edit && (
        <>
          <button type="button" className="zi-add screen-only" onClick={addItem}>+ Add another line</button>
          <datalist id="zi-items-list">{ITEM_SUGGESTIONS.map((x) => <option key={x} value={x} />)}</datalist>
        </>
      )}

      {/* Words + notes on the left, totals on the right */}
      <section className="zi-bottom">
        <div className="zi-left">
          <div className="zi-label">Total In Words</div>
          <div className="zi-words">{amountInWords(t.total)}</div>
          {(edit || inv.notes) && (
            <>
              <div className={'zi-label' + (inv.notes ? '' : ' screen-only')} style={{ marginTop: 14 }}>Notes</div>
              <Edit edit={edit} input="textarea" value={inv.notes} onChange={(v) => set('notes', v)} className="zi-notes" placeholder="e.g. Thank you for visiting. Next review after 6 months." aria-label="Notes" spellCheck autoCapitalize="sentences" />
            </>
          )}
        </div>
        <table className="zi-totals">
          <tbody>
            {/* Discounts are no longer entered. An invoice already saved with one still
                shows it, otherwise its lines would not add up to its total. */}
            {t.discount > 0 && (
              <>
                <tr><td>Sub Total</td><td>{t.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>
                <tr><td>Discount</td><td><span className="zi-minus">(-)</span> {t.discount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>
              </>
            )}
            <tr className="zi-total"><td>Total</td><td>{rs(t.total)}</td></tr>
            <tr>
              <td>Payment Made</td>
              <td className="zi-paid">
                <span className="zi-minus">(-)</span>{' '}
                <Edit edit={edit} value={inv.paid} display={t.paid.toLocaleString('en-IN', { minimumFractionDigits: 2 })} onChange={(v) => set('paid', num(v))} inputMode="decimal" placeholder="0" className="zi-num" aria-label="Payment made" />
              </td>
            </tr>
            <tr className="zi-balance"><td>Balance Due</td><td>{rs(t.balance)}</td></tr>
          </tbody>
        </table>
      </section>

      <footer className="zi-foot">
        <div className="zi-sign">
          <div className="zi-sign-line" />
          <div>Authorized Signature</div>
          <div className="zi-sub">{CLINIC.doctor} ({CLINIC.degree})</div>
        </div>
      </footer>
    </div>
  );
}
