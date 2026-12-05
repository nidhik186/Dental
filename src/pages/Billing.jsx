import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, CountUp, Icon, Modal, TiltCard, useToast } from '../components/ui.jsx';
import { DOCTOR, INVOICE_ITEMS } from '../config.js';
import { addPayment, balance, deletePayment, getLastPaid, getPatients, getPaymentsRange, inr, saveInvoice, today, updatePayment } from '../data/store.js';

// ---------- helpers ----------
const MODES = ['UPI', 'Cash', 'Card', 'Bank transfer'];
const MODE_COLOR = { UPI: '#14a39c', Cash: '#4fa673', Card: '#2b56c6', 'Bank transfer': '#6b3fd1' };
const toDate = (s) => new Date(s + 'T00:00');
const iso = (d) => d.toLocaleDateString('en-CA');
const addDays = (s, n) => {
  const d = toDate(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const fmtDay = (s) => (s ? toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtTime = (at) => (at ? new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
const daysSince = (d) => (d ? Math.round((toDate(today()) - toDate(d)) / 86400000) : null);
const sumBy = (list) => list.reduce((s, p) => s + (Number(p.amount) || 0), 0);
const byMode = (list) => MODES.map((m) => ({ mode: m, amount: sumBy(list.filter((p) => (p.mode || 'Cash') === m)), count: list.filter((p) => (p.mode || 'Cash') === m).length }));

function rangeFor(key, custom) {
  const t = today();
  if (key === 'today') return [t, t];
  if (key === 'week') return [addDays(t, -((toDate(t).getDay() + 6) % 7)), t];
  if (key === 'month') return [t.slice(0, 8) + '01', t];
  return custom;
}

// WhatsApp needs the number with country code, digits only.
function waLink(p) {
  let n = String(p.phone || '').replace(/\D/g, '');
  if (n.length === 10) n = '91' + n;
  const msg = `Dear ${p.name}, this is a gentle reminder from ${DOCTOR}'s dental clinic that a balance of ${inr(balance(p))} is pending for your treatment. You can pay at your next visit or by UPI. Thank you!`;
  return `https://wa.me/${n}?text=${encodeURIComponent(msg)}`;
}

// ---------- Record payment (any patient) ----------
export function RecordPaymentModal({ open, onClose, patients, preset, onSaved }) {
  const toast = useToast();
  const nav = useNavigate();
  const blank = () => ({ name: preset?.name || '', patientId: preset?.id || '', amount: '', mode: 'UPI', date: today(), note: '', invoice: true, item: INVOICE_ITEMS[0], detail: '', title: preset?.gender === 'Female' ? 'Mrs.' : 'Mr.' });
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const lock = useRef(false); // stops a second click from saving the payment twice
  useEffect(() => {
    if (open) {
      setF(blank());
      setDone(null);
      lock.current = false;
    }
  }, [open]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const patient = patients.find((p) => p.id === f.patientId);

  async function save() {
    if (lock.current) return;
    if (!patient) return toast('Pick the patient from the list');
    const amt = Number(f.amount);
    if (!(amt > 0)) return toast('Enter an amount');
    lock.current = true;
    setBusy(true);
    let saved = false;
    try {
      const updated = await addPayment(patient.id, amt, f.mode, { date: f.date < today() ? f.date : undefined, note: f.note.trim() });
      saved = true;
      let inv = null;
      if (f.invoice) {
        try {
          inv = await saveInvoice({
            date: f.date,
            title: f.title,
            name: patient.name,
            patientId: patient.id,
            items: INVOICE_ITEMS.map((d) => ({ description: d, detail: d === f.item ? f.detail.trim() : '', amount: d === f.item ? amt : '' })),
          });
        } catch {
          toast('Payment saved, but the invoice could not be created');
        }
      }
      onSaved?.(updated);
      if (inv) setDone({ amt, inv });
      else {
        toast(`✓ ${inr(amt)} received from ${patient.name}`);
        onClose();
      }
    } catch {
      // error toast comes from the data layer; allow another try only if nothing was saved
    } finally {
      setBusy(false);
      if (!saved) lock.current = false;
    }
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={done ? 'Payment saved' : preset ? `Record payment · ${preset.name}` : 'Record payment'}>
      {done ? (
        <div className="grid" style={{ gap: 12, marginTop: 10 }}>
          <div className="pay-ok">✓ Payment saved</div>
          <div>{inr(done.amt)} recorded and <b>invoice Srl. No. {done.inv.no}</b> created for {done.inv.title} {done.inv.name}.</div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => nav('/invoices/' + done.inv.id)}><Icon name="file" size={16} /> Open & print invoice</button>
            <button className="btn" onClick={onClose}>Close</button>
          </div>
        </div>
      ) : (
        <div className="grid" style={{ gap: 12, marginTop: 10 }}>
          <div className="field">
            <label htmlFor="rp-patient">Patient *</label>
            <input
              id="rp-patient"
              className="input"
              list="rp-patients"
              value={f.name}
              autoComplete="off"
              placeholder="Type a name or patient ID"
              onChange={(e) => {
                const v = e.target.value;
                const p = patients.find((x) => x.name === v || x.id.toLowerCase() === v.trim().toLowerCase());
                setF({ ...f, name: p ? p.name : v, patientId: p ? p.id : '', title: p ? (p.gender === 'Female' ? 'Mrs.' : 'Mr.') : f.title });
              }}
              autoFocus={!preset}
            />
            <datalist id="rp-patients">
              {patients.map((p) => <option key={p.id} value={p.name}>{p.id} · {p.phone}{balance(p) > 0 ? ` · due ${inr(balance(p))}` : ''}</option>)}
            </datalist>
            {patient ? (
              <span className="small">
                {patient.id} · Balance due: <b className={balance(patient) > 0 ? 'red' : ''}>{inr(balance(patient))}</b>
              </span>
            ) : f.name ? <span className="small muted">Pick the name from the list.</span> : null}
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="rp-amt">Amount (₹) *</label>
              <input id="rp-amt" className="input" type="number" min="1" inputMode="decimal" value={f.amount} onChange={set('amount')} autoFocus={Boolean(preset)} />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="rp-mode">Mode</label>
              <select id="rp-mode" className="input" value={f.mode} onChange={set('mode')}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
            </div>
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="rp-date">Date</label>
              <input id="rp-date" className="input" type="date" max={today()} value={f.date} onChange={set('date')} />
            </div>
            <div className="field" style={{ flex: 1.4 }}>
              <label htmlFor="rp-note">Note (optional)</label>
              <input spellCheck autoCorrect="on" autoCapitalize="sentences" id="rp-note" className="input" value={f.note} onChange={set('note')} placeholder="e.g. UPI ref, part payment" maxLength={200} />
            </div>
          </div>
          <label className="pay-inv-toggle">
            <input type="checkbox" checked={f.invoice} onChange={set('invoice')} />
            <span>
              <b>Generate invoice</b>
              <span className="muted small">Creates the next numbered invoice for this payment, ready to print.</span>
            </span>
          </label>
          {f.invoice && (
            <>
              <div className="row">
                <div className="field" style={{ width: 110 }}>
                  <label htmlFor="rp-title">For</label>
                  <select id="rp-title" className="input" value={f.title} onChange={set('title')}><option>Mr.</option><option>Mrs.</option><option>Miss</option></select>
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="rp-item">Treatment</label>
                  <select id="rp-item" className="input" value={f.item} onChange={set('item')}>{INVOICE_ITEMS.map((x) => <option key={x}>{x}</option>)}</select>
                </div>
              </div>
              <div className="field"><label htmlFor="rp-detail">Details (optional)</label><input spellCheck autoCorrect="on" autoCapitalize="sentences" id="rp-detail" className="input" value={f.detail} onChange={set('detail')} placeholder="e.g. tooth 36, sitting 2" maxLength={300} /></div>
            </>
          )}
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? <><span className="btn-spin" aria-hidden="true" /> Saving… please wait</> : f.invoice ? 'Save payment & create invoice' : 'Save payment'}
          </button>
        </div>
      )}
    </Modal>
  );
}

// ---------- page ----------
const TABS = ['Payments', 'Pending dues', 'Day closing'];

export default function Billing() {
  const [tab, setTabState] = useState(() => {
    try {
      return TABS.includes(localStorage.getItem('billing-tab')) ? localStorage.getItem('billing-tab') : 'Payments';
    } catch {
      return 'Payments';
    }
  });
  const setTab = (t) => {
    setTabState(t);
    try {
      localStorage.setItem('billing-tab', t);
    } catch {}
  };
  const [patients, setPatients] = useState([]);
  const [record, setRecord] = useState(null); // null | {} | patient
  const [version, setVersion] = useState(0); // bump to reload after a change
  const reload = () => {
    setVersion((v) => v + 1);
    getPatients().then(setPatients).catch(() => {});
  };
  useEffect(() => {
    getPatients().then(setPatients).catch(() => {});
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="date">Payments, dues & daily closing</div>
          <h1>Billing</h1>
        </div>
        <motion.button className="btn btn-primary" style={{ height: 44 }} whileHover={{ y: -2 }} onClick={() => setRecord({})}>
          <Icon name="plus" size={16} /> Record payment
        </motion.button>
      </div>

      <div className="tabs bill-tabs no-print" role="tablist" aria-label="Billing sections">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={'tab' + (tab === t ? ' active' : '')} onClick={() => setTab(t)}>
            {tab === t && <motion.div layoutId="billtab" className="tab-bg" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
            <span>{t}</span>
          </button>
        ))}
      </div>

      {tab === 'Payments' && <PaymentsTab version={version} onChanged={reload} />}
      {tab === 'Pending dues' && <DuesTab patients={patients} version={version} onCollect={(p) => setRecord(p)} />}
      {tab === 'Day closing' && <ClosingTab version={version} />}

      <RecordPaymentModal open={record !== null} onClose={() => setRecord(null)} patients={patients} preset={record && record.id ? record : null} onSaved={reload} />
    </>
  );
}

// ---------- Payments ledger ----------
function PaymentsTab({ version, onChanged }) {
  const toast = useToast();
  const [preset, setPreset] = useState('month');
  const [custom, setCustom] = useState([today().slice(0, 8) + '01', today()]);
  const [mode, setMode] = useState('All');
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [from, to] = rangeFor(preset, custom);

  useEffect(() => {
    if (!from || !to || from > to) return;
    setList(null);
    getPaymentsRange(from, to)
      .then((l) => setList([...l].sort((a, b) => new Date(b.at) - new Date(a.at))))
      .catch(() => setList([]));
  }, [from, to, version]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list || []).filter((p) => (mode === 'All' || (p.mode || 'Cash') === mode) && (!s || [p.name, p.patientId, p.note].join(' ').toLowerCase().includes(s)));
  }, [list, mode, q]);
  const modes = byMode(shown);

  async function saveEdit() {
    const amount = Number(edit.amount);
    if (!(amount > 0)) return toast('Enter an amount');
    setBusy(true);
    try {
      await updatePayment(edit.payId, { amount, mode: edit.mode, date: edit.date, note: edit.note });
      toast('Payment updated');
      setEdit(null);
      onChanged();
    } catch {
    } finally {
      setBusy(false);
    }
  }
  async function remove(p) {
    if (!confirm(`Delete the payment of ${inr(p.amount)} from ${p.name} on ${fmtDay(p.date)}? Their balance will go up by the same amount.`)) return;
    try {
      await deletePayment(p.payId);
      toast('Payment deleted');
      onChanged();
    } catch {}
  }

  return (
    <>
      <Card delay={0.03} className="bill-filters">
        <div className="tabs" role="tablist" aria-label="Period">
          {[['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={preset === k} className={'tab' + (preset === k ? ' active' : '')} onClick={() => setPreset(k)}>
              {preset === k && <motion.div layoutId="billrange" className="tab-bg" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
              <span>{l}</span>
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div className="row bill-custom">
            <div className="field"><label htmlFor="bf-from">From</label><input id="bf-from" type="date" className="input" value={custom[0]} max={custom[1]} onChange={(e) => e.target.value && setCustom([e.target.value, custom[1]])} /></div>
            <div className="field"><label htmlFor="bf-to">To</label><input id="bf-to" type="date" className="input" value={custom[1]} min={custom[0]} max={today()} onChange={(e) => e.target.value && setCustom([custom[0], e.target.value])} /></div>
          </div>
        )}
        <label className="search bill-search">
          <Icon name="search" size={17} color="#7b8c90" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, ID or note" aria-label="Search payments" />
        </label>
      </Card>

      <div className="grid kpis bill-kpis">
        <TiltCard className="kpi" delay={0.05}>
          <div className="glow" style={{ background: '#14a39c' }} />
          <div className="label">Collected · {from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}`}</div>
          <div className="value"><CountUp value={Math.round(sumBy(shown))} prefix="₹" /></div>
          <div className="sub">{shown.length} payment{shown.length === 1 ? '' : 's'}</div>
        </TiltCard>
        {modes.map((m, i) => (
          <button key={m.mode} type="button" className={'mode-card' + (mode === m.mode ? ' on' : '')} onClick={() => setMode(mode === m.mode ? 'All' : m.mode)} style={{ '--c': MODE_COLOR[m.mode] }} aria-pressed={mode === m.mode} title={mode === m.mode ? 'Show all modes' : `Show only ${m.mode}`}>
            <span className="mode-dot" />
            <span className="mode-name">{m.mode}</span>
            <b>{inr(m.amount)}</b>
            <span className="muted small">{m.count} payment{m.count === 1 ? '' : 's'}</span>
          </button>
        ))}
      </div>

      <Card delay={0.12}>
        <div className="row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ margin: 0 }}>Payments{mode !== 'All' ? ` · ${mode}` : ''}</h3>
          {mode !== 'All' && <button className="link" onClick={() => setMode('All')}>Show all modes</button>}
        </div>
        {!list && <div className="muted small" style={{ padding: '14px 0' }}>Loading…</div>}
        {list && shown.length === 0 && <div className="muted small" style={{ padding: '14px 0' }}>No payments in this period.</div>}
        {shown.length > 0 && (
          <div className="table-scroll">
            <table className="tbl tbl-stack pay-tbl">
              <thead>
                <tr><th>Date</th><th>Patient</th><th>Mode</th><th>Note</th><th className="right">Amount</th><th style={{ width: 110 }} /></tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {shown.map((p) => (
                    <motion.tr key={p.payId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      <td className="c-date small" style={{ whiteSpace: 'nowrap' }}>{fmtDay(p.date)}<div className="muted">{fmtTime(p.at)}</div></td>
                      <td className="c-name">
                        {p.patientId && p.patientId !== 'DEMO' ? <Link className="pname plink" to={'/patients/' + p.patientId}>{p.name}</Link> : <span className="pname">{p.name}</span>}
                        <div className="pid">{p.patientId}</div>
                      </td>
                      <td className="c-mode"><span className="mode-pill" style={{ '--c': MODE_COLOR[p.mode] || '#7b8c90' }}>{p.mode || 'Cash'}</span></td>
                      <td className="c-note muted small">{p.note || ''}</td>
                      <td className="right c-amt" style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{inr(p.amount)}</td>
                      <td className="c-act">
                        {p.payId && (
                          <div className="tl-actions" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" onClick={() => setEdit({ ...p, note: p.note || '' })}>Edit</button>
                            <button type="button" className="danger" onClick={() => remove(p)}>Delete</button>
                          </div>
                        )}
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={Boolean(edit)} onClose={() => !busy && setEdit(null)} title={edit ? `Edit payment · ${edit.name}` : ''}>
        {edit && (
          <div className="grid" style={{ gap: 12, marginTop: 10 }}>
            <div className="row">
              <div className="field" style={{ flex: 1 }}><label htmlFor="pe-amt">Amount (₹)</label><input id="pe-amt" type="number" min="1" className="input" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} /></div>
              <div className="field" style={{ flex: 1 }}><label htmlFor="pe-mode">Mode</label><select id="pe-mode" className="input" value={edit.mode || 'Cash'} onChange={(e) => setEdit({ ...edit, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></div>
            </div>
            <div className="row">
              <div className="field" style={{ flex: 1 }}><label htmlFor="pe-date">Date</label><input id="pe-date" type="date" max={today()} className="input" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></div>
              <div className="field" style={{ flex: 1.4 }}><label htmlFor="pe-note">Note</label><input spellCheck autoCorrect="on" autoCapitalize="sentences" id="pe-note" className="input" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} maxLength={200} /></div>
            </div>
            <div className="muted small">Changing the amount also corrects {edit.name}’s balance.</div>
            <button className="btn btn-primary" onClick={saveEdit} disabled={busy}>{busy ? 'Saving…' : 'Save payment'}</button>
          </div>
        )}
      </Modal>
    </>
  );
}

// ---------- Pending dues ----------
function DuesTab({ patients, version, onCollect }) {
  const [last, setLast] = useState({});
  const [q, setQ] = useState('');
  useEffect(() => {
    getLastPaid().then(setLast).catch(() => setLast({}));
  }, [version]);
  const dues = patients
    .filter((p) => balance(p) > 0)
    .map((p) => ({ p, due: balance(p), lastPaid: last[p.id] || '', days: daysSince(last[p.id]) }))
    .filter(({ p }) => !q.trim() || [p.name, p.id, p.phone].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.due - a.due);
  const total = dues.reduce((s, d) => s + d.due, 0);
  const old = dues.filter((d) => d.days == null || d.days > 30);

  return (
    <>
      <div className="grid kpis bill-kpis dues-kpis">
        <TiltCard className="kpi" delay={0.05}>
          <div className="glow" style={{ background: '#b4231b' }} />
          <div className="label">Total pending</div>
          <div className="value red"><CountUp value={Math.round(total)} prefix="₹" /></div>
          <div className="sub">{dues.length} patient{dues.length === 1 ? '' : 's'}</div>
        </TiltCard>
        <TiltCard className="kpi" delay={0.1}>
          <div className="glow" style={{ background: '#d0901f' }} />
          <div className="label">Not paid in 30+ days</div>
          <div className="value"><CountUp value={old.length} /></div>
          <div className="sub">{inr(old.reduce((s, d) => s + d.due, 0))} pending</div>
        </TiltCard>
      </div>

      <Card delay={0.12}>
        <div className="row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Patients with dues</h3>
          <label className="search" style={{ maxWidth: 280 }}>
            <Icon name="search" size={17} color="#7b8c90" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID or phone" aria-label="Search dues" />
          </label>
        </div>
        {dues.length === 0 && <div className="muted small" style={{ padding: '14px 0' }}>{q ? 'No match.' : 'No pending dues. 🎉'}</div>}
        {dues.length > 0 && (
          <div className="table-scroll">
            <table className="tbl tbl-stack dues-tbl">
              <thead>
                <tr><th>Patient</th><th>For</th><th>Last paid</th><th className="right">Balance</th><th style={{ width: 210 }} /></tr>
              </thead>
              <tbody>
                {dues.map(({ p, due, lastPaid, days }) => (
                  <tr key={p.id}>
                    <td className="c-name">
                      <Link className="pname plink" to={'/patients/' + p.id}>{p.name}</Link>
                      <div className="pid">{p.id} · {p.phone}</div>
                    </td>
                    <td className="c-for muted small">{(p.plan || []).filter((x) => x.status !== 'Done').map((x) => x.procedure).slice(0, 2).join(' + ') || '—'}</td>
                    <td className={'c-last small ' + (days == null || days > 30 ? 'red' : 'muted')}>
                      {lastPaid ? <>{fmtDay(lastPaid)}<div>{days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`}</div></> : 'Never paid'}
                    </td>
                    <td className="right c-amt red" style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{inr(due)}</td>
                    <td className="c-act">
                      <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                        {p.phone && p.phone.replace(/\D/g, '').length >= 10 && (
                          <a className="btn wa-btn" href={waLink(p)} target="_blank" rel="noreferrer" title="Opens WhatsApp with a reminder message">WhatsApp</a>
                        )}
                        <button className="btn btn-primary" onClick={() => onCollect(p)}>Collect</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

// ---------- Day closing ----------
function ClosingTab({ version }) {
  const [day, setDay] = useState(today());
  const [list, setList] = useState(null);
  const [opening, setOpening] = useState('');
  useEffect(() => {
    setList(null);
    getPaymentsRange(day, day)
      .then((l) => setList([...l].sort((a, b) => new Date(a.at) - new Date(b.at))))
      .catch(() => setList([]));
    try {
      setOpening(localStorage.getItem('opening-cash-' + day) || '');
    } catch {
      setOpening('');
    }
  }, [day, version]);
  const saveOpening = (v) => {
    setOpening(v);
    try {
      localStorage.setItem('opening-cash-' + day, v);
    } catch {}
  };
  const all = list || [];
  const modes = byMode(all);
  const cash = modes.find((m) => m.mode === 'Cash').amount;
  const drawer = (Number(opening) || 0) + cash;

  function print() {
    document.body.classList.add('print-slip');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-slip'), { once: true });
    window.print();
  }

  return (
    <>
      <Card delay={0.03} className="bill-filters no-print">
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="field">
            <label htmlFor="cl-day">Day</label>
            <input id="cl-day" type="date" className="input" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cl-open">Opening cash in drawer (₹)</label>
            <input id="cl-open" type="number" min="0" className="input" value={opening} onChange={(e) => saveOpening(e.target.value)} placeholder="0" />
          </div>
          <button className="btn btn-primary" style={{ height: 44 }} onClick={print} disabled={!list}><Icon name="file" size={16} /> Print closing slip</button>
        </div>
      </Card>

      <div className="closing-slip">
        <div className="slip-head">
          <b>{DOCTOR} · Dental clinic</b>
          <span>Day closing · {toDate(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
        </div>
        <div className="grid slip-grid">
          <Card delay={0.06}>
            <h3>Collected</h3>
            <div className="slip-total">{inr(sumBy(all))}</div>
            <div className="muted small">{all.length} payment{all.length === 1 ? '' : 's'}</div>
            <table className="slip-modes">
              <tbody>
                {modes.map((m) => (
                  <tr key={m.mode}><td><span className="mode-dot" style={{ background: MODE_COLOR[m.mode] }} /> {m.mode}</td><td className="muted small">{m.count}</td><td className="right"><b>{inr(m.amount)}</b></td></tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card delay={0.1}>
            <h3>Cash in drawer</h3>
            <table className="slip-modes">
              <tbody>
                <tr><td>Opening cash</td><td className="right">{inr(Number(opening) || 0)}</td></tr>
                <tr><td>+ Cash collected</td><td className="right">{inr(cash)}</td></tr>
                <tr className="slip-sum"><td><b>Should be in drawer</b></td><td className="right"><b>{inr(drawer)}</b></td></tr>
              </tbody>
            </table>
            <div className="muted small" style={{ marginTop: 8 }}>UPI, card and bank payments go straight to the bank: {inr(sumBy(all) - cash)}.</div>
          </Card>
        </div>
        <Card delay={0.14} style={{ marginTop: 20 }}>
          <h3>Payments on this day</h3>
          {!list && <div className="muted small">Loading…</div>}
          {list && all.length === 0 && <div className="muted small">No payments on this day.</div>}
          {all.length > 0 && (
            <table className="tbl slip-list">
              <thead><tr><th>Time</th><th>Patient</th><th>Mode</th><th className="right">Amount</th></tr></thead>
              <tbody>
                {all.map((p) => (
                  <tr key={p.payId || p.at}><td className="small">{fmtTime(p.at)}</td><td>{p.name}<span className="pid"> {p.patientId}</span></td><td className="small">{p.mode}</td><td className="right"><b>{inr(p.amount)}</b></td></tr>
                ))}
                <tr className="slip-sum"><td colSpan={3}><b>Total</b></td><td className="right"><b>{inr(sumBy(all))}</b></td></tr>
              </tbody>
            </table>
          )}
          <div className="slip-sign print-only-block">Checked by: ____________________ &nbsp;&nbsp; Signature: ____________________</div>
        </Card>
      </div>
    </>
  );
}

