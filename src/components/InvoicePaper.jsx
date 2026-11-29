// The clinic invoice, laid out like the printed pad (A5 portrait).
// With `onChange` it is editable on screen; printing always shows the clean
// filled-in version (inputs are swapped for text with .print-only).
import { CLINIC } from '../config.js';

const TITLES = ['Mr.', 'Mrs.', 'Miss'];

export const fmtDMY = (d) => (d ? d.split('-').reverse().join('/') : '');
export const money = (n) => (Number(n) ? Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '');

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

function Field({ value, display = value, onChange, edit, className = '', ...rest }) {
  return (
    <span className={'inv-fill ' + className}>
      {edit ? (
        <input className="screen-only" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
      ) : null}
      <span className={edit ? 'print-only' : ''}>{display}</span>
    </span>
  );
}

export default function InvoicePaper({ inv, onChange, patientList }) {
  const edit = Boolean(onChange);
  const set = (k, v) => onChange({ ...inv, [k]: v });
  const setItem = (i, k, v) => onChange({ ...inv, items: inv.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)) });
  const total = inv.items.reduce((s, it) => s + (Number(it.amount) || 0), 0);

  return (
    <div className="inv-paper">
      <header className="inv-head">
        <div className="inv-logo"><ClinicLogo /></div>
        <div className="inv-doc">
          <div className="inv-name">
            {CLINIC.doctor}
            <small>{CLINIC.degree}</small>
          </div>
          <div>{CLINIC.speciality}</div>
          <div>Regd. No.: {CLINIC.regdNo}</div>
          <div className="inv-phone">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" />
            </svg>
            {CLINIC.phone}
          </div>
        </div>
      </header>
      <div className="inv-address">
        <div>{CLINIC.address1}</div>
        <div>{CLINIC.address2}</div>
      </div>

      <hr className="inv-rule" />

      <div className="inv-line two">
        <span className="inv-pair">
          Srl. No.:<span className="inv-fill"><span>{inv.no || ''}</span></span>
        </span>
        <span className="inv-pair">
          Date:
          <span className="inv-fill">
            {edit && <input className="screen-only" type="date" value={inv.date} onChange={(e) => set('date', e.target.value)} aria-label="Date" />}
            <span className={edit ? 'print-only' : ''}>{fmtDMY(inv.date)}</span>
          </span>
        </span>
      </div>

      <div className="inv-line">
        <span className="inv-for">
          For{' '}
          {TITLES.map((t, i) => (
            <span key={t}>
              {edit ? (
                <button type="button" className={'inv-title' + (inv.title === t ? ' on' : '')} onClick={() => set('title', t)} aria-pressed={inv.title === t}>{t}</button>
              ) : (
                <span className={'inv-title' + (inv.title === t ? ' on' : '')}>{t}</span>
              )}
              {i < TITLES.length - 1 ? ' / ' : ''}
            </span>
          ))}
        </span>
        <Field
          edit={edit}
          value={inv.name}
          onChange={(v) => onChange({ ...inv, name: v, patientId: patientList?.find((p) => p.name === v)?.id || '' })}
          list={edit && patientList ? 'inv-patients' : undefined}
          placeholder="Patient name"
          aria-label="Patient name"
          autoComplete="off"
        />
        {edit && patientList && (
          <datalist id="inv-patients">
            {patientList.map((p) => <option key={p.id} value={p.name}>{p.id} · {p.phone}</option>)}
          </datalist>
        )}
      </div>

      <table className="inv-table">
        <thead>
          <tr>
            <th className="c-no">Srl. No.</th>
            <th className="c-desc">Description</th>
            <th className="c-amt">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.items.map((it, i) => (
            <tr key={i}>
              <td className="c-no">{i + 1})</td>
              <td className="c-desc">
                <span className="inv-desc">
                  <span className="inv-desc-name">{it.description}</span>
                  <Field edit={edit} value={it.detail || ''} onChange={(v) => setItem(i, 'detail', v)} aria-label={it.description + ' details'} />
                </span>
              </td>
              <td className="c-amt">
                <Field
                  edit={edit}
                  className="amt"
                  value={it.amount ?? ''}
                  display={money(it.amount)}
                  onChange={(v) => setItem(i, 'amount', v.replace(/[^\d.]/g, ''))}
                  inputMode="decimal"
                  aria-label={it.description + ' amount'}
                />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="c-no" />
            <td className="c-desc inv-total-label">Total</td>
            <td className="c-amt inv-total">{total ? '₹ ' + money(total) : ''}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
