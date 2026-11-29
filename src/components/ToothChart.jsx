import { motion } from 'framer-motion';

export const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
// Milk (primary) teeth, FDI numbering.
export const UPPER_CHILD = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
export const LOWER_CHILD = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];

// Which chart suits the patient: child (milk teeth) under 6, mixed 6-12, adult 13+.
export const CHART_TYPES = [
  ['child', 'Child', ' (milk teeth)'],
  ['mixed', 'Mixed', ' (6–12 yrs)'],
  ['adult', 'Adult', ''],
];
export function chartTypeFor(dob) {
  if (!dob) return 'adult';
  const d = new Date(dob);
  const n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--;
  if (!(a >= 0)) return 'adult';
  return a < 6 ? 'child' : a < 13 ? 'mixed' : 'adult';
}

export function ChartTypeSwitch({ value, auto, onChange }) {
  return (
    <div className="chart-type" role="radiogroup" aria-label="Chart type">
      {CHART_TYPES.map(([k, label, more]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={'chart-type-btn' + (value === k ? ' on' : '')} onClick={() => onChange(k)}>
          <span>{label}<span className="m-hide">{more}</span></span>
          {auto === k && <span className="chart-type-auto">by age</span>}
        </button>
      ))}
    </div>
  );
}

// Examination findings. A tooth can have several (e.g. Root canal + Crown).
export const FINDINGS = [
  { code: 'D', label: 'Decay', color: '#b4231b', soft: '#fde8e6' },
  { code: 'F', label: 'Filled', color: '#2b56c6', soft: '#e4ebff' },
  { code: 'C', label: 'Crown & bridge', color: '#a36a00', soft: '#fff3cf' },
  { code: 'R', label: 'Root canal', color: '#6b3fd1', soft: '#eee6ff' },
  { code: 'I', label: 'Implant', color: '#0e7c76', soft: '#dcf3f1' },
  { code: 'P', label: 'Pontic', color: '#b4469a', soft: '#fbe7f5' },
  { code: 'Dn', label: 'Denture', color: '#5d6b2f', soft: '#eef2dc' },
  { code: 'X', label: 'Extraction', color: '#c2410c', soft: '#ffeadb' },
  { code: 'M', label: 'Missing', color: '#7b8c90', soft: 'transparent' },
];
const byCode = Object.fromEntries(FINDINGS.map((f) => [f.code, f]));

// A chart entry used to be one code ('D'); now it can be a list (['R', 'C']).
export const marksOf = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter((c) => byCode[c]);
export const findingLabel = (v) => marksOf(v).map((c) => byCode[c].label).join(' + ') || 'Healthy';

// Adds the finding to the tooth, or removes it if it is already there.
export function toggleMark(chart = {}, tooth, code) {
  const cur = marksOf(chart[tooth]);
  const next = cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code];
  const out = { ...chart };
  if (next.length) out[tooth] = next;
  else delete out[tooth];
  return out;
}

export const findingCount = (chart = {}) => Object.values(chart).filter((v) => marksOf(v).length).length;

function toothStyle(marks) {
  if (!marks.length) return undefined;
  const fs = marks.map((c) => byCode[c]);
  const first = fs[0];
  const softs = fs.map((f) => (f.soft === 'transparent' ? '#fff' : f.soft));
  // One finding: its colour. Several: stripes of each colour.
  const background = softs.length === 1 ? softs[0] : `linear-gradient(180deg, ${softs.map((c, i) => `${c} ${(i / softs.length) * 100}% ${((i + 1) / softs.length) * 100}%`).join(', ')})`;
  return {
    background,
    borderColor: first.color + '99',
    borderStyle: marks.length === 1 && first.code === 'M' ? 'dashed' : 'solid',
    color: first.color,
  };
}

function Tooth({ n, value, lower, selected, onClick, index }) {
  const marks = marksOf(value);
  return (
    <motion.button
      type="button"
      className={`tooth ${lower ? 'lower' : ''} ${marks.length ? 'marked' : ''} ${selected ? 'sel' : ''}`}
      style={toothStyle(marks)}
      onClick={() => onClick?.(n)}
      initial={{ opacity: 0, y: lower ? 14 : -14, scale: 0.8 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.15 + index * 0.025, type: 'spring', stiffness: 260, damping: 18 }}
      whileHover={{ y: lower ? 3 : -3, scale: 1.06 }}
      whileTap={{ scale: 0.9 }}
      title={`Tooth ${n}: ${findingLabel(marks)}`}
      aria-label={`Tooth ${n}: ${findingLabel(marks)}`}
    >
      <span>{n}</span>
      {marks.length > 0 && (
        <motion.span key={marks.join()} className="codes" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 15 }}>
          {marks.map((c) => (
            <b key={c} style={{ color: byCode[c].color }}>{c}</b>
          ))}
        </motion.span>
      )}
    </motion.button>
  );
}

function Jaw({ teeth, lower, chart, selected, onTooth, child }) {
  const half = teeth.length / 2;
  const left = teeth.slice(0, half);
  const right = teeth.slice(half);
  return (
    <div className={'jaw' + (child ? ' child' : '')}>
      {left.map((n, i) => (
        <Tooth key={n} n={n} index={i + (lower ? 16 : 0)} lower={lower} value={chart[n]} selected={selected === n} onClick={onTooth} />
      ))}
      <div className="mid" />
      {right.map((n, i) => (
        <Tooth key={n} n={n} index={i + half + (lower ? 16 : 0)} lower={lower} value={chart[n]} selected={selected === n} onClick={onTooth} />
      ))}
    </div>
  );
}

// type: 'adult' (32 permanent teeth), 'child' (20 milk teeth) or 'mixed' (both).
export default function ToothChart({ chart = {}, selected, onTooth, labels = true, type = 'adult' }) {
  const props = { chart, selected, onTooth };
  const divider = <div style={{ height: 2, background: 'var(--line)', margin: '8px auto', maxWidth: 780, borderRadius: 2 }} />;
  return (
    <div className={'chart-box chart-' + type}>
      {labels && <div className="jaw-label">UPPER</div>}
      {type !== 'child' && <Jaw teeth={UPPER} {...props} />}
      {type === 'mixed' && <div className="jaw-sub">Permanent ↑ · Milk teeth ↓</div>}
      {type !== 'adult' && <Jaw teeth={UPPER_CHILD} child {...props} />}
      {divider}
      {type !== 'adult' && <Jaw teeth={LOWER_CHILD} lower child {...props} />}
      {type === 'mixed' && <div className="jaw-sub">Milk teeth ↑ · Permanent ↓</div>}
      {type !== 'child' && <Jaw teeth={LOWER} lower {...props} />}
      {labels && <div className="jaw-label">LOWER</div>}
    </div>
  );
}

// The list of findings under a chart: "36 · Root canal + Crown & bridge".
export function FindingBadges({ chart = {} }) {
  const teeth = Object.keys(chart).filter((t) => marksOf(chart[t]).length);
  return teeth.map((t) => {
    const marks = marksOf(chart[t]);
    const f = byCode[marks[0]];
    return (
      <motion.span key={t} layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="badge" style={{ border: '1px solid ' + f.color + '66', background: f.soft === 'transparent' ? '#fff' : f.soft, color: f.color }}>
        {t} · {findingLabel(marks)}
      </motion.span>
    );
  });
}
