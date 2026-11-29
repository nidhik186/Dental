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
const dayFrom = (n) => localDate(new Date(Date.now() + n * 86400000));
await Appointment.insertMany(seedOtherDays.map(({ day, ...a }) => ({ ...a, date: dayFrom(day) })));
await Cost.insertMany(seedCosts.map(({ day, ...c }, i) => ({ ...c, id: 'CS-demo' + i, date: dayFrom(day) })));
await Invoice.insertMany(
  seedInvoices.map(({ day, ...inv }, i) => ({
    ...inv,
    no: i + 1,
    id: 'INV-' + String(i + 1).padStart(5, '0'),
    date: dayFrom(day),
    total: inv.items.reduce((s, it) => s + it.amount, 0),
  }))
);
await Counter.findOneAndUpdate({ _id: 'invoice' }, { $max: { seq: seedInvoices.length } }, { upsert: true });

// Spread the demo week of collections over the last 7 days (today last).
const payments = [];
seedCollections.forEach((c, i) => {
  if (!c.amount) return;
  const at = new Date(Date.now() - (seedCollections.length - 1 - i) * 86400000);
  payments.push({ patientId: 'DEMO', name: 'Demo collections', amount: c.amount, mode: 'Cash', at });
});
await Payment.insertMany(payments);

const maxId = Math.max(...seedPatients.map((p) => Number(p.id.replace(/\D/g, ''))));
await Counter.findOneAndUpdate({ _id: 'patient' }, { $max: { seq: maxId } }, { upsert: true });

console.log(`Seeded ${seedPatients.length} patients, ${seedAppointments.length + seedOtherDays.length} appointments, ${payments.length} payments, ${seedCosts.length} costs, ${seedInvoices.length} invoices.`);
await mongoose.disconnect();
