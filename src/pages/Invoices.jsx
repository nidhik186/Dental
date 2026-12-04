import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, CountUp, Icon, TiltCard, useToast } from '../components/ui.jsx';
import InvoicePaper, { fmtDMY, money } from '../components/InvoicePaper.jsx';
import { INVOICE_ITEMS } from '../config.js';
import { deleteInvoice, getInvoice, getInvoices, getPatient, getPatients, saveInvoice, today } from '../data/store.js';

const blank = () => ({
  date: today(),
  title: 'Mr.',
  name: '',
  patientId: '',
  items: INVOICE_ITEMS.map((description) => ({ description, detail: '', amount: '' })),
});

// Older/other invoices keep their own lines; make sure the 8 printed lines are there.
function withAllLines(inv) {
  const items = INVOICE_ITEMS.map((d) => inv.items.find((it) => it.description === d) || { description: d, detail: '', amount: '' });
  const extra = inv.items.filter((it) => !INVOICE_ITEMS.includes(it.description));
  return { ...inv, items: [...items, ...extra] };
}

// ---------- List: /invoices ----------
export function InvoiceList() {
  const nav = useNavigate();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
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
                  <th className="right">Amount</th>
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
                      <td className="muted small c-treat">{i.items.filter((it) => Number(it.amount) > 0).map((it) => it.description).join(', ')}</td>
                      <td className="right c-amt" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>₹{money(i.total) || 0}</td>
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

// Scales the A5 paper down on screens narrower than the paper (phones).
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
      getInvoice(id).then((x) => (x ? setInv(withAllLines(x)) : setMissing(true)));
    } else {
      const pid = fromPatient;
      const fresh = blank();
      setInv(fresh);
      setDirty(false);
      if (pid) getPatient(pid).then((p) => p && setInv({ ...fresh, name: p.name, patientId: p.id, title: p.gender === 'Female' ? 'Mrs.' : 'Mr.' }));
    }
  }, [id, fromPatient]);

  const change = (next) => {
    setInv(next);
    setDirty(true);
  };

  async function save() {
    if (!inv.name.trim()) {
      toast('Enter the patient’s name');
      return null;
    }
    if (!inv.items.some((it) => Number(it.amount) > 0)) {
      toast('Enter at least one amount');
      return null;
    }
    setBusy(true);
    try {
      const saved = await saveInvoice(inv);
      setInv(withAllLines(saved));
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
          <motion.button className="btn btn-primary" whileHover={{ y: -2 }} onClick={print} disabled={busy}>
            <Icon name="file" size={16} /> {inv.id && !dirty ? 'Print / PDF' : 'Save & print'}
          </motion.button>
        </div>
      </div>
      <p className="muted small no-print" style={{ marginTop: -14, marginBottom: 18 }}>
        Type straight onto the invoice. Pick the name from the list to link it to the patient’s record. Only lines with an amount matter.
      </p>
      <FitStage>
        <InvoicePaper inv={inv} onChange={change} patientList={patients} />
      </FitStage>
    </>
  );
}
