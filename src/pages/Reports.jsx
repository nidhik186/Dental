import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Card, CountUp, Icon, TiltCard } from '../components/ui.jsx';
import { INVOICE_ITEMS } from '../config.js';
import { balance, getAppointmentsRange, getCosts, getInvoices, getPatients, getPaymentsRange, inr, today } from '../data/store.js';
import { labOverdue } from './Costing.jsx';

// ---------- Date helpers ("YYYY-MM-DD", local time) ----------
const toDate = (s) => new Date(s + 'T00:00');
const iso = (d) => d.toLocaleDateString('en-CA');
const addDays = (s, n) => {
  const d = toDate(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const fmt = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => toDate(s).toLocaleDateString('en-GB', o);
const inRange = (d, from, to) => Boolean(d) && d >= from && d <= to;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

function presetRange(key) {
  const t = today();
  const [y, m] = t.split('-').map(Number);
  const first = (yy, mm) => iso(new Date(yy, mm - 1, 1));
  const last = (yy, mm) => iso(new Date(yy, mm, 0));
  switch (key) {
    case 'last-month':
      return m === 1 ? [first(y - 1, 12), last(y - 1, 12)] : [first(y, m - 1), last(y, m - 1)];
    case '3-months':
      return [iso(new Date(y, m - 3, 1)), t];
    case 'year':
      return [`${y}-01-01`, t];
    case 'month':
    default:
      return [first(y, m), t];
  }
}
const PRESETS = [
  ['month', 'This month'],
  ['last-month', 'Last month'],
  ['3-months', 'Last 3 months'],
  ['year', 'This year'],
  ['custom', 'Custom'],
];

// Bars for the collections chart: one per day for short ranges, one per month otherwise.
function buckets(from, to, payments) {
  const days = Math.round((toDate(to) - toDate(from)) / 86400000) + 1;
  const byDay = days <= 31;
  const out = [];
  if (byDay) {
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ key: d, label: String(toDate(d).getDate()), title: fmt(d), amount: 0 });
  } else {
    let d = from.slice(0, 7);
    while (d <= to.slice(0, 7)) {
      out.push({ key: d, label: toDate(d + '-01').toLocaleDateString('en-GB', { month: 'short' }), title: toDate(d + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), amount: 0 });
      const [yy, mm] = d.split('-').map(Number);
      d = iso(new Date(yy, mm, 1)).slice(0, 7);
    }
  }
  const idx = Object.fromEntries(out.map((b, i) => [b.key, i]));
  for (const p of payments) {
    const k = byDay ? p.date : p.date.slice(0, 7);
    if (k in idx) out[idx[k]].amount += Number(p.amount) || 0;
  }
  return { bars: out, byDay };
}

function BarChart({ bars }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...bars.map((b) => b.amount));
  const many = bars.length > 16;
  return (
    <div className="rp-bars" role="img" aria-label="Money collected over the selected period">
      {bars.map((b, i) => (
        <div key={b.key} className="rp-bar-col" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} title={`${b.title}: ${inr(b.amount)}`}>
          <div className="rp-bar-track">
            {hover === i && <div className="rp-tip">{inr(b.amount)}</div>}
            <motion.div
              className={'rp-bar' + (b.amount ? '' : ' zero')}
              initial={{ height: 0 }}
              animate={{ height: `${Math.max(b.amount ? 3 : 1.5, (b.amount / max) * 100)}%` }}
              transition={{ delay: 0.15 + i * 0.015, type: 'spring', stiffness: 160, damping: 20 }}
            />
          </div>
          <span className={'rp-bar-label' + (many && i % 3 && i !== bars.length - 1 ? ' faint' : '')}>{b.label}</span>
        </div>
      ))}
    </div>
  );
}

// Horizontal bars for a breakdown: rows = [{ label, value, sub?, color? }]
function Breakdown({ rows, money = true, empty = 'Nothing in this period.' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <div className="muted small" style={{ padding: '8px 0' }}>{empty}</div>;
  return (
    <div className="rp-break">
      {rows.map((r, i) => (
        <div key={r.label} className="rp-break-row">
          <div className="row between" style={{ gap: 8 }}>
            <span className="rp-break-label">{r.label}{r.sub && <span className="muted small"> · {r.sub}</span>}</span>
            <b className="rp-break-val">{money ? inr(r.value) : r.value}</b>
          </div>
          <div className="rp-track">
            <motion.div className="rp-fill" style={{ background: r.color || 'linear-gradient(90deg, var(--brand), var(--brand-2))' }} initial={{ width: 0 }} animate={{ width: `${(r.value / max) * 100}%` }} transition={{ delay: 0.2 + i * 0.05, duration: 0.8, ease: [0.16, 1, 0.3, 1] }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function downloadCsv(name, rows) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Reports() {
  const [preset, setPreset] = useState('month');
  const [[from, to], setRange] = useState(() => presetRange('month'));
  const [data, setData] = useState(null);
  const [all, setAll] = useState(null); // data that doesn't depend on the range

  useEffect(() => {
    Promise.all([getPatients(), getInvoices(), getCosts('lab'), getCosts('material')])
      .then(([patients, invoices, lab, material]) => setAll({ patients, invoices, lab, material }))
      .catch(() => setAll({ patients: [], invoices: [], lab: [], material: [] }));
  }, []);

  useEffect(() => {
    if (!from || !to || from > to) return;
    setData(null);
    Promise.all([getPaymentsRange(from, to).catch(() => []), getAppointmentsRange(from, to).catch(() => [])]).then(([payments, appts]) => setData({ payments, appts }));
  }, [from, to]);

  const choose = (k) => {
    setPreset(k);
    if (k !== 'custom') setRange(presetRange(k));
  };

  const r = useMemo(() => {
    if (!data || !all) return null;
    const payments = data.payments;
    const invoices = all.invoices.filter((i) => inRange(i.date, from, to));
    const lab = all.lab.filter((c) => inRange(c.date, from, to));
    const material = all.material.filter((c) => inRange(c.date, from, to));
    const sum = (arr, k) => arr.reduce((s, x) => s + (Number(x[k]) || 0), 0);

    const collected = sum(payments, 'amount');
    const billed = sum(invoices, 'total');
    const labCost = sum(lab, 'price');
    const materialCost = sum(material, 'price');
    const expenses = labCost + materialCost;

    const newPatients = all.patients.filter((p) => inRange(p.since, from, to));
    const appts = data.appts;
    const done = appts.filter((a) => a.status === 'Done').length;
    const noShow = appts.filter((a) => a.status === 'No-show').length;
    const upcoming = appts.filter((a) => ['Booked', 'Waiting', 'In chair'].includes(a.status)).length;

    // Billed by treatment line (from invoices).
    const byItem = {};
    for (const inv of invoices) for (const it of inv.items || []) if (Number(it.amount) > 0) byItem[it.description] = (byItem[it.description] || 0) + Number(it.amount);
    const itemRows = [...INVOICE_ITEMS, ...Object.keys(byItem).filter((k) => !INVOICE_ITEMS.includes(k))]
      .map((label) => ({ label, value: byItem[label] || 0 }))
      .filter((x) => x.value)
      .sort((a, b) => b.value - a.value);

    // Procedures marked done in patients' "Treatment done" lists.
    const procs = {};
    for (const p of all.patients) for (const x of p.plan || []) if (x.status === 'Done' && inRange(x.date, from, to)) {
      const k = x.procedure || 'Other';
      procs[k] = procs[k] || { count: 0, value: 0 };
      procs[k].count += 1;
      procs[k].value += Number(x.cost) || 0;
    }
    const procRows = Object.entries(procs).map(([label, v]) => ({ label, value: v.count, sub: inr(v.value) })).sort((a, b) => b.value - a.value).slice(0, 8);

    const modes = {};
    for (const p of payments) modes[p.mode || 'Other'] = (modes[p.mode || 'Other'] || 0) + Number(p.amount);
    const modeColors = { UPI: '#14a39c', Cash: '#4fa673', Card: '#2b56c6', 'Bank transfer': '#6b3fd1' };
    const modeRows = Object.entries(modes).map(([label, value]) => ({ label, value, sub: pct(value, collected) + '%', color: modeColors[label] })).sort((a, b) => b.value - a.value);

    const labs = {};
    for (const c of lab) {
      const k = c.lab || 'Lab not set';
      labs[k] = labs[k] || { value: 0, n: 0 };
      labs[k].value += Number(c.price) || 0;
      labs[k].n += 1;
    }
    const labRows = Object.entries(labs).map(([label, v]) => ({ label, value: v.value, sub: `${v.n} job${v.n > 1 ? 's' : ''}`, color: '#d0901f' })).sort((a, b) => b.value - a.value);

    const byPatient = {};
    for (const p of payments) if (p.patientId && p.patientId !== 'DEMO') {
      byPatient[p.patientId] = byPatient[p.patientId] || { name: p.name, value: 0 };
      byPatient[p.patientId].value += Number(p.amount);
    }
    const topPatients = Object.entries(byPatient).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.value - a.value).slice(0, 6);

    const dues = all.patients.map((p) => ({ id: p.id, name: p.name, value: balance(p) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);

    return {
      payments, invoices, lab, material, collected, billed, labCost, materialCost, expenses,
      net: collected - expenses, newPatients, appts, done, noShow, upcoming,
      itemRows, procRows, modeRows, labRows, topPatients, dues,
      duesTotal: dues.reduce((s, x) => s + x.value, 0),
      labPending: all.lab.filter((c) => (c.status || 'Sent') === 'Sent').length,
      labLate: all.lab.filter(labOverdue).length,
      chart: buckets(from, to, payments),
    };
  }, [data, all, from, to]);

  const rangeLabel = from && to ? `${fmt(from)} – ${fmt(to)}` : '';

  function exportCsv() {
    if (!r) return;
    const rows = [['Report', rangeLabel], [], ['Summary'], ['Collected', r.collected], ['Billed (invoices)', r.billed], ['Lab costs', r.labCost], ['Material costs', r.materialCost], ['Net (collected − costs)', r.net], ['New patients', r.newPatients.length], ['Appointments', r.appts.length], ['Completed', r.done], ['No-shows', r.noShow], []];
    rows.push(['Payments'], ['Date', 'Patient', 'Patient ID', 'Mode', 'Amount']);
    for (const p of r.payments) rows.push([p.date, p.name, p.patientId, p.mode, p.amount]);
    rows.push([], ['Invoices'], ['Srl. No.', 'Date', 'Patient', 'Total']);
    for (const i of r.invoices) rows.push([i.no, i.date, `${i.title} ${i.name}`, i.total]);
    rows.push([], ['Lab work'], ['Sent', 'Patient', 'Work', 'Lab', 'Ref', 'Status', 'Price']);
    for (const c of r.lab) rows.push([c.date, c.patientName, c.name, c.lab, c.ref, c.status, c.price]);
    rows.push([], ['Materials'], ['Date', 'Product', 'Price']);
    for (const c of r.material) rows.push([c.date, c.name, c.price]);
    downloadCsv(`clinic-report-${from}-to-${to}.csv`, rows);
  }

  return (
    <div className="reports">
      <div className="page-head">
        <div>
          <div className="date">{rangeLabel || 'Choose a period'}</div>
          <h1>Reports</h1>
        </div>
        <div className="row no-print" style={{ flexWrap: 'wrap' }}>
          <button className="btn" onClick={exportCsv} disabled={!r}><Icon name="file" size={16} /> Download CSV</button>
          <motion.button className="btn btn-primary" whileHover={{ y: -2 }} onClick={() => window.print()} disabled={!r}>Print report</motion.button>
        </div>
      </div>

      <Card delay={0.03} className="rp-range no-print">
        <div className="tabs" role="tablist" aria-label="Report period">
          {PRESETS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={preset === k} className={'tab' + (preset === k ? ' active' : '')} onClick={() => choose(k)}>
              {preset === k && <motion.div layoutId="rprange" className="tab-bg" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
              <span>{l}</span>
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div className="row rp-custom">
            <div className="field"><label htmlFor="rp-from">From</label><input id="rp-from" type="date" className="input" value={from} max={to} onChange={(e) => e.target.value && setRange([e.target.value, to])} /></div>
            <div className="field"><label htmlFor="rp-to">To</label><input id="rp-to" type="date" className="input" value={to} min={from} max={today()} onChange={(e) => e.target.value && setRange([from, e.target.value])} /></div>
          </div>
        )}
      </Card>

      {!r && <div className="muted" style={{ padding: 30 }}>Loading report…</div>}
      {r && (
        <>
          <div className="grid kpis rp-kpis">
            <TiltCard className="kpi" delay={0.05}>
              <div className="glow" style={{ background: '#14a39c' }} />
              <div className="label">Collected</div>
              <div className="value"><CountUp value={Math.round(r.collected)} prefix="₹" /></div>
              <div className="sub">{r.payments.length} payments</div>
            </TiltCard>
            <TiltCard className="kpi" delay={0.1}>
              <div className="glow" style={{ background: '#2b56c6' }} />
              <div className="label">Billed (invoices)</div>
              <div className="value"><CountUp value={Math.round(r.billed)} prefix="₹" /></div>
              <div className="sub">{r.invoices.length} invoices</div>
            </TiltCard>
            <TiltCard className="kpi" delay={0.15}>
              <div className="glow" style={{ background: '#d0901f' }} />
              <div className="label">Lab + material costs</div>
              <div className="value"><CountUp value={Math.round(r.expenses)} prefix="₹" /></div>
              <div className="sub">Lab {inr(r.labCost)} · Material {inr(r.materialCost)}</div>
            </TiltCard>
            <TiltCard className="kpi" delay={0.2}>
              <div className="glow" style={{ background: r.net >= 0 ? '#4fa673' : '#b4231b' }} />
              <div className="label">Net (collected − costs)</div>
              <div className={'value' + (r.net < 0 ? ' red' : '')}><CountUp value={Math.round(r.net)} prefix="₹" /></div>
              <div className="sub">{r.collected ? pct(r.net, r.collected) + '% of collections' : 'No collections yet'}</div>
            </TiltCard>
          </div>

          <div className="grid rp-grid">
            <Card delay={0.22} className="rp-wide">
              <div className="row between" style={{ marginBottom: 6, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0 }}>Money collected</h3>
                <span className="muted small">{r.chart.byDay ? 'per day' : 'per month'} · total {inr(r.collected)}</span>
              </div>
              <BarChart bars={r.chart.bars} />
            </Card>

            <Card delay={0.26}>
              <h3>Patients & appointments</h3>
              <div className="rp-stats">
                <div><b>{r.newPatients.length}</b><span>New patients</span></div>
                <div><b>{r.appts.length}</b><span>Appointments</span></div>
                <div><b>{r.done}</b><span>Completed</span></div>
                <div><b className={r.noShow ? 'red' : ''}>{r.noShow}</b><span>No-shows ({pct(r.noShow, r.appts.length)}%)</span></div>
              </div>
              {r.upcoming > 0 && <div className="muted small" style={{ marginTop: 10 }}>{r.upcoming} still booked or in progress in this period.</div>}
            </Card>

            <Card delay={0.3}>
              <h3>Payment modes</h3>
              <Breakdown rows={r.modeRows} empty="No payments in this period." />
            </Card>

            <Card delay={0.34}>
              <h3>Billed by treatment</h3>
              <Breakdown rows={r.itemRows} empty="No invoices in this period." />
            </Card>

            <Card delay={0.38}>
              <h3>Procedures done</h3>
              <Breakdown rows={r.procRows} money={false} empty="No procedures marked Done with a date in this period." />
            </Card>

            <Card delay={0.42}>
              <div className="row between" style={{ marginBottom: 14 }}>
                <h3 style={{ margin: 0 }}>Lab spend</h3>
                <Link to="/lab-costing" className="link no-print">Lab costing →</Link>
              </div>
              <Breakdown rows={r.labRows} empty="No lab work sent in this period." />
              <div className="muted small" style={{ marginTop: 10 }}>
                Waiting at lab now: <b>{r.labPending}</b>{r.labLate ? <> · <span className="red">{r.labLate} overdue</span></> : null}
              </div>
            </Card>

            <Card delay={0.46}>
              <h3>Top patients (paid)</h3>
              {r.topPatients.length === 0 && <div className="muted small">No patient payments in this period.</div>}
              {r.topPatients.map((p) => (
                <Link key={p.id} to={'/patients/' + p.id} className="rp-list-row">
                  <span><b>{p.name}</b> <span className="pid">{p.id}</span></span>
                  <b>{inr(p.value)}</b>
                </Link>
              ))}
            </Card>

            <Card delay={0.5}>
              <div className="row between" style={{ marginBottom: 14 }}>
                <h3 style={{ margin: 0 }}>Pending dues</h3>
                <b className="red">{inr(r.duesTotal)}</b>
              </div>
              {r.dues.length === 0 && <div className="muted small">No one owes money. 🎉</div>}
              {r.dues.slice(0, 6).map((p) => (
                <Link key={p.id} to={'/patients/' + p.id} className="rp-list-row">
                  <span><b>{p.name}</b> <span className="pid">{p.id}</span></span>
                  <b className="red">{inr(p.value)}</b>
                </Link>
              ))}
              {r.dues.length > 6 && <div className="muted small" style={{ marginTop: 6 }}>+{r.dues.length - 6} more patients</div>}
            </Card>
          </div>
          <p className="muted small print-only-block">Report for {rangeLabel} · printed {fmt(today())}</p>
        </>
      )}
    </div>
  );
}
