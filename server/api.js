import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { Readable } from 'node:stream';
import { Appointment, Cost, Invoice, Patient, Payment, nextInvoiceNo, nextPatientId } from './models.js';

export const TZ = process.env.CLINIC_TZ || 'Asia/Kolkata';

// "YYYY-MM-DD" in the clinic's time zone.
export const localDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const isTime = (s) => /^\d{2}:\d{2}$/.test(s || '');

// Fields the client may never overwrite directly.
const LOCKED = ['_id', 'id', 'createdAt', 'updatedAt', 'paid', 'photo'];
const strip = (body = {}) => {
  const out = { ...body };
  for (const k of LOCKED) delete out[k];
  for (const k of Object.keys(out)) if (k.startsWith('$') || k.includes('.')) delete out[k];
  return out;
};

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'files' });

// Vercel functions accept at most 4.5 MB per request, so files are uploaded one
// per request and capped at 4 MB there. A normal server allows 25 MB.
export const MAX_UPLOAD = (process.env.VERCEL ? 4 : 25) * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD, files: 10 },
});

export const api = express.Router();

// ---------- Patients ----------
api.get('/patients', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const esc = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const digits = q.replace(/\D/g, '');
  const or = [{ name: new RegExp(esc(q), 'i') }, { id: q.toUpperCase() }];
  if (digits.length >= 3) or.push({ phone: new RegExp(digits.split('').join('\\s*')) });
  const filter = q ? { $or: or } : {};
  res.json(await Patient.find(filter).sort({ createdAt: -1 }));
}));

api.get('/patients/:id', wrap(async (req, res) => {
  const p = await Patient.findOne({ id: req.params.id });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  res.json(p);
}));

api.post('/patients', wrap(async (req, res) => {
  const data = strip(req.body);
  if (!data.name || !data.phone) return res.status(400).json({ error: 'Name and phone are required' });
  const p = await Patient.create({
    status: 'New',
    since: localDate(),
    plan: [],
    visits: [],
    files: [],
    ...data,
    paid: 0,
    id: await nextPatientId(),
  });
  res.status(201).json(p);
}));

// Deletes the patient record, their appointments and their uploaded files.
// Payments, invoices and lab entries are kept for the clinic's accounts.
api.delete('/patients/:id', wrap(async (req, res) => {
  const id = String(req.params.id);
  const p = await Patient.findOneAndDelete({ id });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  const appts = await Appointment.deleteMany({ patientId: id });
  let files = 0;
  for (const f of await bucket().find({ 'metadata.patientId': id }).toArray()) {
    try {
      await bucket().delete(f._id);
      files++;
    } catch {}
  }
  res.json({ ok: true, appointments: appts.deletedCount, files });
}));

api.patch('/patients/:id', wrap(async (req, res) => {
  const p = await Patient.findOneAndUpdate({ id: req.params.id }, { $set: strip(req.body) }, { new: true, runValidators: true });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  res.json(p);
}));

// ---------- Payments ----------
api.get('/patients/:id/payments', wrap(async (req, res) => {
  res.json(await Payment.find({ patientId: req.params.id }).sort({ at: -1 }));
}));

api.post('/patients/:id/payments', wrap(async (req, res) => {
  const amount = Math.round(Number(req.body?.amount));
  if (!(amount > 0)) return res.status(400).json({ error: 'Enter an amount' });
  const p = await Patient.findOneAndUpdate({ id: req.params.id }, { $inc: { paid: amount } }, { new: true });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  await Payment.create({
    patientId: p.id,
    name: p.name,
    amount,
    mode: PAY_MODES.includes(req.body.mode) ? req.body.mode : 'Cash',
    note: String(req.body.note || '').slice(0, 200),
    // A past date (e.g. entering yesterday's payment) is stored at noon clinic time.
    ...(isDate(req.body.date) && req.body.date < localDate() ? { at: atNoon(req.body.date) } : {}),
  });
  res.status(201).json(p);
}));

const PAY_MODES = ['UPI', 'Cash', 'Card', 'Bank transfer'];
const atNoon = (d) => new Date(new Date(d + 'T12:00:00Z').getTime() - tzOffsetMs(d));
// Offset of the clinic time zone from UTC on a date, in ms (e.g. +5:30 for India).
function tzOffsetMs(d) {
  const t = new Date(d + 'T12:00:00Z');
  const local = new Date(t.toLocaleString('en-US', { timeZone: TZ }));
  const utc = new Date(t.toLocaleString('en-US', { timeZone: 'UTC' }));
  return local - utc;
}
const payObjectId = (s) => {
  try {
    return new mongoose.Types.ObjectId(String(s));
  } catch {
    return null;
  }
};

// Correct a payment. The patient's total paid moves by the difference.
api.patch('/payments/:payId', wrap(async (req, res) => {
  const _id = payObjectId(req.params.payId);
  const pay = _id && (await Payment.findById(_id));
  if (!pay) return res.status(404).json({ error: 'Payment not found' });
  const b = req.body || {};
  const set = {};
  if ('amount' in b) {
    const amount = Math.round(Number(b.amount));
    if (!(amount > 0)) return res.status(400).json({ error: 'Enter an amount' });
    set.amount = amount;
  }
  if ('mode' in b && PAY_MODES.includes(b.mode)) set.mode = b.mode;
  if ('note' in b) set.note = String(b.note || '').slice(0, 200);
  if ('date' in b && isDate(b.date) && b.date <= localDate() && b.date !== localDate(pay.at)) set.at = atNoon(b.date);
  const diff = 'amount' in set ? set.amount - pay.amount : 0;
  const updated = await Payment.findByIdAndUpdate(_id, { $set: set }, { new: true });
  if (diff) await Patient.updateOne({ id: pay.patientId }, { $inc: { paid: diff } });
  res.json({ ...updated.toJSON(), date: localDate(updated.at) });
}));

// Remove a payment entered by mistake; the patient's total paid goes down.
api.delete('/payments/:payId', wrap(async (req, res) => {
  const _id = payObjectId(req.params.payId);
  const pay = _id && (await Payment.findByIdAndDelete(_id));
  if (!pay) return res.status(404).json({ error: 'Payment not found' });
  await Patient.updateOne({ id: pay.patientId }, { $inc: { paid: -pay.amount } });
  res.status(204).end();
}));

// When each patient last paid (for the dues list).
api.get('/payments-last', wrap(async (_req, res) => {
  const rows = await Payment.aggregate([{ $group: { _id: '$patientId', at: { $max: '$at' } } }]);
  res.json(Object.fromEntries(rows.map((r) => [r._id, localDate(r.at)])));
}));

// Payments between two dates (inclusive, clinic time zone), for Reports.
api.get('/payments', wrap(async (req, res) => {
  const { from, to } = req.query;
  if (!isDate(from) || !isDate(to)) return res.status(400).json({ error: 'Choose a date range' });
  // Widen by a day each side, then keep exact local dates.
  const start = new Date(new Date(from + 'T00:00:00Z').getTime() - 86400000);
  const end = new Date(new Date(to + 'T00:00:00Z').getTime() + 2 * 86400000);
  const rows = await Payment.find({ at: mongoose.trusted({ $gte: start, $lt: end }) }).sort({ at: 1 }).limit(10000);
  res.json(
    rows
      .map((p) => ({ ...p.toJSON(), date: localDate(p.at) }))
      .filter((p) => p.date >= from && p.date <= to)
  );
}));

// Money collected per day for the last N days (oldest first, today last).
api.get('/collections', wrap(async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
  const from = new Date(Date.now() - (days + 1) * 86400000);
  const rows = await Payment.aggregate([
    { $match: { at: { $gte: from } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: TZ } }, amount: { $sum: '$amount' } } },
  ]);
  const byDate = Object.fromEntries(rows.map((r) => [r._id, r.amount]));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const date = localDate(d);
    out.push({ date, day: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: TZ }), amount: byDate[date] || 0 });
  }
  res.json(out);
}));

// ---------- Appointments ----------
const dayList = (date) => Appointment.find({ date }).sort({ time: 1 });

api.get('/appointments', wrap(async (req, res) => {
  if (req.query.patientId) return res.json(await Appointment.find({ patientId: String(req.query.patientId) }).sort({ date: -1, time: -1 }));
  if (isDate(req.query.from) && isDate(req.query.to)) {
    return res.json(await Appointment.find({ date: mongoose.trusted({ $gte: req.query.from, $lte: req.query.to }) }).sort({ date: 1, time: 1 }).limit(2000));
  }
  const date = isDate(req.query.date) ? req.query.date : localDate();
  res.json(await dayList(date));
}));

api.post('/appointments', wrap(async (req, res) => {
  const b = req.body || {};
  const date = isDate(b.date) ? b.date : localDate();
  if (!isTime(b.time) || !b.patientId) return res.status(400).json({ error: 'Patient and time are required' });
  const p = await Patient.findOne({ id: String(b.patientId) });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  await Appointment.create({
    id: 'AP-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    date,
    time: b.time,
    patientId: p.id,
    name: p.name,
    procedure: String(b.procedure || 'Consultation'),
    doctor: String(b.doctor || ''),
    chair: String(b.chair || ''),
    status: 'Booked',
  });
  res.status(201).json(await dayList(date));
}));

api.patch('/appointments/:id', wrap(async (req, res) => {
  const patch = {};
  for (const k of ['status', 'time', 'date', 'procedure', 'doctor', 'chair', 'waitingSince']) if (k in (req.body || {})) patch[k] = req.body[k];
  if (patch.status === 'Waiting' && !patch.waitingSince) patch.waitingSince = Date.now();
  const a = await Appointment.findOneAndUpdate({ id: req.params.id }, { $set: patch }, { new: true });
  if (!a) return res.status(404).json({ error: 'Appointment not found' });
  res.json(await dayList(a.date));
}));

// ---------- Costs: material costing & lab costing ----------
const COST_TYPES = ['material', 'lab'];

const LAB_STATUS = ['Sent', 'Received', 'Fitted'];
// Optional lab-work fields, cleaned.
function labFields(b = {}) {
  return {
    patientId: String(b.patientId || '').slice(0, 40),
    patientName: String(b.patientName || '').trim().slice(0, 200),
    lab: String(b.lab || '').trim().slice(0, 120),
    ref: String(b.ref || '').trim().slice(0, 80),
    tooth: String(b.tooth || '').trim().slice(0, 40),
    status: LAB_STATUS.includes(b.status) ? b.status : 'Sent',
    due: isDate(b.due) ? b.due : '',
  };
}

api.get('/costs/:type', wrap(async (req, res) => {
  if (!COST_TYPES.includes(req.params.type)) return res.status(404).json({ error: 'Not found' });
  const filter = { type: req.params.type };
  if (req.query.patientId) filter.patientId = String(req.query.patientId);
  res.json(await Cost.find(filter).sort({ date: -1, createdAt: -1 }));
}));

api.patch('/costs/:type/:id', wrap(async (req, res) => {
  const b = req.body || {};
  const set = {};
  if ('name' in b) set.name = String(b.name || '').trim().slice(0, 200);
  if ('price' in b) {
    const price = Number(b.price);
    if (!(price >= 0) || !Number.isFinite(price)) return res.status(400).json({ error: 'Enter a price' });
    set.price = Math.round(price * 100) / 100;
  }
  if ('date' in b && isDate(b.date)) set.date = b.date;
  if (req.params.type === 'lab') {
    const lf = labFields({ status: 'Sent', ...b });
    for (const k of Object.keys(lf)) if (k in b) set[k] = lf[k];
  }
  if (set.name === '') return res.status(400).json({ error: 'Enter a name' });
  const c = await Cost.findOneAndUpdate({ id: String(req.params.id), type: String(req.params.type) }, { $set: set }, { new: true });
  if (!c) return res.status(404).json({ error: 'Entry not found' });
  res.json(c);
}));

api.post('/costs/:type', wrap(async (req, res) => {
  const type = req.params.type;
  if (!COST_TYPES.includes(type)) return res.status(404).json({ error: 'Not found' });
  const name = String(req.body?.name || '').trim();
  const price = Number(req.body?.price);
  if (!name) return res.status(400).json({ error: 'Enter a name' });
  if (!(price >= 0) || !Number.isFinite(price)) return res.status(400).json({ error: 'Enter a price' });
  const cost = await Cost.create({
    id: 'CS-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    type,
    name,
    price: Math.round(price * 100) / 100,
    date: isDate(req.body?.date) ? req.body.date : localDate(),
    ...(type === 'lab' ? labFields(req.body) : {}),
  });
  res.status(201).json(cost);
}));

api.delete('/costs/:type/:id', wrap(async (req, res) => {
  const c = await Cost.findOneAndDelete({ id: String(req.params.id), type: String(req.params.type) });
  if (!c) return res.status(404).json({ error: 'Entry not found' });
  res.status(204).end();
}));

// ---------- Invoices ----------
const TITLES = ['Mr.', 'Mrs.', 'Miss', 'Ms.', 'Master', 'Baby'];

// Cleans the invoice fields the client may set. Returns { error } or the data.
// Lines: { description, detail, qty, rate } -> amount = qty x rate.
// Older invoices sent only { description, detail, amount }: read as qty 1.
const money2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function invoiceData(b = {}) {
  const name = String(b.name || '').trim().slice(0, 200);
  if (!name) return { error: 'Enter the patient’s name' };
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 40).map((it) => {
    const hasRate = it?.rate !== undefined && it?.rate !== '';
    const qty = hasRate ? Math.min(999, Math.max(0, Number(it?.qty) || 0)) : 1;
    const rate = money2(hasRate ? it.rate : it?.amount);
    return {
      description: String(it?.description || '').trim().slice(0, 200),
      detail: String(it?.detail || '').trim().slice(0, 300),
      qty,
      rate: Math.max(0, rate),
      amount: Math.max(0, money2(qty * rate)),
      ref: String(it?.ref || '').slice(0, 200), // which treatment this line came from
    };
  }).filter((it) => it.description && it.amount > 0);
  if (!items.length) return { error: 'Add at least one item with an amount' };
  const subtotal = money2(items.reduce((s, it) => s + it.amount, 0));
  const discount = Math.min(subtotal, Math.max(0, money2(b.discount)));
  const total = money2(subtotal - discount);
  return {
    name,
    title: TITLES.includes(b.title) ? b.title : 'Mr.',
    patientId: String(b.patientId || '').slice(0, 40),
    date: isDate(b.date) ? b.date : localDate(),
    items,
    subtotal,
    discount,
    total,
    paid: Math.min(total, Math.max(0, money2(b.paid))),
    mode: PAY_MODES.includes(b.mode) ? b.mode : '',
    notes: String(b.notes ?? '').slice(0, 600),
  };
}

api.get('/invoices', wrap(async (req, res) => {
  const filter = {};
  if (req.query.patientId) filter.patientId = String(req.query.patientId);
  res.json(await Invoice.find(filter).sort({ no: -1 }).limit(500));
}));

api.get('/invoices/:id', wrap(async (req, res) => {
  const inv = await Invoice.findOne({ id: String(req.params.id) });
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  res.json(inv);
}));

api.post('/invoices', wrap(async (req, res) => {
  const data = invoiceData(req.body);
  if (data.error) return res.status(400).json(data);
  const no = await nextInvoiceNo();
  res.status(201).json(await Invoice.create({ ...data, no, id: 'INV-' + String(no).padStart(5, '0') }));
}));

api.patch('/invoices/:id', wrap(async (req, res) => {
  const data = invoiceData(req.body);
  if (data.error) return res.status(400).json(data);
  const inv = await Invoice.findOneAndUpdate({ id: String(req.params.id) }, { $set: data }, { new: true, runValidators: true });
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  res.json(inv);
}));

api.delete('/invoices/:id', wrap(async (req, res) => {
  const inv = await Invoice.findOneAndDelete({ id: String(req.params.id) });
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  res.status(204).end();
}));

// ---------- Files (X-rays, reports) stored in MongoDB GridFS ----------
const FILE_CATEGORIES = ['Case paper', 'X-ray', 'Report', 'Photo', 'Other'];

// Profile picture: one image per patient, kept in GridFS like other files.
async function removePhotoFile(p) {
  if (!p?.photo?.fileId) return;
  try {
    await bucket().delete(new mongoose.Types.ObjectId(p.photo.fileId));
  } catch {}
}
api.post('/patients/:id/photo', upload.single('photo'), wrap(async (req, res) => {
  const f = req.file;
  if (!f || !/^image\/(jpeg|png|webp)$/.test(f.mimetype)) return res.status(400).json({ error: 'Choose a JPG, PNG or WebP photo' });
  const p = await Patient.findOne({ id: req.params.id });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  const stream = bucket().openUploadStream('profile-' + p.id + '.jpg', { metadata: { patientId: p.id, contentType: f.mimetype, kind: 'photo' } });
  await new Promise((ok, fail) => Readable.from(f.buffer).pipe(stream).on('finish', ok).on('error', fail));
  const fileId = String(stream.id);
  await removePhotoFile(p);
  const updated = await Patient.findOneAndUpdate({ id: p.id }, { $set: { photo: { fileId, url: `/api/files/${fileId}`, date: localDate() } } }, { new: true });
  res.status(201).json(updated);
}));
api.delete('/patients/:id/photo', wrap(async (req, res) => {
  const p = await Patient.findOne({ id: req.params.id });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  await removePhotoFile(p);
  res.json(await Patient.findOneAndUpdate({ id: p.id }, { $unset: { photo: 1 } }, { new: true }));
}));

api.post('/patients/:id/files', upload.array('files'), wrap(async (req, res) => {
  const category = FILE_CATEGORIES.includes(req.body?.category) ? req.body.category : 'Other';
  const p = await Patient.findOne({ id: req.params.id });
  if (!p) return res.status(404).json({ error: 'Patient not found' });
  const added = [];
  for (const f of req.files || []) {
    const stream = bucket().openUploadStream(f.originalname, { metadata: { patientId: p.id, contentType: f.mimetype } });
    await new Promise((ok, fail) => Readable.from(f.buffer).pipe(stream).on('finish', ok).on('error', fail));
    const fileId = String(stream.id);
    added.push({ fileId, url: `/api/files/${fileId}`, name: f.originalname, size: f.size, type: f.mimetype, date: localDate(), kind: 'file', category });
  }
  const updated = await Patient.findOneAndUpdate({ id: p.id }, { $push: { files: { $each: added } } }, { new: true });
  res.status(201).json(updated);
}));

api.get('/files/:fileId', wrap(async (req, res) => {
  let _id;
  try {
    _id = new mongoose.Types.ObjectId(req.params.fileId);
  } catch {
    return res.status(404).end();
  }
  const [file] = await bucket().find({ _id }).toArray();
  if (!file) return res.status(404).end();
  const type = file.metadata?.contentType || 'application/octet-stream';
  // Only images and PDFs open inline; anything else downloads.
  const inline = /^image\/(png|jpe?g|gif|webp)$|^application\/pdf$/.test(type);
  res.set('Content-Type', inline ? type : 'application/octet-stream');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(file.filename)}"`);
  bucket().openDownloadStream(_id).on('error', () => res.end()).pipe(res);
}));

api.delete('/patients/:id/files/:fileId', wrap(async (req, res) => {
  const fileId = String(req.params.fileId);
  const p = await Patient.findOneAndUpdate({ id: req.params.id, 'files.fileId': fileId }, { $pull: { files: { fileId } } }, { new: true });
  if (!p) return res.status(404).json({ error: 'File not found' });
  try {
    await bucket().delete(new mongoose.Types.ObjectId(fileId));
  } catch {}
  res.json(p);
}));
