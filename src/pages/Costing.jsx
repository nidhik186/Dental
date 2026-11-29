import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, CountUp, Icon, TiltCard, useToast } from '../components/ui.jsx';
import { addCost, deleteCost, getCosts, today } from '../data/store.js';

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

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Costing({ type }) {
  const t = TEXT[type];
  const toast = useToast();
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);

  useEffect(() => {
    setList(null);
    getCosts(type).then(setList).catch(() => setList([]));
  }, [type]);

  const month = today().slice(0, 7);
  const totals = useMemo(() => {
    const all = list || [];
    return {
      all: all.reduce((s, c) => s + Number(c.price || 0), 0),
      month: all.filter((c) => (c.date || '').startsWith(month)).reduce((s, c) => s + Number(c.price || 0), 0),
    };
  }, [list, month]);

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

  return (
    <>
      <div className="page-head">
        <div>
          <div className="date">{list ? `${list.length} entries` : 'Loading…'}</div>
          <h1>{t.title}</h1>
        </div>
      </div>

      <div className="grid cost-kpis">
        <TiltCard className="kpi" delay={0.05}>
          <div className="glow" style={{ background: '#14a39c' }} />
          <div className="label">Spent this month</div>
          <div className="value"><CountUp value={Math.round(totals.month)} prefix="₹" /></div>
          <div className="sub">{(list || []).filter((c) => (c.date || '').startsWith(month)).length} entries</div>
        </TiltCard>
        <TiltCard className="kpi" delay={0.12}>
          <div className="glow" style={{ background: '#0e6e6b' }} />
          <div className="label">All time</div>
          <div className="value"><CountUp value={Math.round(totals.all)} prefix="₹" /></div>
          <div className="sub">{(list || []).length} entries</div>
        </TiltCard>
      </div>

      <Card delay={0.15} style={{ marginTop: 20 }}>
        <h3>Add {type === 'lab' ? 'lab work' : 'material'}</h3>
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

      <Card delay={0.2} style={{ marginTop: 20 }}>
        <h3>Entries</h3>
        {list && list.length === 0 && <div className="muted" style={{ padding: '18px 0' }}>{t.empty}</div>}
        {list && list.length > 0 && (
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
                  {list.map((c) => (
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
      </Card>
    </>
  );
}
