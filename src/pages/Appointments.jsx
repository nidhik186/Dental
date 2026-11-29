import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Card, Icon, Modal, useToast } from '../components/ui.jsx';
import { BookModal } from './Dashboard.jsx';
import { createAppointment, getAppointmentsRange, getPatients, today, updateAppointment } from '../data/store.js';

// Dates are "YYYY-MM-DD" strings in local time.
const toDate = (s) => new Date(s + 'T00:00');
const iso = (d) => d.toLocaleDateString('en-CA');
const addDays = (s, n) => {
  const d = toDate(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const addMonths = (s, n) => {
  const d = toDate(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return iso(d);
};
const weekStart = (s) => addDays(s, -((toDate(s).getDay() + 6) % 7)); // Monday
const monthGridStart = (s) => weekStart(s.slice(0, 8) + '01');
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const chairName = (c) => (c === 'C1' ? 'Chair 1' : c === 'C2' ? 'Chair 2' : c || '—');
const statusClass = (s) => 's-' + s.replace(/\s/g, '').toLowerCase();
const fmt = (s, o) => toDate(s).toLocaleDateString('en-GB', o);
const ACTIVE = ['Booked', 'Waiting', 'In chair'];
const SLOT = 30; // minutes an appointment fills in the week grid
const HOUR_PX = 64;

// What the front desk can do next with an appointment.
const NEXT = {
  Booked: [
    { to: 'Waiting', label: 'Arrived' },
    { to: 'No-show', label: 'No-show', quiet: true },
  ],
  Waiting: [{ to: 'In chair', label: 'Call in' }],
  'In chair': [{ to: 'Done', label: 'Done' }],
};

const VIEWS = [
  ['day', 'Day'],
  ['week', 'Week'],
  ['month', 'Month'],
];

function savedView() {
  try {
    const v = localStorage.getItem('appt-view');
    return VIEWS.some(([k]) => k === v) ? v : 'day';
  } catch {
    return 'day';
  }
}

export default function Appointments() {
  const toast = useToast();
  const [view, setViewState] = useState(savedView);
  const [day, setDay] = useState(today());
  const [appts, setAppts] = useState([]);
  const [patients, setPatients] = useState([]);
  const [book, setBook] = useState(false);
  const [moving, setMoving] = useState(null);
  const [open, setOpen] = useState(null); // appointment id shown in the popup
  const [loading, setLoading] = useState(true);

  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem('appt-view', v);
    } catch {}
  };

  // The date range the current view needs.
  const [from, to] = view === 'month' ? [monthGridStart(day), addDays(monthGridStart(day), 41)] : [weekStart(day), addDays(weekStart(day), 6)];

  async function load() {
    setLoading(true);
    try {
      setAppts(await getAppointmentsRange(from, to));
    } catch {
      setAppts([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [from, to]);

  useEffect(() => {
    getPatients().then(setPatients).catch(() => {});
  }, []);

  // Replace one day's rows with the list the server sent back.
  const mergeDay = (date, dayList) =>
    setAppts((w) => [...w.filter((a) => a.date !== date), ...dayList].sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)));

  async function setStatus(a, status) {
    try {
      if (status === 'In chair') {
        const prev = appts.find((x) => x.date === a.date && x.status === 'In chair' && x.chair === a.chair && x.id !== a.id);
        if (prev) await updateAppointment(prev.id, { status: 'Done' });
      }
      mergeDay(a.date, await updateAppointment(a.id, { status }));
      toast(`${a.name}: ${status}`);
    } catch {}
  }

  async function reschedule(a, date, time) {
    try {
      await updateAppointment(a.id, { date, time, status: 'Booked' });
      await load();
      toast(`${a.name} moved to ${fmt(date, { day: 'numeric', month: 'short' })}, ${time}`);
      setMoving(null);
    } catch {}
  }

  const step = (n) => setDay(view === 'month' ? addMonths(day, n) : addDays(day, view === 'day' ? n : 7 * n));
  const isToday = day === today();
  const label =
    view === 'month'
      ? fmt(day, { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${fmt(from, { day: 'numeric', month: 'short' })} – ${fmt(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : fmt(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const goDay = (d) => {
    setDay(d);
    setView('day');
  };
  const openAppt = appts.find((a) => a.id === open) || null;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="date">{isToday ? 'Today' : fmt(day, { weekday: 'long' })}</div>
          <h1>Appointments</h1>
        </div>
        <motion.button className="btn btn-primary" style={{ height: 44 }} whileHover={{ y: -2 }} onClick={() => setBook(true)}>
          <Icon name="plus" size={16} /> Book appointment
        </motion.button>
      </div>

      <Card delay={0.05} className="appt-bar">
        <div className="appt-toolbar">
          <div className="row" style={{ gap: 8 }}>
            <button className="btn appt-arrow" onClick={() => step(-1)} aria-label={'Previous ' + view}>‹</button>
            <button className="btn" onClick={() => setDay(today())} disabled={isToday}>Today</button>
            <button className="btn appt-arrow" onClick={() => step(1)} aria-label={'Next ' + view}>›</button>
            <b className="appt-label">{label}</b>
          </div>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div className="tabs" role="tablist" aria-label="Calendar view">
              {VIEWS.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={view === k} className={'tab' + (view === k ? ' active' : '')} onClick={() => setView(k)}>
                  {view === k && <motion.div layoutId="apptview" className="tab-bg" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
                  <span>{l}</span>
                </button>
              ))}
            </div>
            <input type="date" className="input appt-date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Go to date" />
          </div>
        </div>
        {view === 'day' && <WeekStrip start={from} day={day} appts={appts} onPick={setDay} />}
      </Card>

      <div style={{ marginTop: 20 }}>
        {view === 'day' && (
          <DayList
            day={day}
            list={appts.filter((a) => a.date === day)}
            loading={loading}
            onStatus={setStatus}
            onMove={setMoving}
            onBook={() => setBook(true)}
          />
        )}
        {view === 'week' && <WeekGrid start={from} appts={appts} onOpen={(a) => setOpen(a.id)} onDay={goDay} />}
        {view === 'month' && <MonthGrid day={day} start={from} appts={appts} onOpen={(a) => setOpen(a.id)} onDay={goDay} />}
      </div>

      <BookModal
        open={book}
        onClose={() => setBook(false)}
        patients={patients}
        onBooked={async (f) => {
          const p = patients.find((x) => x.id === f.patientId);
          if (!p) throw new Error('Choose a patient');
          const dayList = await createAppointment({ date: f.date, time: f.time, patientId: p.id, name: p.name, procedure: f.procedure, doctor: f.doctor, chair: f.chair });
          if (f.date >= from && f.date <= to) mergeDay(f.date, dayList);
          setDay(f.date);
        }}
      />
      <ApptModal
        appt={openAppt}
        onClose={() => setOpen(null)}
        onStatus={setStatus}
        onMove={(a) => {
          setOpen(null);
          setMoving(a);
        }}
      />
      <RescheduleModal appt={moving} onClose={() => setMoving(null)} onSave={reschedule} />
    </>
  );
}

// ---------- Day view ----------
function WeekStrip({ start, day, appts, onPick }) {
  return (
    <div className="appt-days">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => {
        const n = appts.filter((a) => a.date === d && a.status !== 'No-show').length;
        const sel = d === day;
        return (
          <button key={d} className={'appt-day' + (sel ? ' sel' : '') + (d === today() ? ' today' : '')} onClick={() => onPick(d)}>
            {sel && <motion.div layoutId="apptday" className="appt-day-bg" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
            <span className="appt-dow">{fmt(d, { weekday: 'short' })}</span>
            <span className="appt-dnum">{toDate(d).getDate()}</span>
            <span className="appt-dcount">{n ? `${n} appt${n > 1 ? 's' : ''}` : '—'}</span>
          </button>
        );
      })}
    </div>
  );
}

function DayList({ day, list, loading, onStatus, onMove, onBook }) {
  const nav = useNavigate();
  const [filter, setFilter] = useState('All');
  const counts = {
    All: list.length,
    Upcoming: list.filter((a) => ACTIVE.includes(a.status)).length,
    Done: list.filter((a) => a.status === 'Done').length,
    'No-show': list.filter((a) => a.status === 'No-show').length,
  };
  const shown = list.filter((a) => (filter === 'All' ? true : filter === 'Upcoming' ? ACTIVE.includes(a.status) : a.status === filter));
  return (
    <Card delay={0.1}>
      <div className="row between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>{fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        <div className="tabs">
          {Object.keys(counts).map((k) => (
            <button key={k} className={'tab' + (filter === k ? ' active' : '')} onClick={() => setFilter(k)}>
              {filter === k && <motion.div layoutId="appttab" className="tab-bg" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
              <span>{k} · {counts[k]}</span>
            </button>
          ))}
        </div>
      </div>

      {!loading && shown.length === 0 && (
        <div className="appt-empty">
          <div className="muted">{list.length ? 'Nothing in this filter.' : 'No appointments on this day.'}</div>
          <button className="btn" onClick={onBook}><Icon name="plus" size={15} /> Book one</button>
        </div>
      )}

      <div className="appt-list">
        <AnimatePresence mode="popLayout" initial={false}>
          {shown.map((a, i) => (
            <motion.div
              layout
              key={a.id}
              className={'appt-row ' + statusClass(a.status)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i * 0.035, 0.3) } }}
              exit={{ opacity: 0, x: 20, transition: { duration: 0.15 } }}
            >
              <div className="appt-time">{a.time}</div>
              <div className="appt-main" onClick={() => nav('/patients/' + a.patientId)} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && nav('/patients/' + a.patientId)}>
                <div className="pname">{a.name}</div>
                <div className="muted small">{a.procedure} · {chairName(a.chair)} · <span className="pid">{a.patientId}</span></div>
              </div>
              <Badge dot={a.status === 'Waiting' || a.status === 'In chair'}>{a.status}</Badge>
              <Actions a={a} onStatus={onStatus} onMove={onMove} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Card>
  );
}

function Actions({ a, onStatus, onMove }) {
  return (
    <div className="appt-actions">
      {(NEXT[a.status] || []).map((x) => (
        <button key={x.to} className={'btn appt-btn' + (x.quiet ? '' : ' go')} onClick={() => onStatus(a, x.to)}>{x.label}</button>
      ))}
      {(ACTIVE.includes(a.status) || a.status === 'No-show') && (
        <button className="btn appt-btn" onClick={() => onMove(a)}>Reschedule</button>
      )}
    </div>
  );
}

// ---------- Week view: time grid ----------
// Side-by-side lanes for appointments that overlap in time.
function layoutDay(list) {
  const items = list.map((a) => ({ a, s: mins(a.time), e: mins(a.time) + SLOT })).sort((x, y) => x.s - y.s);
  const out = [];
  let group = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = [];
    for (const it of group) {
      let l = lanes.findIndex((end) => end <= it.s);
      if (l < 0) l = lanes.push(0) - 1;
      lanes[l] = it.e;
      it.lane = l;
    }
    for (const it of group) out.push({ ...it, lanes: lanes.length });
    group = [];
  };
  for (const it of items) {
    if (it.s >= groupEnd && group.length) flush();
    group.push(it);
    groupEnd = Math.max(groupEnd, it.e);
  }
  if (group.length) flush();
  return out;
}

function WeekGrid({ start, appts, onOpen, onDay }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const times = appts.map((a) => mins(a.time));
  const first = Math.min(9, ...times.map((m) => Math.floor(m / 60)));
  const last = Math.max(20, ...times.map((m) => Math.ceil((m + SLOT) / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todayStr = today();

  return (
    <Card delay={0.1} className="cal-card">
      <div className="cal-scroll">
        <div className="wk" style={{ '--hours': hours.length, '--hour': HOUR_PX + 'px' }}>
          <div className="wk-corner" />
          {days.map((d) => (
            <button key={d} className={'wk-head' + (d === todayStr ? ' today' : '')} onClick={() => onDay(d)} title="Open this day">
              <span>{fmt(d, { weekday: 'short' })}</span>
              <b>{toDate(d).getDate()}</b>
            </button>
          ))}
          <div className="wk-hours">
            {hours.map((h) => (
              <div key={h} className="wk-hour">{(h % 12 || 12) + (h < 12 ? ' am' : ' pm')}</div>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className={'wk-col' + (d === todayStr ? ' today' : '')}>
              {d === todayStr && nowMin >= first * 60 && nowMin <= last * 60 && (
                <div className="wk-now" style={{ top: ((nowMin - first * 60) / 60) * HOUR_PX }} />
              )}
              {layoutDay(appts.filter((a) => a.date === d)).map(({ a, s, lane, lanes }) => (
                <motion.button
                  key={a.id}
                  className={'wk-ev ' + statusClass(a.status)}
                  style={{ top: ((s - first * 60) / 60) * HOUR_PX + 1, height: (SLOT / 60) * HOUR_PX - 3, left: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)` }}
                  onClick={() => onOpen(a)}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileHover={{ y: -1 }}
                  title={`${a.time} ${a.name} · ${a.procedure} · ${a.status}`}
                >
                  <b>{a.time}</b> {a.name}
                </motion.button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <Legend />
    </Card>
  );
}

// ---------- Month view ----------
function MonthGrid({ day, start, appts, onOpen, onDay }) {
  const month = day.slice(0, 7);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  // Drop a 6th row that is entirely next month.
  const rows = cells.slice(35).every((d) => d.slice(0, 7) !== month) ? cells.slice(0, 35) : cells;
  const todayStr = today();
  const MAX = 3;
  return (
    <Card delay={0.1} className="cal-card">
      <div className="mo">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="mo-dow">{d}</div>
        ))}
        {rows.map((d) => {
          const list = appts.filter((a) => a.date === d);
          const out = d.slice(0, 7) !== month;
          return (
            <div
              key={d}
              className={'mo-cell' + (out ? ' out' : '') + (d === todayStr ? ' today' : '') + (d === day ? ' sel' : '')}
              onClick={() => onDay(d)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onDay(d)}
              aria-label={`${fmt(d, { day: 'numeric', month: 'long' })}: ${list.length} appointments`}
            >
              <div className="mo-num">{toDate(d).getDate()}</div>
              <div className="mo-evs">
                {list.slice(0, MAX).map((a) => (
                  <button
                    key={a.id}
                    className={'mo-ev ' + statusClass(a.status)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(a);
                    }}
                    title={`${a.time} ${a.name} · ${a.procedure} · ${a.status}`}
                  >
                    <b>{a.time}</b> {a.name}
                  </button>
                ))}
                {list.length > MAX && <div className="mo-more">+{list.length - MAX} more</div>}
              </div>
              {list.length > 0 && <div className="mo-dots" aria-hidden="true">{list.length}</div>}
            </div>
          );
        })}
      </div>
      <Legend />
    </Card>
  );
}

function Legend() {
  return (
    <div className="cal-legend">
      {['Booked', 'Waiting', 'In chair', 'Done', 'No-show'].map((s) => (
        <span key={s}><i className={'cal-dot ' + statusClass(s)} /> {s}</span>
      ))}
    </div>
  );
}

// ---------- Popups ----------
function ApptModal({ appt, onClose, onStatus, onMove }) {
  const nav = useNavigate();
  return (
    <Modal open={Boolean(appt)} onClose={onClose} title={appt ? appt.name : ''}>
      {appt && (
        <div className="grid" style={{ gap: 14, marginTop: 8 }}>
          <div className="appt-info">
            <div><span className="muted small">When</span><b>{fmt(appt.date, { weekday: 'short', day: 'numeric', month: 'short' })}, {appt.time}</b></div>
            <div><span className="muted small">Procedure</span><b>{appt.procedure}</b></div>
            <div><span className="muted small">Chair</span><b>{chairName(appt.chair)}</b></div>
            <div><span className="muted small">Status</span><Badge dot={appt.status === 'Waiting' || appt.status === 'In chair'}>{appt.status}</Badge></div>
          </div>
          <Actions a={appt} onStatus={onStatus} onMove={onMove} />
          <button className="btn" onClick={() => nav('/patients/' + appt.patientId)}>Open patient record ({appt.patientId})</button>
        </div>
      )}
    </Modal>
  );
}

function RescheduleModal({ appt, onClose, onSave }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  useEffect(() => {
    if (appt) {
      setDate(appt.date < today() ? today() : appt.date);
      setTime(appt.time);
    }
  }, [appt]);
  return (
    <Modal open={Boolean(appt)} onClose={onClose} title={appt ? `Reschedule ${appt.name}` : ''}>
      <div className="grid" style={{ gap: 12, marginTop: 10 }}>
        <div className="row">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="rs-date">Date</label>
            <input id="rs-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="rs-time">Time</label>
            <input id="rs-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
        <button className="btn btn-primary" disabled={!date || !time} onClick={() => onSave(appt, date, time)}>Move appointment</button>
      </div>
    </Modal>
  );
}
