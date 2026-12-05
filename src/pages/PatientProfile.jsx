import { Fragment, useEffect, useRef, useState } from 'react';
import { DOCTOR, INVOICE_ITEMS } from '../config.js';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Card, CountUp, Icon, Modal, useToast } from '../components/ui.jsx';
import { bridgeLabel, bridgeOf, ChartEditor, chartTypeFor, findingLabel, marksOf } from '../components/ToothChart.jsx';
import { addPayment, age, balance, createAppointment, deleteFile, getCosts, getInvoices, getPatient, getPatients, getPayments, estimateTotal, inr, initials, planTotal, saveInvoice, today, updateCost, updatePatient, uploadFiles } from '../data/store.js';
import { BookModal, PatientSearch } from './Dashboard.jsx';
import { LabTable, LabWorkModal } from './Costing.jsx';

const TABS = ['Overview', 'Dental chart', 'Treatment done', 'Visits', 'X-rays & files', 'Billing'];
const STATUS_CYCLE = ['Planned', 'In progress', 'Done'];
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

function DentalChartCard({ p, selected, setSelected, onUpdate, delay }) {
  // Saved choice, otherwise picked from the patient's age.
  const chartType = p.chartType || chartTypeFor(p.dob);
  const code = marksOf(p.chart?.[selected]);
  const bridge = bridgeOf(p.bridges, selected);
  const implant = code.includes('I') ? p.implants?.[selected] : null;
  const note = p.toothNotes?.[selected] || (code.length ? `${findingLabel(code)} noted on examination.` : 'No findings on this tooth.');
  const history = (p.plan || []).filter((x) => String(x.tooth) === String(selected));
  return (
    <Card delay={delay}>
      <h3>Dental chart</h3>
      <ChartEditor
        data={p}
        onChange={onUpdate}
        type={chartType}
        autoType={p.dob ? chartTypeFor(p.dob) : null}
        onType={(v) => onUpdate({ chartType: v })}
        selected={selected}
        onSelect={setSelected}
        labels={false}
      />
      <AnimatePresence mode="wait">
        {selected && (
          <motion.div key={selected} className="tooth-detail" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
            <motion.div className="num" initial={{ rotateY: 90 }} animate={{ rotateY: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 14 }}>
              {selected}
            </motion.div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>Tooth {selected} · {findingLabel(code)}</b>
              <div style={{ fontSize: 14, color: 'var(--ink-2)', marginTop: 2 }}>{note}</div>
              {bridge && <div className="small" style={{ marginTop: 4 }}>Part of bridge <b>{bridgeLabel(bridge)}</b></div>}
              {implant && (implant.system || implant.size || implant.stage) && (
                <div className="small" style={{ marginTop: 4 }}>
                  Implant: {[implant.system, implant.size && implant.size + ' mm', implant.stage, implant.placed && 'placed ' + fmtDate(implant.placed)].filter(Boolean).join(' · ')}
                </div>
              )}
              {history.length > 0 && (
                <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {history.map((h, i) => (
                    <span key={i} className="small">{h.procedure} <Badge>{h.status}</Badge></span>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

// Doctor's notes: a dated list (patient.doctorNotes). The note typed on the
// New patient form (patient.notes) is shown as the first, "Examination", entry.
function NotesCard({ p, onUpdate, delay }) {
  const nav = useNavigate();
  const toast = useToast();
  const [modal, setModal] = useState(null); // { key, date, text } ; key null = new note
  const [busy, setBusy] = useState(false);
  const entries = [
    ...(p.doctorNotes || []).map((n) => ({ ...n, key: n.id })),
    ...(p.notes ? [{ key: 'exam', date: p.since || '', text: p.notes, doctor: DOCTOR, exam: true }] : []),
  ].sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
  const details = [
    ['Chief complaint', p.dental?.complaint],
    ['Gums & soft tissue', p.gums],
    ['Oral hygiene', p.hygiene],
    ['Pain level', p.dental?.pain ? `${p.dental.pain} / 10` : ''],
    ['Last dental visit', p.dental?.lastVisit],
    ['Previous treatments', (p.dental?.history || []).join(', ')],
  ].filter(([, v]) => v);

  async function save() {
    const text = (modal.text || '').trim();
    if (!text) return toast('Write the note first');
    setBusy(true);
    try {
      if (modal.key === 'exam') await onUpdate({ notes: text });
      else if (modal.key) await onUpdate({ doctorNotes: (p.doctorNotes || []).map((n) => (n.id === modal.key ? { ...n, date: modal.date, text } : n)) });
      else await onUpdate({ doctorNotes: [{ id: 'N' + Date.now().toString(36), date: modal.date || today(), text, doctor: DOCTOR }, ...(p.doctorNotes || [])] });
      toast(modal.key ? 'Note updated' : 'Note added');
      setModal(null);
    } finally {
      setBusy(false);
    }
  }
  async function remove(e) {
    if (!confirm(`Delete this note from ${fmtDate(e.date) || 'the examination'}?`)) return;
    if (e.exam) await onUpdate({ notes: '' });
    else await onUpdate({ doctorNotes: (p.doctorNotes || []).filter((n) => n.id !== e.key) });
    toast('Note deleted');
  }

  return (
    <Card delay={delay}>
      <div className="row between" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Doctor’s notes</h3>
        <button className="btn" onClick={() => setModal({ key: null, date: today(), text: '' })}><Icon name="plus" size={15} /> Add note</button>
      </div>
      {entries.length === 0 && <div className="muted small" style={{ padding: '8px 0' }}>No notes yet.</div>}
      {entries.length > 0 && (
        <div className="table-scroll">
          <table className="tbl tbl-stack notes-tbl">
            <thead>
              <tr><th>Date</th><th>Note</th><th style={{ width: 110 }} /></tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.key}>
                  <td className="muted small c-date" style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                    {fmtDate(e.date) || '—'}
                    {e.exam && <div><span className="note-tag">Examination</span></div>}
                  </td>
                  <td className="c-note">{e.text}</td>
                  <td className="c-act" style={{ verticalAlign: 'top' }}>
                    <div className="tl-actions" style={{ justifyContent: 'flex-end' }}>
                      <button type="button" onClick={() => setModal({ key: e.key, date: e.date || today(), text: e.text })}>Edit</button>
                      <button type="button" className="danger" onClick={() => remove(e)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {details.length > 0 && (
        <div className="exam-details">
          <div className="row between" style={{ marginBottom: 6 }}>
            <b className="small">Examination findings</b>
            <button className="link" onClick={() => nav('/patients/' + encodeURIComponent(p.id) + '/edit')}>Edit</button>
          </div>
          <dl className="kv">
            {details.map(([k, v]) => (
              <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>
            ))}
          </dl>
        </div>
      )}

      <Modal open={Boolean(modal)} onClose={() => !busy && setModal(null)} title={modal?.key ? 'Edit note' : 'Add note'}>
        {modal && (
          <div className="grid" style={{ gap: 12, marginTop: 10 }}>
            {modal.key !== 'exam' && (
              <div className="field" style={{ maxWidth: 200 }}>
                <label htmlFor="note-date">Date</label>
                <input id="note-date" type="date" className="input" value={modal.date} max={today()} onChange={(e) => setModal({ ...modal, date: e.target.value })} />
              </div>
            )}
            <div className="field">
              <label htmlFor="note-text">Note</label>
              <textarea id="note-text" className="input notes-input" value={modal.text} onChange={(e) => setModal({ ...modal, text: e.target.value })} placeholder="Diagnosis, advice, observations…" autoFocus />
            </div>
            <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : modal.key ? 'Save note' : 'Add note'}</button>
          </div>
        )}
      </Modal>
    </Card>
  );
}

// Work sent to labs for this patient (shared with the Lab costing page).
function LabCard({ p, delay }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    getCosts('lab', p.id).then(setList).catch(() => setList([]));
  }, [p.id]);
  async function setStatus(c, status) {
    try {
      await updateCost('lab', c.id, { status });
      setList((l) => l.map((x) => (x.id === c.id ? { ...x, status } : x)));
      toast(`${c.name}: ${status}`);
    } catch {}
  }
  return (
    <Card delay={delay}>
      <div className="row between" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Lab work</h3>
        <button className="btn" onClick={() => setOpen(true)}><Icon name="plus" size={15} /> Send to lab</button>
      </div>
      {list && list.length === 0 && <div className="muted small" style={{ padding: '8px 0' }}>Nothing sent to a lab for this patient yet.</div>}
      {list && list.length > 0 && <LabTable list={list} onStatus={setStatus} />}
      <LabWorkModal open={open} onClose={() => setOpen(false)} patient={p} onSaved={(c) => setList((l) => [c, ...(l || [])])} />
    </Card>
  );
}

function PlanCard({ p, onUpdate, delay, onAdd }) {
  const done = planTotal(p);
  const estimate = estimateTotal(p);
  async function removeRow(i) {
    const x = p.plan[i];
    if (!confirm(`Remove “${x.procedure}”${x.tooth && x.tooth !== 'All' ? ' (tooth ' + x.tooth + ')' : ''} from the list?`)) return;
    onUpdate({ plan: p.plan.filter((_, j) => j !== i) });
  }
  return (
    <Card delay={delay}>
      <div className="row between" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>Treatment done</h3>
        <button className="btn" onClick={onAdd}><Icon name="plus" size={15} /> Add procedure</button>
      </div>
      <div className="table-scroll">
        <table className="tbl tbl-stack plan-tbl">
          <thead>
            <tr><th>Date</th><th>Tooth</th><th>Procedure</th><th>Status</th><th className="right">Cost</th><th style={{ width: 36 }} /></tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {(p.plan || []).map((x, i) => (
                <motion.tr key={i + x.procedure} className={x.status === 'Planned' ? 'is-planned' : ''} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0, transition: { delay: delay + i * 0.05 } }}>
                  <td className={'plan-date c-date' + (x.date ? '' : ' empty')}>
                    {!x.date && <span className="plan-date-hint">Add date</span>}
                    <input
                      type="date"
                      value={x.date || ''}
                      max={today()}
                      onChange={(e) => {
                        const plan = [...p.plan];
                        plan[i] = { ...x, date: e.target.value };
                        onUpdate({ plan });
                      }}
                      aria-label={`Date for ${x.procedure}`}
                      title="Change date"
                    />
                    <span className="print-only">{fmtDate(x.date)}</span>
                  </td>
                  <td className="time c-tooth"><span className="m-only muted small">Tooth </span>{x.tooth}</td>
                  <td className="c-proc">
                    {x.procedure}
                    {x.sub && <div className="pid">{x.sub}</div>}
                  </td>
                  <td className="c-status">
                    <button
                      title="Click to change status"
                      style={{ border: 0, background: 'none', padding: 0 }}
                      onClick={() => {
                        const plan = [...p.plan];
                        const status = STATUS_CYCLE[(STATUS_CYCLE.indexOf(x.status) + 1) % 3];
                        plan[i] = { ...x, status, date: x.date || (status === 'Done' ? today() : '') };
                        onUpdate({ plan });
                      }}
                    >
                      <Badge>{x.status}</Badge>
                    </button>
                  </td>
                  <td className="right c-cost" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {inr(x.cost)}
                    {x.status === 'Planned' && <div className="est-tag">estimate</div>}
                  </td>
                  <td className="c-del">
                    <button className="icon-btn" onClick={() => removeRow(i)} aria-label={`Remove ${x.procedure}`} title="Remove">
                      <Icon name="x" size={15} />
                    </button>
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
        {!p.plan?.length && <div className="muted small" style={{ padding: 12 }}>No procedures added yet.</div>}
      </div>
      {p.plan?.length > 0 && (
        <div className="plan-totals">
          <div><span className="muted small">Treatment cost (in bill)</span><b>{inr(done)}</b></div>
          {estimate > 0 && <div className="planned"><span className="muted small">Planned estimate (not in bill)</span><b>{inr(estimate)}</b></div>}
          <div className="muted small plan-tip">Click a status to change it. Planned items count towards the bill once they’re In progress or Done.</div>
        </div>
      )}
    </Card>
  );
}

function VisitsCard({ p, delay, onUpdate, onAdd }) {
  const toast = useToast();
  const [editing, setEditing] = useState(null); // index of the visit being edited
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const visits = p.visits || [];
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const open = (i) => {
    setForm({ date: visits[i].date || today(), doctor: visits[i].doctor || DOCTOR, title: visits[i].title || '', text: visits[i].text || '' });
    setEditing(i);
  };
  // Newest visit first, wherever the edited one ends up.
  const sorted = (list) => [...list].sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
  async function save() {
    if (!form.title.trim()) return toast('Enter what was done');
    setBusy(true);
    try {
      const next = visits.map((v, i) => (i === editing ? { ...v, ...form, title: form.title.trim(), text: form.text.trim() } : v));
      await onUpdate({ visits: sorted(next) });
      toast('Visit updated');
      setEditing(null);
    } finally {
      setBusy(false);
    }
  }
  async function remove(i) {
    if (!confirm(`Delete the visit “${visits[i].title}” on ${fmtDate(visits[i].date)}?`)) return;
    await onUpdate({ visits: visits.filter((_, j) => j !== i) });
    toast('Visit deleted');
  }
  return (
    <Card delay={delay}>
      <div className="row between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Visit history</h3>
        {onAdd && <button className="btn" onClick={onAdd}><Icon name="plus" size={15} /> Add visit note</button>}
      </div>
      {!visits.length && <div className="muted small">No visits yet.</div>}
      <div className="timeline">
        {visits.map((v, i) => (
          <motion.div className="tl-item" key={i + (v.date || '') + (v.title || '')} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(delay + 0.1 + i * 0.08, 0.7) }}>
            <span className="tl-dot" />
            <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
              <div className="meta">{fmtDate(v.date)} · {v.doctor}</div>
              <div className="tl-actions">
                <button type="button" onClick={() => open(i)} aria-label={`Edit visit ${v.title}`}>Edit</button>
                <button type="button" className="danger" onClick={() => remove(i)} aria-label={`Delete visit ${v.title}`}>Delete</button>
              </div>
            </div>
            <b>{v.title}</b>
            {v.text && <p>{v.text}</p>}
          </motion.div>
        ))}
      </div>

      <Modal open={editing !== null} onClose={() => !busy && setEditing(null)} title="Edit visit">
        <div className="grid" style={{ gap: 12, marginTop: 10 }}>
          <div className="row">
            <div className="field" style={{ flex: 1 }}><label htmlFor="v-date">Date</label><input id="v-date" type="date" className="input" value={form.date || ''} max={today()} onChange={set('date')} /></div>
            <div className="field" style={{ flex: 1.3 }}><label htmlFor="v-doc">Doctor</label><input id="v-doc" className="input" value={form.doctor || ''} onChange={set('doctor')} /></div>
          </div>
          <div className="field"><label htmlFor="v-title">What was done</label><input id="v-title" className="input" value={form.title || ''} onChange={set('title')} placeholder="e.g. RCT sitting 3 on tooth 46" /></div>
          <div className="field"><label htmlFor="v-text">Notes</label><textarea id="v-text" className="input" value={form.text || ''} onChange={set('text')} style={{ minHeight: 110 }} /></div>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save visit'}</button>
        </div>
      </Modal>
    </Card>
  );
}

const FILE_TYPES = ['Case paper', 'X-ray', 'Report', 'Photo', 'Other'];
const fileLabel = (x) => x.category || (x.kind === 'opg' ? 'OPG' : x.kind === 'iopa' ? 'IOPA' : /pdf/.test(x.type || '') ? 'PDF' : 'File');

function FilesCard({ p, setP, delay }) {
  const input = useRef();
  const camera = useRef();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState('Case paper');
  const [show, setShow] = useState('All');
  async function add(list) {
    const files = [...list];
    if (!files.length) return;
    setBusy(true);
    try {
      setP(await uploadFiles(p.id, files, type));
      toast(`${files.length > 1 ? files.length + ' files' : files[0].name.length > 30 ? 'File' : files[0].name} added as ${type}`);
    } catch {}
    setBusy(false);
  }
  async function remove(x) {
    if (!confirm(`Delete "${x.name}"? This cannot be undone.`)) return;
    try {
      setP(await deleteFile(p.id, x.fileId));
      toast('File deleted');
    } catch {}
  }
  const all = p.files || [];
  const present = FILE_TYPES.filter((t) => all.some((x) => x.category === t));
  const shown = show === 'All' ? all : all.filter((x) => (x.category || 'Other') === show);
  return (
    <Card delay={delay}>
      <div className="row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>X-rays & files</h3>
        <span className="muted small">{all.length} file{all.length === 1 ? '' : 's'}</span>
      </div>

      <div className="file-add">
        <div className="file-type" role="radiogroup" aria-label="What are you adding?">
          {FILE_TYPES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={type === t} className={'file-type-btn' + (type === t ? ' on' : '')} onClick={() => setType(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="file-actions">
          <button className="btn btn-primary" disabled={busy} onClick={() => camera.current.click()}>
            <CameraIcon /> {busy ? 'Uploading…' : 'Take photo'}
          </button>
          <button className="btn" disabled={busy} onClick={() => input.current.click()}>
            <Icon name="upload" size={16} /> Upload file
          </button>
        </div>
        <div className="muted small">Adding as <b>{type}</b>. Photos are resized automatically so they upload quickly.</div>
        {/* capture="environment" opens the back camera on phones; on computers it just opens a file picker. */}
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept="image/*,.pdf,.dcm"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {present.length > 1 && (
        <div className="file-filter">
          {['All', ...present].map((t) => (
            <button key={t} type="button" className={'file-chip-btn' + (show === t ? ' on' : '')} onClick={() => setShow(t)}>{t}</button>
          ))}
        </div>
      )}

      {all.length === 0 && <div className="muted small" style={{ padding: '6px 0 2px' }}>No files yet. Take a photo of the case paper or upload an X-ray.</div>}
      <div className="grid file-grid">
        {shown.map((x, i) => (
          <motion.div key={x.fileId || x.name + i} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(delay + i * 0.05, 0.6) }} whileHover={{ y: -3 }}>
            <a href={x.url || undefined} target="_blank" rel="noreferrer" style={{ display: 'block', cursor: x.url ? 'pointer' : 'default', position: 'relative' }}>
              {x.url && /^image\//.test(x.type || '') ? (
                <div className="xray" style={{ background: `#13262c url("${x.url}") center/cover` }} />
              ) : (
                <div className="xray">{/pdf/.test(x.type || '') ? 'PDF' : fileLabel(x)}</div>
              )}
              <span className="file-badge">{fileLabel(x)}</span>
            </a>
            <div className="row between" style={{ gap: 6, marginTop: 6 }}>
              <div style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={x.name}>{x.name}</div>
              {x.fileId && (
                <button aria-label={'Delete ' + x.name} onClick={() => remove(x)} style={{ border: 0, background: 'none', padding: 0, color: 'var(--ink-3)', cursor: 'pointer' }}>
                  <Icon name="x" size={13} />
                </button>
              )}
            </div>
            <div className="muted small">{fmtDate(x.date)}</div>
          </motion.div>
        ))}
      </div>
      {p.consents?.examination && (
        <div className="row" style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px', marginTop: 12, fontSize: 14, fontWeight: 600 }}>
          <Icon name="file" size={16} /> Signed consent form (PDF)
        </div>
      )}
    </Card>
  );
}

function CameraIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function BillingCard({ p, delay, onPay, invoiceKey }) {
  const nav = useNavigate();
  const [history, setHistory] = useState([]);
  const [invoices, setInvoices] = useState([]);
  useEffect(() => {
    getPayments(p.id).then(setHistory).catch(() => {});
    getInvoices(p.id).then(setInvoices).catch(() => {});
  }, [p.id, p.paid, invoiceKey]);
  const total = planTotal(p);
  const estimate = estimateTotal(p);
  const plannedCount = (p.plan || []).filter((x) => x.status === 'Planned').length;
  const bal = balance(p);
  const pct = total ? Math.min(1, (p.paid || 0) / total) : 0;
  return (
    <Card delay={delay}>
      <h3>Billing</h3>
      <div className="row between">
        <div><div className="muted small">Treatment cost</div><b style={{ fontSize: 18 }}><CountUp value={total} prefix="₹" /></b></div>
        <div><div className="muted small">Paid</div><b style={{ fontSize: 18, color: 'var(--brand)' }}><CountUp value={p.paid || 0} prefix="₹" /></b></div>
        {bal >= 0 ? (
          <div><div className="muted small">Balance due</div><b style={{ fontSize: 18, color: bal > 0 ? 'var(--red)' : 'var(--ink)' }}><CountUp value={bal} prefix="₹" /></b></div>
        ) : (
          <div><div className="muted small">Advance</div><b style={{ fontSize: 18, color: 'var(--brand)' }}><CountUp value={-bal} prefix="₹" /></b></div>
        )}
      </div>
      {estimate > 0 && (
        <div className="estimate-note">
          Planned (estimate, not due yet): <b>{inr(estimate)}</b> · {plannedCount} item{plannedCount === 1 ? '' : 's'}
        </div>
      )}
      <div className="progress">
        <motion.div initial={{ width: 0 }} animate={{ width: pct * 100 + '%' }} transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.3 }} />
      </div>
      <button className="btn" style={{ width: '100%' }} onClick={onPay}>Record payment</button>
      {history.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="muted small" style={{ marginBottom: 6 }}>Payments</div>
          {history.slice(0, 5).map((x, i) => (
            <div key={i} className="row between" style={{ fontSize: 14, padding: '6px 0', borderTop: '1px solid var(--line)' }}>
              <span>{new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · {x.mode}</span>
              <b>{inr(x.amount)}</b>
            </div>
          ))}
        </div>
      )}
      {invoices.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="muted small" style={{ marginBottom: 6 }}>Invoices</div>
          {invoices.slice(0, 5).map((x) => (
            <button key={x.id} className="inv-link" onClick={() => nav('/invoices/' + x.id)}>
              <span>Srl. No. {x.no} · {x.date.split('-').reverse().join('/')}</span>
              <b>{inr(x.total)}</b>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function PatientProfile() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [p, setP] = useState(null);
  const [all, setAll] = useState([]);
  const [tab, setTab] = useState('Overview');
  const [selected, setSelected] = useState(null);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [missing, setMissing] = useState(false);
  const [invoiceKey, setInvoiceKey] = useState(0);
  const [madeInvoice, setMadeInvoice] = useState(null);

  useEffect(() => {
    getPatient(id).then((x) => {
      if (!x) return setMissing(true);
      setP(x);
      const first = Object.keys(x.chart || {}).find((t) => marksOf(x.chart[t]).includes('R')) || Object.keys(x.chart || {})[0];
      setSelected(first ? Number(first) : null);
    });
    getPatients().then(setAll);
  }, [id]);

  async function update(patch) {
    try {
      setP(await updatePatient(id, patch));
    } catch {}
  }

  if (missing)
    return (
      <div className="empty-hero">
        <h2>Patient not found</h2>
        <Link to="/patients" className="link">Back to patients</Link>
      </div>
    );
  if (!p) return <div className="muted" style={{ padding: 40 }}>Loading…</div>;

  const alerts = [
    ...(p.medical?.allergies ? ['Allergy: ' + p.medical.allergies] : []),
    ...(p.medical?.conditions || []).map((c) => (c === 'Diabetes' && /metformin/i.test(p.medical.medications) ? 'Diabetes (on Metformin)' : c)),
  ];

  const open = (name, init = {}) => {
    setForm(init);
    setModal(name);
  };
  const openPay = () =>
    open('pay', { amount: '', mode: 'UPI', invoice: true, item: INVOICE_ITEMS[0], detail: '', title: p.gender === 'Female' ? 'Mrs.' : 'Mr.' });

  // Records the payment and, if ticked, creates an invoice for it.
  async function savePayment() {
    const amt = Number(form.amount);
    if (!(amt > 0)) return toast('Enter an amount');
    try {
      setP(await addPayment(p.id, amt, form.mode));
    } catch {
      return;
    }
    if (!form.invoice) {
      toast(`${inr(amt)} received via ${form.mode}`);
      return setModal(null);
    }
    try {
      const inv = await saveInvoice({
        date: today(),
        title: form.title,
        name: p.name,
        patientId: p.id,
        items: INVOICE_ITEMS.map((d) => ({ description: d, detail: d === form.item ? form.detail.trim() : '', amount: d === form.item ? amt : '' })),
      });
      setInvoiceKey((k) => k + 1);
      setMadeInvoice(inv);
      setModal('paid');
    } catch {
      toast(`${inr(amt)} saved, but the invoice could not be created. Make it from the Invoices tab.`);
      setModal(null);
    }
  }
  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const show = (t) => tab === 'Overview' || tab === t;

  return (
    <>
      <div className="row between prof-top" style={{ marginBottom: 18, flexWrap: 'wrap' }}>
        <Link to="/patients" className="link small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Icon name="arrowLeft" size={14} /> All patients
        </Link>
        <PatientSearch patients={all} placeholder="Search by name, phone or ID" />
      </div>

      {/* Header */}
      <Card delay={0} style={{ marginBottom: 20, paddingBottom: 0 }}>
        <div className="row between" style={{ flexWrap: 'wrap', gap: 16 }}>
          <div className="prof-head">
            <motion.div className="avatar" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 14, delay: 0.1 }}>
              {initials(p.name)}
            </motion.div>
            <div>
              <h1>{p.name} <Badge>{p.status}</Badge></h1>
              <div style={{ color: 'var(--ink-2)', fontSize: 14, marginTop: 4, lineHeight: 1.6 }}>
                {p.id} · {p.gender || '—'} · {age(p.dob)} yrs · Blood group {p.medical?.bloodGroup || 'Unknown'}
                <br />
                {p.phone} · Patient since {fmtDate(p.since)}
              </div>
            </div>
          </div>
          <div className="row prof-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button className="btn" onClick={() => nav('/patients/' + encodeURIComponent(p.id) + '/edit')}>Edit details</button>
            <button className="btn" onClick={() => open('note', { title: '', text: '' })}>Add visit note</button>
            <button className="btn" onClick={() => nav('/invoices/new?patient=' + encodeURIComponent(p.id))}>Create invoice</button>
            <motion.button className="btn btn-primary" whileHover={{ y: -2 }} onClick={() => setModal('book')}>Book appointment</motion.button>
          </div>
        </div>

        {alerts.length > 0 && (
          <motion.div className="alert" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.25 }}>
            <motion.span animate={{ rotate: [0, -12, 12, -8, 0] }} transition={{ delay: 0.8, duration: 0.6 }} style={{ display: 'inline-flex' }}>
              <Icon name="alert" size={18} />
            </motion.span>
            Check before treatment:
            {alerts.map((a, i) => (
              <motion.span key={a} className="chip" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 + i * 0.08 }}>
                {a}
              </motion.span>
            ))}
          </motion.div>
        )}

        <div className="ptabs">
          {TABS.map((t) => (
            <button key={t} className={'ptab' + (tab === t ? ' active' : '')} onClick={() => setTab(t)}>
              {t}
              {tab === t && <motion.div layoutId="ptabline" className="ptab-line" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
            </button>
          ))}
        </div>
      </Card>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }}>
          <div className={tab === 'Overview' ? 'grid prof-grid' : 'grid'}>
            <div className="grid" style={{ gap: 20 }}>
              {['Overview', 'Dental chart', 'Treatment done'].includes(tab) && <NotesCard p={p} onUpdate={update} delay={0.06} />}
              {show('Dental chart') && <DentalChartCard p={p} selected={selected} setSelected={setSelected} onUpdate={update} delay={0.1} />}
              {show('Treatment done') && <PlanCard p={p} onUpdate={update} delay={0.18} onAdd={() => open('proc', { date: today(), tooth: '', procedure: '', cost: '' })} />}
              {show('Treatment done') && <LabCard p={p} delay={0.22} />}
              {show('Visits') && <VisitsCard p={p} delay={0.26} onUpdate={update} onAdd={() => open('note', { title: '', text: '' })} />}
              {tab === 'X-rays & files' && <FilesCard p={p} setP={setP} delay={0.1} />}
              {tab === 'Billing' && <BillingCard p={p} delay={0.1} invoiceKey={invoiceKey} onPay={openPay} />}
            </div>

            {tab === 'Overview' && (
              <div className="side-stack">
                <Card className="next-appt" delay={0.15}>
                  <div className="eyebrow">Next appointment</div>
                  {p.nextAppt ? (
                    <>
                      <h2>{new Date(p.nextAppt.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · {p.nextAppt.time}</h2>
                      <div style={{ color: '#cfe0e3', fontSize: 14, marginBottom: 14 }}>{p.nextAppt.what}</div>
                      <div className="row">
                        <button className="btn btn-dark" onClick={() => setModal('book')}>Reschedule</button>
                        <button className="btn btn-light" onClick={() => toast('Reminder sent to ' + p.name)}>Send reminder</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <h2>Not booked</h2>
                      <button className="btn btn-light" onClick={() => setModal('book')}>Book now</button>
                    </>
                  )}
                </Card>
                <BillingCard p={p} delay={0.22} invoiceKey={invoiceKey} onPay={openPay} />
                <Card delay={0.29}>
                  <h3>Contact & medical</h3>
                  <dl className="kv">
                    <dt>Email</dt><dd>{p.email || '—'}</dd>
                    <dt>Address</dt><dd>{p.address || '—'}</dd>
                    <dt>Emergency</dt><dd>{p.emergency?.name ? `${p.emergency.name} (${p.emergency.relation}) ${p.emergency.phone}` : '—'}</dd>
                    <dt>Medications</dt><dd>{p.medical?.medications || '—'}</dd>
                    <dt>Habits</dt><dd>{p.habits || p.dental?.history?.filter((h) => ['Smoking', 'Tobacco / gutkha', 'Teeth grinding'].includes(h)).join(', ') || '—'}</dd>
                    <dt>Hygiene</dt><dd>{p.hygiene}{p.dental?.brushing ? ' · brushes ' + p.dental.brushing.toLowerCase() : ''}</dd>
                  </dl>
                </Card>
                <FilesCard p={p} setP={setP} delay={0.36} />
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Modals */}
      <BookModal
        open={modal === 'book'}
        onClose={() => setModal(null)}
        patients={all.length ? all : [p]}
        defaultPatient={p.id}
        onBooked={async (f) => {
          const who = all.find((x) => x.id === f.patientId) || p;
          await createAppointment({ date: f.date, time: f.time, patientId: who.id, name: who.name, procedure: f.procedure, doctor: f.doctor || DOCTOR, chair: f.chair || 'C1' });
          if (f.patientId !== p.id) return;
          const [h, m] = f.time.split(':').map(Number);
          const time = `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
          update({ nextAppt: { date: f.date, time, what: `${f.procedure} · ${f.doctor}` } });
        }}
      />

      <Modal open={modal === 'pay'} onClose={() => setModal(null)} title="Record payment">
        <div className="grid" style={{ gap: 12, marginTop: 10 }}>
          <div className="muted small">Balance due: <b className="red">{inr(balance(p))}</b></div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="pay-amt">Amount (₹)</label>
              <input id="pay-amt" className="input" type="number" min="1" value={form.amount ?? ''} onChange={setF('amount')} autoFocus />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="pay-mode">Mode</label>
              <select id="pay-mode" className="input" value={form.mode} onChange={setF('mode')}><option>UPI</option><option>Cash</option><option>Card</option><option>Bank transfer</option></select>
            </div>
          </div>
          <label className="pay-inv-toggle">
            <input type="checkbox" checked={Boolean(form.invoice)} onChange={(e) => setForm({ ...form, invoice: e.target.checked })} />
            <span>
              <b>Generate invoice</b>
              <span className="muted small">Creates the next numbered invoice for this payment, ready to print.</span>
            </span>
          </label>
          <AnimatePresence initial={false}>
            {form.invoice && (
              <motion.div className="grid" style={{ gap: 12, overflow: 'hidden' }} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                <div className="row">
                  <div className="field" style={{ width: 110 }}>
                    <label htmlFor="pay-title">For</label>
                    <select id="pay-title" className="input" value={form.title} onChange={setF('title')}><option>Mr.</option><option>Mrs.</option><option>Miss</option></select>
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="pay-item">Treatment</label>
                    <select id="pay-item" className="input" value={form.item} onChange={setF('item')}>
                      {INVOICE_ITEMS.map((x) => <option key={x}>{x}</option>)}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="pay-detail">Details (optional)</label>
                  <input id="pay-detail" className="input" value={form.detail ?? ''} onChange={setF('detail')} placeholder="e.g. tooth 36, sitting 2" maxLength={300} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <button className="btn btn-primary" onClick={savePayment}>
            {form.invoice ? 'Save payment & create invoice' : 'Save payment'}
          </button>
        </div>
      </Modal>

      <Modal open={modal === 'paid'} onClose={() => setModal(null)} title="Payment saved">
        {madeInvoice && (
          <div className="grid" style={{ gap: 12, marginTop: 10 }}>
            <div>
              {inr(madeInvoice.total)} recorded and <b>invoice Srl. No. {madeInvoice.no}</b> created for {madeInvoice.title} {madeInvoice.name}.
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => nav('/invoices/' + madeInvoice.id)}>
                <Icon name="file" size={16} /> Open &amp; print invoice
              </button>
              <button className="btn" onClick={() => setModal(null)}>Close</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={modal === 'proc'} onClose={() => setModal(null)} title="Add procedure">
        <div className="grid" style={{ gap: 12, marginTop: 10 }}>
          <div className="row">
            <div className="field" style={{ width: 110 }}><label>Tooth</label><input className="input" value={form.tooth} onChange={setF('tooth')} placeholder="e.g. 36" /></div>
            <div className="field" style={{ flex: 1 }}><label>Procedure</label><input className="input" value={form.procedure} onChange={setF('procedure')} placeholder="e.g. Composite filling" /></div>
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}><label htmlFor="proc-date">Date</label><input id="proc-date" className="input" type="date" max={today()} value={form.date ?? ''} onChange={setF('date')} /></div>
            <div className="field" style={{ flex: 1 }}><label htmlFor="proc-cost">Cost (₹)</label><input id="proc-cost" className="input" type="number" value={form.cost} onChange={setF('cost')} /></div>
          </div>
          <div className="field">
            <label>Status</label>
            <div className="proc-status" role="radiogroup" aria-label="Status">
              {[['Planned', 'Planned (estimate)'], ['In progress', 'In progress'], ['Done', 'Done']].map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={(form.status || 'Done') === k} className={'proc-status-btn' + ((form.status || 'Done') === k ? ' on' : '')} onClick={() => setForm({ ...form, status: k })}>{l}</button>
              ))}
            </div>
            {(form.status || 'Done') === 'Planned' && <span className="small muted">Shown to the patient as an estimate. It won’t be added to the amount due until you change it to In progress or Done.</span>}
          </div>
          <button
            className="btn btn-primary"
            onClick={async () => {
              if (!form.procedure) return;
              await update({ plan: [...(p.plan || []), { date: form.date || today(), tooth: form.tooth || 'All', procedure: form.procedure, status: form.status || 'Done', cost: Number(form.cost) || 0 }] });
              toast((form.status || 'Done') === 'Planned' ? 'Estimate added (not in the bill yet)' : 'Procedure added');
              setModal(null);
            }}
          >
            Add procedure
          </button>
        </div>
      </Modal>

      <Modal open={modal === 'note'} onClose={() => setModal(null)} title="Add visit note">
        <div className="grid" style={{ gap: 12, marginTop: 10 }}>
          <div className="field"><label>What was done</label><input className="input" value={form.title} onChange={setF('title')} placeholder="e.g. RCT sitting 3 on tooth 46" autoFocus /></div>
          <div className="field"><label>Notes</label><textarea className="input" value={form.text} onChange={setF('text')} /></div>
          <button
            className="btn btn-primary"
            onClick={async () => {
              if (!form.title) return;
              await update({ visits: [{ date: today(), doctor: DOCTOR, title: form.title, text: form.text }, ...(p.visits || [])] });
              toast('Visit note added');
              setModal(null);
            }}
          >
            Save note
          </button>
        </div>
      </Modal>

    </>
  );
}
