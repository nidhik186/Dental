// ---------------------------------------------------------------------------
// Data layer. Every screen goes through these async functions.
//
// "database" mode: the API server (server/index.js) is running and has a
//   MONGODB_URI. All data is stored in MongoDB.
// "demo" mode: no server or no MONGODB_URI yet. Data is kept in this browser
//   (localStorage) with demo patients, so the app still works.
// ---------------------------------------------------------------------------

import { seedPatients, seedAppointments, seedCollections, seedOtherDays, seedCosts, seedInvoices } from './seed.js';

// ---------- Mode detection ----------
let modePromise = null;
let current = { mode: 'checking', auth: false, loggedIn: true, db: '' };
const listeners = new Set();

function setStatus(s) {
  current = { ...current, ...s };
  listeners.forEach((fn) => fn(current));
}

export const getStatus = () => current;
export function onStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function detectMode(force = false) {
  if (modePromise && !force) return modePromise;
  // Retry a few times first: the server may be restarting or waking up.
  const health = async (tries = 3) => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch('/api/health', { credentials: 'same-origin' });
        if (r.ok) return r.json();
        throw new Error('health ' + r.status);
      } catch (e) {
        if (i >= tries - 1) throw e;
        await new Promise((ok) => setTimeout(ok, 1200));
      }
    }
  };
  modePromise = health()
    .then((h) => {
      const mode = h.configured ? 'database' : 'demo';
      setStatus({ mode, auth: h.auth, loggedIn: h.loggedIn, db: h.db, maxUpload: h.maxUpload, demoDb: h.demoDb });
      return mode;
    })
    .catch(() => {
      // Demo mode only on your own computer. On the live site a broken server
      // must show an error, not quietly save patients in the browser.
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
      const mode = local ? 'demo' : 'offline';
      setStatus({ mode, auth: false, loggedIn: local, db: '' });
      return mode;
    });
  return modePromise;
}

const isDb = async () => (await detectMode()) === 'database';

// Shows errors as toasts (App.jsx listens for this event).
function report(message) {
  window.dispatchEvent(new CustomEvent('dc-error', { detail: message }));
}

async function api(path, opts = {}) {
  const init = { credentials: 'same-origin', ...opts, headers: { ...(opts.headers || {}) } };
  if (opts.body && !(opts.body instanceof FormData)) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  let res;
  try {
    res = await fetch('/api' + path, init);
  } catch {
    report('Cannot reach the server. Check your internet connection.');
    throw new Error('Network error');
  }
  if (res.status === 401) {
    setStatus({ loggedIn: false });
    throw new Error('Please log in');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error || 'Something went wrong';
    report(msg);
    throw new Error(msg);
  }
  return data;
}

export async function login(password) {
  const res = await fetch('/api/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Login failed');
  setStatus({ loggedIn: true });
  return true;
}

export async function logout() {
  await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  setStatus({ loggedIn: false });
}

// "YYYY-MM-DD" in the computer's local time.
export const today = () => new Date().toLocaleDateString('en-CA');

// ---------- Demo mode (localStorage) ----------
const KEY = 'dental-clinic-db-v1';

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw);
      // Keep the demo schedule (ids a1–a10) on today's date so it never looks empty.
      for (const a of db.appointments || []) if (/^a\d+$/.test(a.id)) a.date = today();
      return db;
    }
  } catch {}
  const dayFrom = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA');
  const db = {
    patients: seedPatients,
    appointments: [
      ...seedAppointments.map((a) => ({ ...a, date: today() })),
      ...seedOtherDays.map(({ day, ...a }) => ({ ...a, date: dayFrom(day) })),
    ],
    collections: seedCollections,
    costs: seedCosts.map(({ day, due, ...c }, i) => ({ ...c, id: 'cd' + i, date: dayFrom(day), due: due == null ? '' : dayFrom(due) })),
    invoices: seedInvoices
      .map(({ day, ...inv }, i) => ({ ...inv, no: i + 1, id: 'INV-' + String(i + 1).padStart(5, '0'), date: dayFrom(day), items: inv.items.map((it) => ({ ...it, amount: it.qty * it.rate })), subtotal: inv.items.reduce((s, it) => s + it.qty * it.rate, 0), total: inv.items.reduce((s, it) => s + it.qty * it.rate, 0) - (inv.discount || 0) }))
      .reverse(),
    nextInvoice: seedInvoices.length,
    nextId: 134,
  };
  save(db);
  return db;
}

function save(db) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
}

const delay = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 120));
const dayAppts = (db, date) => db.appointments.filter((a) => (a.date || today()) === date).sort((x, y) => x.time.localeCompare(y.time));

// ---------- Patients ----------
export async function getPatients(q = '') {
  if (await isDb()) return api('/patients' + (q ? '?q=' + encodeURIComponent(q) : ''));
  return delay(load().patients);
}

export async function getPatient(id) {
  if (await isDb()) {
    try {
      return await api('/patients/' + encodeURIComponent(id));
    } catch {
      return null;
    }
  }
  return delay(load().patients.find((p) => p.id === id) || null);
}

export async function createPatient(data) {
  if (await isDb()) return api('/patients', { method: 'POST', body: data });
  const db = load();
  const id = 'PT-' + String(db.nextId).padStart(5, '0');
  db.nextId += 1;
  const patient = { status: 'New', since: today(), plan: [], paid: 0, visits: [], files: [], ...data, id };
  db.patients.unshift(patient);
  save(db);
  return delay(patient);
}

export async function updatePatient(id, patch) {
  if (await isDb()) {
    const { paid, ...rest } = patch; // payments go through addPayment()
    return api('/patients/' + encodeURIComponent(id), { method: 'PATCH', body: rest });
  }
  const db = load();
  const i = db.patients.findIndex((p) => p.id === id);
  if (i < 0) throw new Error('Patient not found');
  db.patients[i] = { ...db.patients[i], ...patch };
  save(db);
  return delay(db.patients[i]);
}

export async function deletePatient(id) {
  if (await isDb()) {
    try {
      return await api('/patients/' + encodeURIComponent(id), { method: 'DELETE' });
    } catch (e) {
      // A plain "Not found" means the server is older than this screen (server/api.js not updated).
      if (e.message === 'Not found') report('Delete is not available on the server yet. Upload the latest server/api.js and try again.');
      throw e;
    }
  }
  const db = load();
  db.patients = db.patients.filter((p) => p.id !== id);
  db.appointments = db.appointments.filter((a) => a.patientId !== id);
  save(db);
  return delay({ ok: true });
}

// ---------- Payments ----------
// extra: { date: 'YYYY-MM-DD' (past dates only), note }
export async function addPayment(id, amount, mode, extra = {}) {
  if (await isDb()) return api(`/patients/${encodeURIComponent(id)}/payments`, { method: 'POST', body: { amount, mode, ...extra } });
  const db = load();
  const p = db.patients.find((x) => x.id === id);
  if (!p) throw new Error('Patient not found');
  p.paid = (p.paid || 0) + Number(amount);
  const last = db.collections[db.collections.length - 1];
  if (last) last.amount += Number(amount);
  save(db);
  return delay(p);
}

// Correct or remove one payment (payId comes from the payments lists).
export async function updatePayment(payId, patch) {
  if (await isDb()) return api('/payments/' + encodeURIComponent(payId), { method: 'PATCH', body: patch });
  throw new Error('Not available in demo mode');
}
export async function deletePayment(payId) {
  if (await isDb()) return api('/payments/' + encodeURIComponent(payId), { method: 'DELETE' });
  throw new Error('Not available in demo mode');
}
// { patientId: 'YYYY-MM-DD' } of each patient's latest payment.
export async function getLastPaid() {
  if (await isDb()) return api('/payments-last');
  return {};
}

export async function getPayments(id) {
  if (await isDb()) return api(`/patients/${encodeURIComponent(id)}/payments`);
  return [];
}

export async function getCollections() {
  if (await isDb()) return api('/collections?days=7');
  return delay(load().collections);
}

// ---------- Appointments ----------
// Returns the appointments for one day (today by default), sorted by time.
export async function getAppointments(date = today()) {
  if (await isDb()) return api('/appointments?date=' + date);
  return delay(dayAppts(load(), date));
}

// All appointments from one date to another (inclusive), for the week view.
export async function getAppointmentsRange(from, to) {
  if (await isDb()) return api(`/appointments?from=${from}&to=${to}`);
  const list = load().appointments.filter((a) => (a.date || today()) >= from && (a.date || today()) <= to);
  return delay(list.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)));
}

export async function getPatientAppointments(patientId) {
  if (await isDb()) return api('/appointments?patientId=' + encodeURIComponent(patientId));
  return delay(load().appointments.filter((a) => a.patientId === patientId));
}

// Returns the updated list for that appointment's day.
export async function updateAppointment(id, patch) {
  if (await isDb()) return api('/appointments/' + encodeURIComponent(id), { method: 'PATCH', body: patch });
  const db = load();
  const a = db.appointments.find((x) => x.id === id);
  if (a) Object.assign(a, patch);
  save(db);
  return delay(dayAppts(db, a?.date || today()));
}

// a = { date, time: 'HH:MM', patientId, name, procedure, doctor, chair }
// Returns the updated list for that day.
export async function createAppointment(a) {
  const date = a.date || today();
  if (await isDb()) return api('/appointments', { method: 'POST', body: { ...a, date } });
  const db = load();
  db.appointments.push({ id: 'n' + Date.now(), status: 'Booked', ...a, date });
  save(db);
  return delay(dayAppts(db, date));
}

// ---------- Files (X-rays, reports) ----------
// files: File objects from an <input type="file"> or drag-and-drop.
// Phone photos are often 3-8 MB. Large images are resized (longest side 2200 px,
// JPEG 85%) before upload: still sharp enough to read a case paper, and under
// the hosting upload limit. Anything that can't be decoded is sent as it is.
export async function shrinkImage(file, maxSide = 2200, quality = 0.85) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size < 1.2 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}

// category: 'Case paper' | 'X-ray' | 'Report' | 'Photo' | 'Other'
export async function uploadFiles(id, files, category = 'Other') {
  const list = await Promise.all([...files].map((f) => shrinkImage(f)));
  if (!list.length) return getPatient(id);
  if (await isDb()) {
    // One file per request (hosting limits like Vercel's 4.5 MB per request).
    const max = current.maxUpload || 25 * 1024 * 1024;
    let patient = null;
    for (const f of list) {
      if (f.size > max) {
        report(`${f.name} is larger than ${Math.round(max / 1048576)} MB and was not uploaded`);
        continue;
      }
      const fd = new FormData();
      fd.append('category', category);
      fd.append('files', f);
      patient = await api(`/patients/${encodeURIComponent(id)}/files`, { method: 'POST', body: fd });
    }
    return patient || getPatient(id);
  }
  // Demo mode only keeps the file names.
  const db = load();
  const p = db.patients.find((x) => x.id === id);
  if (!p) throw new Error('Patient not found');
  p.files = [...(p.files || []), ...list.map((x) => ({ name: x.name, size: x.size, type: x.type, date: today(), kind: 'file', category }))];
  save(db);
  return delay(p);
}

// Profile picture: cropped to a centred square and resized to 512 px before upload.
async function squarePhoto(file, size = 512) {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  bmp.close?.();
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not read the photo'))), 'image/jpeg', 0.88));
}

export async function setPatientPhoto(id, file) {
  let blob;
  try {
    blob = await squarePhoto(file);
  } catch {
    report('That photo could not be read. Try a JPG or PNG.');
    throw new Error('Bad image');
  }
  if (await isDb()) {
    const fd = new FormData();
    fd.append('photo', new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
    return api(`/patients/${encodeURIComponent(id)}/photo`, { method: 'POST', body: fd });
  }
  // Demo mode: keep the small picture in this browser.
  const url = await new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.readAsDataURL(blob);
  });
  const db = load();
  const p = db.patients.find((x) => x.id === id);
  if (!p) throw new Error('Patient not found');
  p.photo = { url, date: today() };
  save(db);
  return delay(p);
}

export async function removePatientPhoto(id) {
  if (await isDb()) return api(`/patients/${encodeURIComponent(id)}/photo`, { method: 'DELETE' });
  const db = load();
  const p = db.patients.find((x) => x.id === id);
  if (p) delete p.photo;
  save(db);
  return delay(p);
}

export async function deleteFile(id, fileId) {
  if (await isDb()) return api(`/patients/${encodeURIComponent(id)}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
  return getPatient(id);
}

// ---------- Costs: type is 'material' or 'lab' ----------
// Lab entries can also carry: patientId, patientName, lab, ref, tooth, status, due.
export async function getCosts(type, patientId) {
  if (await isDb()) return api('/costs/' + type + (patientId ? '?patientId=' + encodeURIComponent(patientId) : ''));
  const db = load();
  return delay((db.costs || []).filter((c) => c.type === type && (!patientId || c.patientId === patientId)));
}

export async function addCost(type, data) {
  if (await isDb()) return api('/costs/' + type, { method: 'POST', body: data });
  const db = load();
  const cost = { status: type === 'lab' ? 'Sent' : '', ...data, id: 'c' + Date.now(), type, name: data.name.trim(), price: Number(data.price), date: data.date || today() };
  db.costs = [cost, ...(db.costs || [])];
  save(db);
  return delay(cost);
}

export async function updateCost(type, id, patch) {
  if (await isDb()) return api(`/costs/${type}/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
  const db = load();
  const c = (db.costs || []).find((x) => x.id === id);
  if (c) Object.assign(c, patch);
  save(db);
  return delay(c);
}

// Payments between two dates (inclusive), for Reports. Demo mode has none.
export async function getPaymentsRange(from, to) {
  if (await isDb()) return api(`/payments?from=${from}&to=${to}`);
  return [];
}

export async function deleteCost(type, id) {
  if (await isDb()) return api(`/costs/${type}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const db = load();
  db.costs = (db.costs || []).filter((c) => c.id !== id);
  save(db);
  return null;
}

// ---------- Invoices ----------
// inv = { date, title, name, patientId, items: [{ description, detail, qty, rate }], discount, paid, mode, notes }
const invTotal = (items) => items.reduce((s, it) => s + (Number(it.amount) || 0), 0);

export async function getInvoices(patientId) {
  if (await isDb()) return api('/invoices' + (patientId ? '?patientId=' + encodeURIComponent(patientId) : ''));
  const list = load().invoices || [];
  return delay(patientId ? list.filter((i) => i.patientId === patientId) : list);
}

export async function getInvoice(id) {
  if (await isDb()) {
    try {
      return await api('/invoices/' + encodeURIComponent(id));
    } catch {
      return null;
    }
  }
  return delay((load().invoices || []).find((i) => i.id === id) || null);
}

export async function saveInvoice(inv) {
  if (await isDb()) {
    return inv.id
      ? api('/invoices/' + encodeURIComponent(inv.id), { method: 'PATCH', body: inv })
      : api('/invoices', { method: 'POST', body: inv });
  }
  const { invoiceTotals, lineAmount } = await import('./invoice.js');
  const db = load();
  db.invoices = db.invoices || [];
  const items = inv.items
    .filter((it) => it.description && lineAmount(it) > 0)
    .map((it) => ({ ...it, qty: Number(it.qty) || 0, rate: Number(it.rate) || 0, amount: lineAmount(it) }));
  if (!items.length) {
    report('Add at least one item with an amount');
    throw new Error('Add at least one item with an amount');
  }
  const t = invoiceTotals({ ...inv, items });
  const data = { ...inv, items, subtotal: t.subtotal, discount: t.discount, total: t.total, paid: t.paid, date: inv.date || today() };
  let saved;
  if (inv.id) {
    const i = db.invoices.findIndex((x) => x.id === inv.id);
    saved = db.invoices[i] = { ...db.invoices[i], ...data };
  } else {
    db.nextInvoice = (db.nextInvoice || 0) + 1;
    saved = { ...data, no: db.nextInvoice, id: 'INV-' + String(db.nextInvoice).padStart(5, '0') };
    db.invoices.unshift(saved);
  }
  save(db);
  return delay(saved);
}

export async function deleteInvoice(id) {
  if (await isDb()) return api('/invoices/' + encodeURIComponent(id), { method: 'DELETE' });
  const db = load();
  db.invoices = (db.invoices || []).filter((i) => i.id !== id);
  save(db);
  return null;
}

export function resetDemoData() {
  localStorage.removeItem(KEY);
}

// ---------- Helpers ----------
// "Planned" treatments are estimates suggested to the patient: they are shown on
// the profile but don't count towards the bill until moved to In progress / Done.
export const planTotal = (p) => (p.plan || []).filter((x) => x.status !== 'Planned').reduce((s, x) => s + Number(x.cost || 0), 0);
export const estimateTotal = (p) => (p.plan || []).filter((x) => x.status === 'Planned').reduce((s, x) => s + Number(x.cost || 0), 0);
export const balance = (p) => planTotal(p) - Number(p.paid || 0);

export function age(dob) {
  if (!dob) return '';
  const d = new Date(dob);
  const n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a;
}

export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

export const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('');
