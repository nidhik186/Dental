// Fills the database with demo patients, appointments (a week around today),
// payments, material/lab costs and invoices.
//   npm run seed             (only if the database is empty)
//   npm run seed -- --force  (wipes the demo collections first)
//   npm run seed:demo        (separate "dental-demo" database; real data untouched)
import mongoose from 'mongoose';
import { seedAppointments, seedCollections, seedCosts, seedInvoices, seedOtherDays, seedPatients } from '../src/data/seed.js';
import { Appointment, Cost, Counter, Invoice, Patient, Payment } from './models.js';
import { localDate } from './api.js';

const URI = process.env.MONGODB_URI;
if (!URI) {
  console.error('Set MONGODB_URI in .env first.');
  process.exit(1);
}
const force = process.argv.includes('--force');
const dbName = process.argv.includes('--demo') ? 'dental-demo' : undefined;

await mongoose.connect(URI, { dbName });
console.log('Database:', mongoose.connection.db.databaseName);
const count = await Patient.countDocuments();
if (count && !force) {
  console.log(`Database already has ${count} patients. Use "npm run seed -- --force" to replace them with demo data.`);
  await mongoose.disconnect();
  process.exit(0);
}

if (force) {
  await Promise.all([Patient.deleteMany({}), Appointment.deleteMany({}), Payment.deleteMany({}), Counter.deleteMany({}), Cost.deleteMany({}), Invoice.deleteMany({})]);
}

await Patient.insertMany(seedPatients);
const today = localDate();
await Appointment.insertMany(seedAppointments.map((a) => ({ ...a, date: today })));
// Line amounts and totals for a demo invoice.
const invoiceSums = (inv) => {
  const items = inv.items.map((it) => ({ ...it, amount: it.qty * it.rate }));
  const subtotal = items.reduce((s, it) => s + it.amount, 0);
  return { items, subtotal, total: subtotal - (inv.discount || 0) };
};
const dayFrom = (n) => localDate(new Date(Date.now() + n * 86400000));
await Appointment.insertMany(seedOtherDays.map(({ day, ...a }) => ({ ...a, date: dayFrom(day) })));
await Cost.insertMany(seedCosts.map(({ day, due, ...c }, i) => ({ ...c, id: 'CS-demo' + i, date: dayFrom(day), due: due == null ? '' : dayFrom(due) })));
await Invoice.insertMany(
  seedInvoices.map(({ day, ...inv }, i) => ({
    ...inv,
    no: i + 1,
    id: 'INV-' + String(i + 1).padStart(5, '0'),
    date: dayFrom(day),
    ...invoiceSums(inv),
  }))
);
await Counter.findOneAndUpdate({ _id: 'invoice' }, { $max: { seq: seedInvoices.length } }, { upsert: true });

// Demo payments from real demo patients over the last ~2 months, with a mix of
// payment modes, so the dashboard and Reports have something to show.
const payers = seedPatients.filter((p) => p.paid > 0).map((p) => ({ id: p.id, name: p.name }));
const modes = ['UPI', 'UPI', 'Cash', 'Card', 'UPI', 'Bank transfer'];
const payments = [];
let k = 0;
for (let d = 60; d >= 0; d--) {
  const when = new Date(Date.now() - d * 86400000);
  if (when.getDay() === 2) continue; // clinic closed on Tuesdays
  const n = d < 7 ? 3 : 1 + (d % 3);
  for (let j = 0; j < n; j++, k++) {
    const who = payers[k % payers.length];
    const amount = [500, 1200, 1800, 2500, 4500, 6000, 3000, 800][(k * 7 + d) % 8];
    payments.push({ patientId: who.id, name: who.name, amount, mode: modes[(k + d) % modes.length], at: new Date(when.getTime() - j * 3600000) });
  }
}
await Payment.insertMany(payments);

const maxId = Math.max(...seedPatients.map((p) => Number(p.id.replace(/\D/g, ''))));
await Counter.findOneAndUpdate({ _id: 'patient' }, { $max: { seq: maxId } }, { upsert: true });

console.log(`Seeded ${seedPatients.length} patients, ${seedAppointments.length + seedOtherDays.length} appointments, ${payments.length} payments, ${seedCosts.length} costs, ${seedInvoices.length} invoices.`);
await mongoose.disconnect();
