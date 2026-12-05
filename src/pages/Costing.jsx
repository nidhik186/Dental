import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, CountUp, Icon, Modal, TiltCard, useToast } from '../components/ui.jsx';
import { addCost, deleteCost, getCosts, getPatients, today, updateCost } from '../data/store.js';

// One page, two uses: /material-costing and /lab-costing.
const TEXT = {
  material: {
    title: 'Material costing',
    nameLabel: 'Product name',
    namePlaceholder: 'e.g. Composite resin kit',
    empty: 'No materials added yet.',
  },
  lab: {
    title: 'Lab costing',
    nameLabel: 'Work sent to lab',
    namePlaceholder: 'e.g. Zirconia crown – finishing',
    empty: 'No lab work added yet.',
  },
};

export const LAB_STATUS = ['Sent', 'Received', 'Fitted'];
const nextStatus = (s) => LAB_STATUS[(LAB_STATUS.indexOf(s || 'Sent') + 1) % LAB_STATUS.length];
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const labOverdue = (c) => Boolean(c.due && (c.status || 'Sent') === 'Sent' && c.due < today());

// Status pill that moves Sent → Received → Fitted when clicked.
export function LabStatus({ c, onChange }) {
  const late = labOverdue(c);
  const cls = c.status === 'Fitted' ? 'b-done' : c.status === 'Received' ? 'b-chair' : late ? 'b-noshow' : 'b-wait';
  return (
    <button type="button" className={'badge lab-status ' + cls} title="Click to change status (Sent → Received → Fitted)" onClick={() => onChange(nextStatus(c.status))}>
      {late ? 'Overdue' : c.status || 'Sent'}
    </button>
  );
}

// Form for one lab job. `patient` fixes the patient (used on the patient profile).
export function LabWorkModal({ open, onClose, onSaved, patient, patients = [] }) {
  const toast = useToast();
  const empty = () => ({ name: '', price: '', lab: '', ref: '', tooth: '', date: today(), due: '', patientId: patient?.id || '', patientName: patient?.name || '' });
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(empty());
  }, [open]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save() {
    if (!f.name.trim()) return toast('Enter the work sent to the lab');
    if (f.price === '' || !(Number(f.price) >= 0)) return toast('Enter a price');
    setBusy(true);
    try {
      const c = await addCost('lab', { ...f, price: Number(f.price), status: 'Sent' });
      toast(`Lab work added${c.ref ? ' · ref ' + c.ref : ''}`);
      onSaved?.(c);
      onClose();
    } catch {
      // the error toast comes from the data layer
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={patient ? `Send to lab · ${patient.name}` : 'Add lab work'}>
      <div className="grid" style={{ gap: 12, marginTop: 10 }}>
        {!patient && (
          <div className="field">
            <label htmlFor="lw-patient">Patient</label>
            <input
              id="lw-patient"
              className="input"
              list="lw-patients"
              value={f.patientName}
              onChange={(e) => {
                const v = e.target.value;
                const p = patients.find((x) => x.name === v);
                setF({ ...f, patientName: v, patientId: p ? p.id : '' });
              }}
              placeholder="Type to search patients"
              autoComplete="off"
            />
            <datalist id="lw-patients">
              {patients.map((p) => <option key={p.id} value={p.name}>{p.id} · {p.phone}</option>)}
            </datalist>
            {f.patientName && !f.patientId && <span className="small muted">Not linked yet: pick the name from the list to link it to the patient’s record.</span>}
            {f.patientId && <span className="small" style={{ color: 'var(--brand)', fontWeight: 600 }}>✓ Linked to {f.patientId}</span>}
          </div>
        )}
        <div className="field">
          <label htmlFor="lw-name">Work sent to lab *</label>
          <input spellCheck autoCorrect="on" autoCapitalize="sentences" id="lw-name" className="input" value={f.name} onChange={set('name')} placeholder="e.g. Zirconia crown, PFM bridge 3 units" maxLength={200} autoFocus={Boolean(patient)} />
        </div>
        <div className="row">
          <div className="field" style={{ flex: 1.4 }}>
            <label htmlFor="lw-lab">Lab name</label>
            <input id="lw-lab" className="input" value={f.lab} onChange={set('lab')} placeholder="e.g. Smile Dental Lab" maxLength={120} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="lw-ref">Lab ref no.</label>
            <input id="lw-ref" className="input" value={f.ref} onChange={set('ref')} placeholder="e.g. SDL-2231" maxLength={80} />
          </div>
        </div>
        <div className="row">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="lw-tooth">Tooth</label>
            <input id="lw-tooth" className="input" value={f.tooth} onChange={set('tooth')} placeholder="e.g. 36 or 24–27" maxLength={40} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="lw-price">Price (₹) *</label>
            <input id="lw-price" className="input" type="number" min="0" inputMode="decimal" value={f.price} onChange={set('price')} placeholder="0" />
          </div>
        </div>
        <div className="row">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="lw-date">Sent on</label>
            <input id="lw-date" className="input" type="date" value={f.date} onChange={set('date')} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="lw-due">Due back</label>
            <input id="lw-due" className="input" type="date" min={f.date} value={f.due} onChange={set('due')} />
          </div>
        </div>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save lab work'}</button>
      </div>
    </Modal>
  );
}

// Lab jobs table, used on the Lab costing page and the patient profile.
export function LabTable({ list, onStatus, onDelete, showPatient }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className={'tbl tbl-stack lab-tbl' + (showPatient ? ' with-patient' : '')}>
        <thead>
          <tr>
            <th>Sent</th>
            {showPatient && <th>Patient</th>}
            <th>Work</th>
            <th>Lab · ref</th>
            <th>Due</th>
            <th>Status</th>
            <th className="right">Price</th>
            {onDelete && <th style={{ width: 44 }} />}
          </tr>
        </thead>
        <tbody>
          <AnimatePresence initial={false}>
            {list.map((c) => (
              <motion.tr key={c.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <td className="muted small c-date" style={{ whiteSpace: 'nowrap' }}>{fmtDate(c.date)}</td>
                {showPatient && (
                  <td className="c-pat">
                    {c.patientId ? <Link className="link" to={'/patients/' + c.patientId}>{c.patientName || c.patientId}</Link> : <span className="muted small">{c.patientName || 'No patient'}</span>}
                  </td>
                )}
                <td className="c-name">
                  <span className="pname">{c.name}</span>
                  {c.tooth && <span className="muted small"> · tooth {c.tooth}</span>}
                </td>
                <td className="c-lab small">
                  {c.lab || <span className="muted">Lab not set</span>}
                  {c.ref && <div className="lab-ref">Ref {c.ref}</div>}
                </td>
                <td className={'small c-due ' + (labOverdue(c) ? 'red' : 'muted')} style={{ whiteSpace: 'nowrap' }}>{c.due ? 'Due ' + fmtDate(c.due) : ''}</td>
                <td className="c-status"><LabStatus c={c} onChange={(s) => onStatus(c, s)} /></td>
                <td className="right c-amt" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{inr(c.price)}</td>
                {onDelete && (
                  <td className="c-del">
                    <button className="icon-btn" onClick={() => onDelete(c)} aria-label={`Delete ${c.name}`} title="Delete">
                      <Icon name="x" size={16} />
                    </button>
                  </td>
                )}
              </motion.tr>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}

export default function Costing({ type }) {
  const t = TEXT[type];
  const toast = useToast();
  const isLab = type === 'lab';
  const [list, setList] = useState(null);
  const [patients, setPatients] = useState([]);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [filter, setFilter] = useState('All');
  const nameRef = useRef(null);

  useEffect(() => {
    setList(null);
    setFilter('All');
    getCosts(type).then(setList).catch(() => setList([]));
    if (type === 'lab') getPatients().then(setPatients).catch(() => {});
  }, [type]);

  const month = today().slice(0, 7);
  const totals = useMemo(() => {
    const all = list || [];
    return {
      all: all.reduce((s, c) => s + Number(c.price || 0), 0),
      month: all.filter((c) => (c.date || '').startsWith(month)).reduce((s, c) => s + Number(c.price || 0), 0),
      monthCount: all.filter((c) => (c.date || '').startsWith(month)).length,
      atLab: all.filter((c) => (c.status || 'Sent') === 'Sent').length,
      overdue: all.filter(labOverdue).length,
    };
  }, [list, month]);

  const shown = (list || []).filter((c) =>
    !isLab || filter === 'All' ? true : filter === 'Overdue' ? labOverdue(c) : (c.status || 'Sent') === filter
  );

  async function submit(e) {
    e.preventDefault();
    const e2 = {};
    if (!name.trim()) e2.name = 'Enter a name';
    if (price === '' || !(Number(price) >= 0)) e2.price = 'Enter a price';
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    try {
      const c = await addCost(type, { name, price: Number(price) });
      setList((l) => [c, ...(l || [])]);
      setName('');
      setPrice('');
      toast(`${c.name} added`);
      nameRef.current?.focus();
    } catch {
      // the error toast comes from the data layer
    } finally {
      setBusy(false);
    }
  }

  async function remove(c) {
    if (!confirm(`Delete "${c.name}" (${inr(c.price)})?`)) return;
    try {
      await deleteCost(type, c.id);
      setList((l) => l.filter((x) => x.id !== c.id));
    } catch {}
  }

  async function setStatus(c, status) {
    try {
      await updateCost('lab', c.id, { status });
      setList((l) => l.map((x) => (x.id === c.id ? { ...x, status } : x)));
      toast(`${c.name}: ${status}`);
    } catch {}
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="date">{list ? `${list.length} entries` : 'Loading…'}</div>
          <h1>{t.title}</h1>
        </div>
        {isLab && (
          <motion.button className="btn btn-primary" style={{ height: 44 }} whileHover={{ y: -2 }} onClick={() => setLabOpen(true)}>
            <Icon name="plus" size={16} /> Add lab work
          </motion.button>
        )}
      </div>

      <div className="grid cost-kpis">
        <TiltCard className="kpi" delay={0.05}>
          <div className="glow" style={{ background: '#14a39c' }} />
          <div className="label">Spent this month</div>
          <div className="value"><CountUp value={Math.round(totals.month)} prefix="₹" /></div>
          <div className="sub">{totals.monthCount} entries</div>
        </TiltCard>
        {isLab ? (
          <TiltCard className="kpi" delay={0.12}>
            <div className="glow" style={{ background: '#d0901f' }} />
            <div className="label">Waiting at lab</div>
            <div className="value"><CountUp value={totals.atLab} /></div>
            <div className="sub">{totals.overdue ? <span className="red">{totals.overdue} overdue</span> : 'None overdue'}</div>
          </TiltCard>
        ) : (
          <TiltCard className="kpi" delay={0.12}>
            <div className="glow" style={{ background: '#0e6e6b' }} />
            <div className="label">All time</div>
            <div className="value"><CountUp value={Math.round(totals.all)} prefix="₹" /></div>
            <div className="sub">{(list || []).length} entries</div>
          </TiltCard>
        )}
      </div>

      {!isLab && (
        <Card delay={0.15} style={{ marginTop: 20 }}>
          <h3>Add material</h3>
          <form className="cost-form" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="cost-name">{t.nameLabel} *</label>
              <input
                id="cost-name"
                ref={nameRef}
                className={'input' + (err.name ? ' err' : '')}
                value={name}
                onChange={(e) => { setName(e.target.value); setErr((x) => ({ ...x, name: undefined })); }}
                placeholder={t.namePlaceholder}
                maxLength={200}
              />
              {err.name && <span className="small red">{err.name}</span>}
            </div>
            <div className="field">
              <label htmlFor="cost-price">Price (₹) *</label>
              <input
                id="cost-price"
                className={'input' + (err.price ? ' err' : '')}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => { setPrice(e.target.value); setErr((x) => ({ ...x, price: undefined })); }}
                placeholder="0"
              />
              {err.price && <span className="small red">{err.price}</span>}
            </div>
            <motion.button className="btn btn-primary cost-add" whileTap={{ scale: 0.97 }} disabled={busy}>
              <Icon name="plus" size={16} /> {busy ? 'Adding…' : 'Add'}
            </motion.button>
          </form>
        </Card>
      )}

      <Card delay={0.2} style={{ marginTop: 20 }}>
        <div className="row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>{isLab ? 'Lab work' : 'Entries'}</h3>
          {isLab && (
            <div className="tabs">
              {['All', 'Sent', 'Overdue', 'Received', 'Fitted'].map((k) => (
                <button key={k} className={'tab' + (filter === k ? ' active' : '')} onClick={() => setFilter(k)}>
                  {filter === k && <motion.div layoutId="labfilter" className="tab-bg" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
                  <span>{k}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {list && shown.length === 0 && <div className="muted" style={{ padding: '18px 0' }}>{list.length ? 'Nothing in this filter.' : t.empty}</div>}
        {shown.length > 0 && !isLab && (
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl tbl-stack cost-tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>{t.nameLabel}</th>
                  <th className="right">Price</th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {shown.map((c) => (
                    <motion.tr key={c.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                      <td className="muted small c-date" style={{ whiteSpace: 'nowrap' }}>{fmtDate(c.date)}</td>
                      <td className="pname c-name">{c.name}</td>
                      <td className="right c-amt" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{inr(c.price)}</td>
                      <td className="c-del">
                        <button className="icon-btn" onClick={() => remove(c)} aria-label={`Delete ${c.name}`} title="Delete">
                          <Icon name="x" size={16} />
                        </button>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        )}
        {shown.length > 0 && isLab && <LabTable list={shown} onStatus={setStatus} onDelete={remove} showPatient />}
      </Card>

      {isLab && <LabWorkModal open={labOpen} onClose={() => setLabOpen(false)} patients={patients} onSaved={(c) => setList((l) => [c, ...(l || [])])} />}
    </>
  );
}
