import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
// Milk (primary) teeth, FDI numbering.
export const UPPER_CHILD = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
export const LOWER_CHILD = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
const ROWS = [UPPER, LOWER, UPPER_CHILD, LOWER_CHILD];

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
  { code: 'S', label: 'Scaling', color: '#15803d', soft: '#dcfce7' },
  { code: 'Mo', label: 'Mobile', color: '#0369a1', soft: '#e0f2fe' },
  { code: 'M', label: 'Missing', color: '#7b8c90', soft: 'transparent' },
];
const byCode = Object.fromEntries(FINDINGS.map((f) => [f.code, f]));
const BRIDGE_COLOR = '#a36a00';
export const DEFAULT_IMPLANT = 'Osstem TS';
const IMPLANT_SYSTEMS = ['Osstem TS', 'Osstem SS', 'Osstem MS', 'Dentium SuperLine', 'Dentium Implantium', 'MIS C1', 'MIS Seven', 'Nobel Biocare', 'Straumann BLT', 'Adin Touareg', 'Alpha-Bio', 'Bioline', 'Noris Tuff', 'Megagen AnyRidge'];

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

// ---------- Bridges: a span of teeth in one jaw, e.g. [24, 25, 26, 27] ----------
const rowOf = (n) => ROWS.find((r) => r.includes(Number(n)));
export function bridgeBetween(a, b) {
  const row = rowOf(a);
  if (!row || !row.includes(Number(b)) || Number(a) === Number(b)) return null;
  const [i, j] = [row.indexOf(Number(a)), row.indexOf(Number(b))].sort((x, y) => x - y);
  return row.slice(i, j + 1);
}
export const bridgeLabel = (b) => `${b[0]}–${b[b.length - 1]} (${b.length} units)`;
export const bridgeOf = (bridges = [], n) => bridges.find((b) => b.includes(Number(n)));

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

function Tooth({ n, value, lower, selected, onClick, index, bridgeRole, tempBridge, anchor, dim }) {
  const marks = marksOf(value);
  return (
    <motion.button
      type="button"
      className={`tooth ${lower ? 'lower' : ''} ${marks.length ? 'marked' : ''} ${selected ? 'sel' : ''} ${bridgeRole ? 'br br-' + bridgeRole + (tempBridge ? ' br-temp' : '') : ''} ${anchor ? 'br-anchor' : ''} ${dim ? 'dim' : ''}`}
      style={toothStyle(marks)}
      onClick={() => onClick?.(n)}
      initial={{ opacity: 0, y: lower ? 14 : -14, scale: 0.8 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.15 + index * 0.025, type: 'spring', stiffness: 260, damping: 18 }}
      whileHover={{ y: lower ? 3 : -3, scale: 1.06 }}
      whileTap={{ scale: 0.9 }}
      title={`Tooth ${n}: ${findingLabel(marks)}${bridgeRole ? (tempBridge ? ' · part of a temporary bridge' : ' · part of a bridge') : ''}`}
      aria-label={`Tooth ${n}: ${findingLabel(marks)}${bridgeRole ? (tempBridge ? ', part of a temporary bridge' : ', part of a bridge') : ''}`}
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

function Jaw({ teeth, lower, chart, selected, onTooth, child, bridges = [], tempBridges = [], anchor, dimOthers }) {
  const half = teeth.length / 2;
  const role = (n) => {
    const b = [...bridges, ...tempBridges].find((x) => x.includes(n) && teeth.includes(x[0]));
    if (!b) return null;
    return n === b[0] ? 'start' : n === b[b.length - 1] ? 'end' : 'mid';
  };
  // The gap in the middle of the jaw is bridged when both sides belong to one bridge.
  const midBridged = bridges.some((b) => b.includes(teeth[half - 1]) && b.includes(teeth[half]));
  const midTemp = !midBridged && tempBridges.some((b) => b.includes(teeth[half - 1]) && b.includes(teeth[half]));
  const isTemp = (n) => !bridges.some((x) => x.includes(n)) && tempBridges.some((x) => x.includes(n));
  const tooth = (n, i) => (
    <Tooth
      key={n}
      n={n}
      index={i + (lower ? 16 : 0)}
      lower={lower}
      value={chart[n]}
      selected={selected === n}
      onClick={onTooth}
      bridgeRole={role(n)}
      tempBridge={isTemp(n)}
      anchor={anchor === n}
      dim={dimOthers && !dimOthers(n)}
    />
  );
  return (
    <div className={'jaw' + (child ? ' child' : '') + (lower ? ' jaw-lower' : ' jaw-upper')}>
      {teeth.slice(0, half).map((n, i) => tooth(n, i))}
      <div className={'mid' + (midBridged ? ' br' : midTemp ? ' br br-temp' : '')} />
      {teeth.slice(half).map((n, i) => tooth(n, i + half))}
    </div>
  );
}

// type: 'adult' (32 permanent teeth), 'child' (20 milk teeth) or 'mixed' (both).
export default function ToothChart({ chart = {}, selected, onTooth, labels = true, type = 'adult', bridges = [], tempBridges = [], anchor, dimOthers, className = '' }) {
  const props = { chart, selected, onTooth, bridges, tempBridges, anchor, dimOthers };
  const divider = <div style={{ height: 2, background: 'var(--line)', margin: '8px auto', maxWidth: 780, borderRadius: 2 }} />;
  return (
    <div className={'chart-box chart-' + type + ' ' + className}>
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

// ---------- Editor: chart + clickable tools + bridges + implant chart ----------
// data = { chart, bridges, implants }; onChange(patch) gets only what changed.
const IMPLANT_STAGES = ['Planned', 'Placed', 'Healing', 'Loaded'];

export function ChartEditor({ data, onChange, type, autoType, onType, selected, onSelect, labels = true }) {
  const chart = data.chart || {};
  const bridges = data.bridges || [];
  const tempBridges = data.tempBridges || [];
  const implants = data.implants || {};
  const [tool, setTool] = useState(null); // finding code, 'bridge', 'tbridge', or null (just look)

  // Every newly marked implant starts as Osstem TS (editable in the implant table).
  const change = (patch) => {
    if (patch.chart) {
      const cur = data.implants || {};
      const add = {};
      for (const t of Object.keys(patch.chart)) {
        if (marksOf(patch.chart[t]).includes('I') && !cur[t]?.system) add[t] = { stage: 'Planned', ...(cur[t] || {}), system: DEFAULT_IMPLANT };
      }
      if (Object.keys(add).length) patch = { ...patch, implants: { ...cur, ...(patch.implants || {}), ...add } };
    }
    onChange(patch);
  };
  const [anchor, setAnchor] = useState(null);
  const [msg, setMsg] = useState('');
  const [implMode, setImplMode] = useState('one'); // 'one' tooth at a time, or a 'range'
  const [implAnchor, setImplAnchor] = useState(null);
  const [implMsg, setImplMsg] = useState('');
  const implantTeeth = Object.keys(chart).filter((t) => marksOf(chart[t]).includes('I')).map(Number);

  const pick = (t) => {
    setTool(tool === t ? null : t);
    setAnchor(null);
    setMsg('');
  };

  function tap(n) {
    onSelect?.(n);
    if (!tool) return;
    if (tool !== 'bridge' && tool !== 'tbridge') {
      change({ chart: toggleMark(chart, n, tool) });
      return;
    }
    const temp = tool === 'tbridge';
    const word = temp ? 'temporary bridge' : 'bridge';
    if (anchor == null) {
      setAnchor(n);
      setMsg(`Tooth ${n} picked. Now tap the last tooth of the ${word} (same jaw).`);
      return;
    }
    const span = bridgeBetween(anchor, n);
    if (!span) {
      setMsg('Pick the last tooth in the same jaw row as tooth ' + anchor + '.');
      return;
    }
    // A new bridge replaces any bridge (temporary or permanent) on the same teeth.
    const clear = (list) => list.filter((b) => !b.some((t) => span.includes(t)));
    change(temp ? { tempBridges: [...clear(tempBridges), span], bridges: clear(bridges) } : { bridges: [...clear(bridges), span], tempBridges: clear(tempBridges) });
    setAnchor(null);
    setMsg(`${temp ? 'Temp bridge' : 'Bridge'} ${bridgeLabel(span)} added. Mark the pontic teeth with “Pontic” if needed.`);
  }

  const hint = tool === 'bridge' || tool === 'tbridge'
    ? msg || `Tap the first tooth of the ${tool === 'tbridge' ? 'temporary bridge' : 'bridge'}, then the last tooth.`
    : tool
      ? `Tap teeth to add or remove “${byCode[tool].label}”. Tap the button again to stop.`
      : 'Pick a finding below, then tap teeth. Or tap a tooth to see its details.';

  // Implant chart: tap a tooth to add/remove an implant, or pick a range.
  function tapImplant(n) {
    onSelect?.(n);
    if (implMode === 'one') {
      change({ chart: toggleMark(chart, n, 'I') });
      setImplMsg('');
      return;
    }
    if (implAnchor == null) {
      setImplAnchor(n);
      setImplMsg(`Tooth ${n} picked. Now tap the last tooth of the range (same jaw).`);
      return;
    }
    const span = implAnchor === n ? [n] : bridgeBetween(implAnchor, n);
    if (!span) {
      setImplMsg('Pick the last tooth in the same jaw row as tooth ' + implAnchor + '.');
      return;
    }
    // If every tooth in the range already has an implant, the range removes them; otherwise it adds.
    const allHave = span.every((t) => marksOf(chart[t]).includes('I'));
    let next = chart;
    for (const t of span) if (marksOf(next[t]).includes('I') === allHave) next = toggleMark(next, t, 'I');
    change({ chart: next });
    setImplAnchor(null);
    setImplMsg(`${allHave ? 'Removed implants from' : 'Implants marked on'} ${span.length > 1 ? `${span[0]}–${span[span.length - 1]} (${span.length} teeth)` : 'tooth ' + span[0]}.`);
  }

  // Every tooth shown for the current chart type (for full-mouth scaling).
  const allTeeth = type === 'child' ? [...UPPER_CHILD, ...LOWER_CHILD] : type === 'mixed' ? [...UPPER, ...UPPER_CHILD, ...LOWER_CHILD, ...LOWER] : [...UPPER, ...LOWER];
  const fullMouth = allTeeth.every((t) => marksOf(chart[t]).includes('S'));
  function toggleFullMouth() {
    let next = chart;
    for (const t of allTeeth) if (marksOf(next[t]).includes('S') === fullMouth) next = toggleMark(next, t, 'S');
    change({ chart: next });
  }

  const setImplant = (t, k, v) => onChange({ implants: { ...implants, [t]: { ...(implants[t] || {}), [k]: v } } });

  return (
    <div className="chart-editor">
      {onType && <ChartTypeSwitch value={type} auto={autoType} onChange={onType} />}
      <ToothChart type={type} chart={chart} bridges={bridges} tempBridges={tempBridges} anchor={anchor} selected={selected} onTooth={tap} labels={labels} />

      <div className={'chart-hint' + (tool ? ' on' : '')} role="status">{hint}</div>
      <div className="legend chart-tools" role="toolbar" aria-label="Chart tools">
        {FINDINGS.map((x) => (
          <motion.button
            key={x.code}
            type="button"
            className={'lg' + (tool === x.code ? ' on' : '')}
            aria-pressed={tool === x.code}
            onClick={() => pick(x.code)}
            whileTap={{ scale: 0.94 }}
          >
            <span className="sw" style={{ borderColor: x.color, background: tool === x.code ? x.color : x.soft }} />
            {x.label} ({x.code})
          </motion.button>
        ))}
        {tool === 'S' && (
          <motion.button type="button" className="lg lg-full" onClick={toggleFullMouth} whileTap={{ scale: 0.94 }} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
            {fullMouth ? 'Remove full-mouth scaling' : '＋ Full mouth scaling'}
          </motion.button>
        )}
        <motion.button type="button" className={'lg lg-bridge' + (tool === 'bridge' ? ' on' : '')} aria-pressed={tool === 'bridge'} onClick={() => pick('bridge')} whileTap={{ scale: 0.94 }}>
          <span className="sw-bridge" style={{ background: BRIDGE_COLOR }} /> Bridge (span)
        </motion.button>
        <motion.button type="button" className={'lg lg-bridge' + (tool === 'tbridge' ? ' on' : '')} aria-pressed={tool === 'tbridge'} onClick={() => pick('tbridge')} whileTap={{ scale: 0.94 }}>
          <span className="sw-bridge temp" /> Temp bridge
        </motion.button>
      </div>

      {bridges.length + tempBridges.length > 0 && (
        <div className="bridge-list">
          <span className="muted small">Bridges:</span>
          {bridges.map((b) => (
            <span key={b.join('-')} className="bridge-chip">
              {bridgeLabel(b)}
              <button type="button" aria-label={`Remove bridge ${bridgeLabel(b)}`} title="Remove bridge" onClick={() => onChange({ bridges: bridges.filter((x) => x !== b) })}>×</button>
            </span>
          ))}
          {tempBridges.map((b) => (
            <span key={'t' + b.join('-')} className="bridge-chip temp">
              Temp {bridgeLabel(b)}
              <button type="button" aria-label={`Remove temporary bridge ${bridgeLabel(b)}`} title="Remove temporary bridge" onClick={() => onChange({ tempBridges: tempBridges.filter((x) => x !== b) })}>×</button>
            </span>
          ))}
        </div>
      )}

      <AnimatePresence initial={false}>
        {(tool === 'I' || implantTeeth.length > 0) && (
          <motion.div className="implant-panel" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <b className="implant-title">Implant chart{implantTeeth.length ? ` · ${implantTeeth.length} implant${implantTeeth.length > 1 ? 's' : ''}` : ''}</b>
              <div className="impl-mode" role="radiogroup" aria-label="How tapping marks implants">
                {[['one', 'One tooth'], ['range', 'Range of teeth']].map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={implMode === k}
                    className={'impl-mode-btn' + (implMode === k ? ' on' : '')}
                    onClick={() => {
                      setImplMode(k);
                      setImplAnchor(null);
                      setImplMsg('');
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="chart-hint on" role="status" style={{ margin: '8px 2px 0' }}>
              {implMsg || (implMode === 'one' ? 'Tap a tooth to add or remove an implant.' : 'Tap the first tooth, then the last tooth, e.g. 44 then 46. Tapping a range that already has implants removes them.')}
            </div>
            <ToothChart
              type={type}
              labels={false}
              className="implant-view"
              chart={Object.fromEntries(implantTeeth.map((t) => [t, ['I']]))}
              dimOthers={(n) => implantTeeth.includes(n)}
              anchor={implAnchor}
              onTooth={tapImplant}
              selected={selected}
            />
            <datalist id="implant-systems">
              {IMPLANT_SYSTEMS.map((x) => <option key={x} value={x} />)}
            </datalist>
            {implantTeeth.length > 0 && (
              <div className="table-scroll">
                <table className="tbl tbl-stack implant-tbl">
                  <thead>
                    <tr><th>Tooth</th><th>Implant system / brand</th><th>Size (Ø × L mm)</th><th>Placed on</th><th>Stage</th></tr>
                  </thead>
                  <tbody>
                    {implantTeeth.sort((a, b) => a - b).map((t) => {
                      const im = implants[t] || {};
                      return (
                        <tr key={t}>
                          <td className="time c-tooth"><span className="m-only muted small">Tooth </span>{t}</td>
                          <td className="c-sys"><input className="input sm" list="implant-systems" key={'sys' + t + (im.system || '')} defaultValue={im.system || DEFAULT_IMPLANT} placeholder="Type or pick a system" onBlur={(e) => e.target.value.trim() !== (im.system || '') && setImplant(t, 'system', e.target.value.trim())} aria-label={`Implant system for tooth ${t}`} /></td>
                          <td className="c-size"><input className="input sm" defaultValue={im.size || ''} placeholder="e.g. 4.0 × 10" onBlur={(e) => e.target.value !== (im.size || '') && setImplant(t, 'size', e.target.value.trim())} aria-label={`Implant size for tooth ${t}`} /></td>
                          <td className="c-placed"><input className="input sm" type="date" value={im.placed || ''} onChange={(e) => setImplant(t, 'placed', e.target.value)} aria-label={`Placed date for tooth ${t}`} /></td>
                          <td className="c-stage">
                            <select className="input sm" value={im.stage || 'Planned'} onChange={(e) => setImplant(t, 'stage', e.target.value)} aria-label={`Stage for tooth ${t}`}>
                              {IMPLANT_STAGES.map((s) => <option key={s}>{s}</option>)}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
