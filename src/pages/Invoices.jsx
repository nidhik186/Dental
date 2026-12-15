import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, CountUp, Icon, Modal, TiltCard, useToast } from '../components/ui.jsx';
import InvoicePaper, { fmtDMY, money } from '../components/InvoicePaper.jsx';
import { deleteInvoice, getInvoice, getInvoices, getPatient, getPatients, getPayments, saveInvoice, today } from '../data/store.js';
import { fillFromRecord } from '../data/invoiceFill.js';
import { invoicePdf } from '../data/invoicePdf.jsx';
import { invoiceMessage, waUrl } from '../data/whatsapp.js';
import { invoiceStatus, invoiceTotals, lineAmount, normalizeInvoice } from '../data/invoice.js';

const blank = () => ({
  date: today(),
  title: 'Mr.',
  name: '',
  patientId: '',
  items: [{ description: '', detail: '', qty: 1, rate: '' }],
  discount: '',
  paid: '',
  mode: '',
  notes: 'Thank you for choosing our clinic.',
});

// A saved invoice, ready to edit (always at least one line to type into).
function forEditing(inv) {
  const n = normalizeInvoice(inv);
  return { ...n, items: n.items.length ? n.items : blank().items };
}
const STATUS_CLASS = { Paid: 'b-done', 'Partly paid': 'b-wait', Due: 'b-noshow' };

// Sends an invoice with its PDF. Phones (and some computers) can hand the file
// straight to WhatsApp through the share menu. A WhatsApp chat link can't carry a
// file, so the other route downloads the PDF and opens the patient's chat.
function WhatsAppButton({ inv, patients }) {
  const toast = useToast();
  const phone = patients.find((p) => p.id === inv.patientId)?.phone;
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [failed, setFailed] = useState(false);
  const text = invoiceMessage(inv);
  const onPhone = window.matchMedia('(pointer: coarse)').matches;

  // Made before the buttons are pressed: browsers only open the share menu
  // directly from a tap, not after waiting for a file.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setFile(null);
    setFailed(false);
    invoicePdf(inv, patients)
      .then((f) => alive && setFile(f))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [open, inv, patients]);
  const canShare = Boolean(file && navigator.canShare?.({ files: [file] }));

  async function share() {
    try {
      await navigator.share({ files: [file], text });
      setOpen(false);
    } catch (e) {
      if (e.name !== 'AbortError') toast('Sharing did not work here. Use “Download PDF & open chat”.');
    }
  }
  function download() {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const shareBtn = canShare && (
    <button className={'btn ' + (onPhone ? 'wa-btn' : '')} onClick={share}>Share PDF (choose WhatsApp)</button>
  );

  return (
    // Clicks in here (popup included) must not open the invoice row underneath.
    <span className="wa-send" onClick={(e) => e.stopPropagation()}>
      <button className="btn wa-btn" onClick={() => setOpen(true)}>WhatsApp</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Send ${inv.id}`}>
        <div className="grid" style={{ gap: 12, marginTop: 6 }}>
          <div className="small">
            To <b>{inv.title} {inv.name}</b>{phone ? ` · ${phone}` : ' · no phone number on record'}
          </div>
          {!file && !failed && <div className="muted small" role="status">Preparing the PDF…</div>}
          {failed && <div className="small red" role="alert">The PDF could not be made. You can still send the message, or use Print / PDF on the invoice.</div>}
          {onPhone && shareBtn}
          {file && (
            <>
              <a className={'btn ' + (onPhone && canShare ? '' : 'wa-btn')} href={waUrl(phone, text)} target="_blank" rel="noreferrer" onClick={download}>
                Download PDF & open chat
              </a>
              <div className="muted small">
                In the chat, attach <b>{file.name}</b> from your Downloads folder (drag it in, or use the attach button), then send.
              </div>
            </>
          )}
          {!onPhone && shareBtn}
          <a className="btn" href={waUrl(phone, text)} target="_blank" rel="noreferrer">Send message only</a>
        </div>
      </Modal>
    </span>
  );
}

// ---------- List: /invoices ----------
export function InvoiceList() {
  const nav = useNavigate();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [patients, setPatients] = useState([]);

  useEffect(() => {
    getPatients().then(setPatients).catch(() => {});
    getInvoices().then(setList).catch(() => setList([]));
  }, []);

  const month = today().slice(0, 7);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list || []).filter((i) => !s || [i.name, i.no, i.patientId].join(' ').toLowerCase().includes(s));
  }, [list, q]);
  const monthTotal = (list || []).filter((i) => i.date.startsWith(month)).reduce((s, i) => s + (i.total || 0), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="date">{list ? `${list.length} invoices` : 'Loading…'}</div>
          <h1>Invoices</h1>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="search">
            <Icon name="search" size={17} color="#7b8c90" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or Srl. No." />
          </label>
          <motion.button className="btn btn-primary" style={{ height: 44 }} whileHover={{ y: -2 }} onClick={() => nav('/invoices/new')}>
            <Icon name="plus" size={16} /> New invoice
          </motion.button>
        </div>
      </div>

      <div className="grid cost-kpis">
        <TiltCard className="kpi" delay={0.05}>
          <div className="glow" style={{ background: '#14a39c' }} />
          <div className="label">Billed this month</div>
          <div className="value"><CountUp value={Math.round(monthTotal)} prefix="₹" /></div>
          <div className="sub">{(list || []).filter((i) => i.date.startsWith(month)).length} invoices</div>
        </TiltCard>
        <TiltCard className="kpi" delay={0.12}>
          <div className="glow" style={{ background: '#0e6e6b' }} />
          <div className="label">All time</div>
          <div className="value"><CountUp value={Math.round((list || []).reduce((s, i) => s + (i.total || 0), 0))} prefix="₹" /></div>
          <div className="sub">{(list || []).length} invoices</div>
        </TiltCard>
      </div>

      <Card delay={0.18} style={{ marginTop: 20 }}>
        {list && shown.length === 0 && <div className="muted" style={{ padding: '18px 0' }}>{list.length ? 'No invoices match.' : 'No invoices yet. Click “New invoice” to make the first one.'}</div>}
        {shown.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl tbl-stack inv-tbl">
              <thead>
                <tr>
                  <th>Srl. No.</th>
                  <th>Date</th>
                  <th>Patient</th>
                  <th>Treatment</th>
                  <th>Status</th>
                  <th className="right">Amount</th>
                  <th aria-label="Send" />
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {shown.map((i) => (
                    <motion.tr key={i.id} className="clickable" onClick={() => nav('/invoices/' + i.id)} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <td className="time c-no"><span className="m-only muted small">No. </span>{i.no}</td>
                      <td className="muted small c-date" style={{ whiteSpace: 'nowrap' }}>{fmtDMY(i.date)}</td>
                      <td className="c-name">
                        <div className="pname">{i.title} {i.name}</div>
                        {i.patientId && <div className="pid">{i.patientId}</div>}
                      </td>
                      <td className="muted small c-treat">{normalizeInvoice(i).items.map((it) => it.description).join(', ')}</td>
                      <td className="c-stat"><span className={'badge ' + STATUS_CLASS[invoiceStatus(i)]}>{invoiceStatus(i)}</span></td>
                      <td className="right c-amt" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        ₹{money(i.total) || 0}
                        {invoiceStatus(i) !== 'Paid' && <div className="small red" style={{ fontWeight: 600 }}>due ₹{money(invoiceTotals(normalizeInvoice(i)).balance)}</div>}
                      </td>
                      <td className="c-wa right"><WhatsAppButton inv={i} patients={patients} /></td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

// Scales the A4 paper down on screens narrower than the paper (phones, small laptops).
function FitStage({ children }) {
  const ref = useRef(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const paper = el.querySelector('.inv-paper');
      if (!paper) return;
      const natural = paper.offsetWidth; // offsetWidth ignores zoom in Chrome/Safari
      setZoom(Math.min(1, el.clientWidth / natural));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="inv-stage" ref={ref} style={{ '--inv-zoom': zoom }}>
      {children}
    </div>
  );
}

// ---------- Editor: /invoices/new and /invoices/:id ----------
export function InvoiceEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const fromPatient = params.get('patient');
  const nav = useNavigate();
  const toast = useToast();
  const [inv, setInv] = useState(id ? null : blank());
  const [patients, setPatients] = useState([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    getPatients().then(setPatients).catch(() => {});
  }, []);

  useEffect(() => {
    if (id) {
      getInvoice(id).then((x) => (x ? setInv(forEditing(x)) : setMissing(true)));
    } else {
      const pid = fromPatient;
      const fresh = blank();
      setInv(fresh);
      setDirty(false);
      if (pid)
        getPatient(pid).then((p) => {
          if (!p) return;
          const next = { ...fresh, name: p.name, patientId: p.id, title: p.gender === 'Female' ? 'Mrs.' : 'Mr.' };
          setInv(next);
          fill(next);
        });
    }
  }, [id, fromPatient]);

  const [unmatched, setUnmatched] = useState([]);
  const change = (next) => {
    const newPatient = next.patientId && next.patientId !== inv.patientId;
    setInv(next);
    setDirty(true);
    if (newPatient) setUnmatched([]);
    if (!inv.id && newPatient) fill(next);
  };

  // Brings in the patient's treatments and payments. Lines typed by hand are only
  // replaced when the button is pressed (asked = true), and after confirming.
  async function fill(target, asked = false) {
    const pid = target.patientId;
    const typed = (x) => x.items.some((it) => (it.description.trim() || Number(it.rate) > 0) && !it.ref && it.description !== 'Dental treatment');
    if (!asked && typed(target)) return;
    if (asked && typed(target) && !confirm('Replace the lines on this invoice with the patient’s treatments and payments?')) return;
    let got;
    try {
      const [p, invoices, payments] = await Promise.all([getPatient(pid), getInvoices(pid), getPayments(pid)]);
      if (!p) return;
      got = fillFromRecord(p, invoices, payments, target.id);
    } catch {
      return; // the data layer has shown the error
    }
    if (!got.items.length) {
      toast(got.skipped ? 'All treatments are already on earlier invoices' : 'No treatments or payments to bill yet');
      // Don't leave another patient's lines behind.
      if (!asked) setInv((cur) => (cur.patientId === pid && !typed(cur) ? { ...cur, items: blank().items, paid: '', mode: '' } : cur));
      return;
    }
    // Ignore the answer if the patient was changed, or lines were typed, meanwhile.
    setInv((cur) => (cur.patientId !== pid || (!asked && typed(cur)) ? cur : { ...cur, items: got.items, paid: got.paid || '', mode: got.mode || cur.mode }));
    setDirty(true);
    setUnmatched(got.unmatched);
    toast(`Filled ${got.items.length} item${got.items.length === 1 ? '' : 's'} from the patient’s record${got.skipped ? ` (${got.skipped} already invoiced)` : ''}`);
  }

  async function save() {
    if (!inv.name.trim()) {
      toast('Enter the patient’s name');
      return null;
    }
    if (!inv.items.some((it) => it.description.trim() && lineAmount(it) > 0)) {
      toast('Add at least one item with an amount');
      return null;
    }
    setBusy(true);
    try {
      const saved = await saveInvoice(inv);
      setInv(forEditing(saved));
      setDirty(false);
      if (!id) nav('/invoices/' + saved.id, { replace: true });
      return saved;
    } catch {
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    if (!inv.id || dirty) {
      const saved = await save();
      if (!saved) return;
      toast(`Invoice ${saved.no} saved`);
      // wait for the saved Srl. No. to render before printing
      await new Promise((r) => setTimeout(r, 300));
    }
    document.body.classList.add('print-invoice');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-invoice'), { once: true });
    window.print();
  }

  async function remove() {
    if (!confirm(`Delete invoice ${inv.no} for ${inv.name}? This cannot be undone.`)) return;
    try {
      await deleteInvoice(inv.id);
      toast('Invoice deleted');
      nav('/invoices');
    } catch {}
  }

  if (missing)
    return (
      <div className="empty-hero muted">
        Invoice not found. <button className="btn" onClick={() => nav('/invoices')}>Back to invoices</button>
      </div>
    );
  if (!inv) return <div className="muted">Loading…</div>;

  return (
    <>
      <div className="page-head no-print">
        <div>
          <button className="btn" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => nav('/invoices')}>← Invoices</button>
          <h1>{inv.id ? `Invoice ${inv.no}` : 'New invoice'}</h1>
        </div>
        <div className="row inv-actions" style={{ flexWrap: 'wrap' }}>
          {inv.id && <button className="btn" onClick={remove}>Delete</button>}
          <button className="btn" onClick={save} disabled={busy || (inv.id && !dirty)}>{busy ? 'Saving…' : inv.id && !dirty ? 'Saved' : 'Save'}</button>
          {inv.id && !dirty && <WhatsAppButton inv={inv} patients={patients} />}
          {inv.id && dirty && <button className="btn" disabled title="Save your changes first, then send">WhatsApp</button>}
          <motion.button className="btn btn-primary" whileHover={{ y: -2 }} onClick={print} disabled={busy}>
            <Icon name="file" size={16} /> {inv.id && !dirty ? 'Print / PDF' : 'Save & print'}
          </motion.button>
        </div>
      </div>
      <p className="muted small no-print" style={{ marginTop: -14, marginBottom: 18 }}>
        Pick the patient and their treatments and payments fill in automatically. You can change anything before saving.{' '}
        {inv.patientId && <button type="button" className="link" onClick={() => fill(inv, true)}>Fill again from patient record</button>}
      </p>
      {unmatched.length > 0 && (
        <p className="small red" role="status">
          Please check: this patient already has {unmatched.join(', ')}. If any of these treatments or payments are on it, remove them here so they are not billed twice.
        </p>
      )}
      <FitStage>
        <InvoicePaper inv={inv} onChange={change} patientList={patients} />
      </FitStage>
    </>
  );
}
