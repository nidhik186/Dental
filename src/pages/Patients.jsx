import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Icon, TiltCard, useToast } from '../components/ui.jsx';
import { age, balance, estimateTotal, getPatients, inr, initials, planTotal, today } from '../data/store.js';

// Builds a real .xlsx file of the given patients and downloads it.
// The Excel library is loaded only when this runs, to keep the app small.
async function exportPatientsToExcel(list) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  // Excel dates have no time zone: build them at UTC midnight so the day never shifts.
  const date = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  };
  const lastVisit = (p) => (p.visits || []).map((v) => v.date).filter(Boolean).sort().pop() || '';
  const columns = [
    ['Patient ID', 12, (p) => p.id],
    ['Name', 24, (p) => p.name],
    ['Gender', 9, (p) => p.gender || ''],
    ['Date of birth', 13, (p) => date(p.dob), Date],
    ['Age', 6, (p) => (p.dob ? Number(age(p.dob)) : null), Number],
    ['Mobile', 17, (p) => p.phone || ''],
    ['Email', 24, (p) => p.email || ''],
    ['Address', 30, (p) => p.address || ''],
    ['Status', 16, (p) => p.status || ''],
    ['Patient since', 13, (p) => date(p.since), Date],
    ['Last visit', 13, (p) => date(lastVisit(p)), Date],
    ['Blood group', 11, (p) => p.medical?.bloodGroup || ''],
    ['Allergies', 20, (p) => p.medical?.allergies || ''],
    ['Medical conditions', 26, (p) => (p.medical?.conditions || []).join(', ')],
    ['Referred by', 16, (p) => p.referredBy || ''],
    ['Treatment cost (₹)', 16, (p) => planTotal(p), Number],
    ['Planned estimate (₹)', 17, (p) => estimateTotal(p), Number],
    ['Paid (₹)', 12, (p) => Number(p.paid || 0), Number],
    ['Balance due (₹)', 15, (p) => balance(p), Number],
  ];
  const header = columns.map(([h]) => ({ value: h, fontWeight: 'bold', backgroundColor: '#E3F5F3' }));
  const rows = list.map((p) =>
    columns.map(([, , get, type]) => {
      const value = get(p);
      if (value == null || value === '') return null;
      if (type === Date) return { value, type: Date, format: 'dd/mm/yyyy' };
      if (type === Number) return { value, type: Number, format: '#,##0' };
      return { value: String(value), type: String }; // text, so "+91 ..." never becomes a formula
    })
  );
  await writeExcelFile([header, ...rows], {
    columns: columns.map(([, width]) => ({ width })),
    stickyRowsCount: 1,
    sheet: 'Patients',
  }).toFile(`patients-${today()}.xlsx`);
}

export default function Patients() {
  const nav = useNavigate();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [params] = useSearchParams();
  const [filter, setFilter] = useState(params.get('filter') === 'owes' ? 'Owes money' : 'All');

  useEffect(() => {
    getPatients().then(setList);
  }, []);

  const filters = ['All', 'Active treatment', 'New', 'Recall', 'Owes money'];
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return list.filter(
      (p) =>
        (!s || [p.name, p.phone, p.id].join(' ').toLowerCase().includes(s)) &&
        (filter === 'All' || (filter === 'Owes money' ? balance(p) > 0 : p.status === filter))
    );
  }, [list, q, filter]);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="date">{list.length} patients</div>
          <h1>Patients</h1>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="search">
            <Icon name="search" size={17} color="#7b8c90" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or ID" />
          </label>
          <button
            className="btn"
            style={{ height: 44 }}
            disabled={exporting || shown.length === 0}
            title="Download the patients shown below as an Excel file"
            onClick={async () => {
              setExporting(true);
              try {
                await exportPatientsToExcel(shown);
                toast(`Exported ${shown.length} patient${shown.length === 1 ? '' : 's'} to Excel`);
              } catch {
                toast('Could not create the Excel file. Please try again.');
              } finally {
                setExporting(false);
              }
            }}
          >
            <Icon name="file" size={16} /> {exporting ? 'Exporting…' : `Export to Excel${shown.length !== list.length ? ` (${shown.length})` : ''}`}
          </button>
          <motion.button className="btn btn-primary" style={{ height: 44 }} whileHover={{ y: -2 }} onClick={() => nav('/patients/new')}>
            <Icon name="plus" size={16} /> New patient
          </motion.button>
        </div>
      </div>

      <div className="tabs" style={{ display: 'inline-flex', marginBottom: 20, flexWrap: 'wrap' }}>
        {filters.map((k) => (
          <button key={k} className={'tab' + (filter === k ? ' active' : '')} onClick={() => setFilter(k)}>
            {filter === k && <motion.div layoutId="ptfilter" className="tab-bg" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
            <span>{k}</span>
          </button>
        ))}
      </div>

      <motion.div layout className="grid pcards">
        <AnimatePresence mode="popLayout">
          {shown.map((p, i) => (
            <motion.div key={p.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ delay: Math.min(i * 0.03, 0.4) }}>
              <TiltCard className="pcard" onClick={() => nav('/patients/' + p.id)} delay={0}>
                <div className="row">
                  <div className={'mini-avatar' + (p.photo?.url ? ' has-photo' : '')} style={p.photo?.url ? { backgroundImage: `url("${p.photo.url}")` } : undefined}>{!p.photo?.url && initials(p.name)}</div>
                  <div style={{ minWidth: 0 }}>
                    <b style={{ display: 'block' }}>{p.name}</b>
                    <span className="muted small">{p.id} · {age(p.dob)} yrs · {p.gender}</span>
                  </div>
                </div>
                <div className="row between" style={{ marginTop: 16 }}>
                  <Badge>{p.status}</Badge>
                  {balance(p) > 0 ? <b className="red small">{inr(balance(p))} due</b> : <span className="muted small">No dues</span>}
                </div>
                <div className="muted small" style={{ marginTop: 10 }}>{p.phone}</div>
              </TiltCard>
            </motion.div>
          ))}
        </AnimatePresence>
      </motion.div>
      {shown.length === 0 && <div className="empty-hero muted">No patients match.</div>}
    </>
  );
}
