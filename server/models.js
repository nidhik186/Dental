// MongoDB models. Patient records are flexible documents (the intake form has
// many optional sections), so only the fields we query on are declared.
import mongoose from 'mongoose';

const clean = {
  versionKey: false,
  transform(_doc, ret) {
    delete ret._id;
    return ret;
  },
};

const patientSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    status: { type: String, default: 'New' },
    since: String,
    paid: { type: Number, default: 0 },
  },
  { strict: false, timestamps: true, minimize: false, toJSON: clean }
);
patientSchema.index({ name: 1 });
patientSchema.index({ phone: 1 });

const appointmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    date: { type: String, required: true }, // YYYY-MM-DD, clinic local date
    time: { type: String, required: true }, // HH:MM, 24h
    patientId: { type: String, required: true },
    name: String,
    procedure: String,
    doctor: String,
    chair: String,
    status: { type: String, default: 'Booked' },
    waitingSince: Number,
  },
  { timestamps: true, toJSON: clean }
);
appointmentSchema.index({ date: 1, time: 1 });
appointmentSchema.index({ patientId: 1 });

const paymentSchema = new mongoose.Schema(
  {
    patientId: { type: String, required: true },
    name: String,
    amount: { type: Number, required: true, min: 1 },
    mode: { type: String, default: 'Cash' },
    at: { type: Date, default: Date.now },
    note: { type: String, default: '', maxlength: 200 },
  },
  {
    timestamps: true,
    // payId lets the Billing page edit or delete one payment.
    toJSON: { versionKey: false, transform: (_d, ret) => ({ ...ret, payId: String(ret._id), _id: undefined }) },
  }
);
paymentSchema.index({ at: 1 });
paymentSchema.index({ patientId: 1 });

// Clinic expenses: materials bought ("material") and work sent to labs ("lab").
const costSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    type: { type: String, required: true, enum: ['material', 'lab'] },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    price: { type: Number, required: true, min: 0 },
    date: { type: String, required: true }, // YYYY-MM-DD, clinic local date (sent date for lab work)
    // Lab work only: which patient it is for and how the lab tracks it.
    patientId: { type: String, default: '' },
    patientName: { type: String, default: '' },
    lab: { type: String, default: '', maxlength: 120 },
    ref: { type: String, default: '', maxlength: 80 },
    tooth: { type: String, default: '', maxlength: 40 },
    status: { type: String, default: '' }, // Sent / Received / Fitted
    due: { type: String, default: '' }, // YYYY-MM-DD
  },
  { timestamps: true, toJSON: clean }
);
costSchema.index({ type: 1, createdAt: -1 });
costSchema.index({ patientId: 1 });

// Invoices (bills) in the clinic's printed format. "no" is the running Srl. No.
const invoiceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    no: { type: Number, required: true, unique: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    title: { type: String, default: 'Mr.' }, // Mr. / Mrs. / Miss
    name: { type: String, required: true, trim: true, maxlength: 200 },
    patientId: { type: String, default: '' },
    items: [
      {
        _id: false,
        description: { type: String, required: true, maxlength: 200 },
        detail: { type: String, default: '', maxlength: 300 },
        qty: { type: Number, default: 1, min: 0 },
        rate: { type: Number, default: 0, min: 0 },
        amount: { type: Number, default: 0, min: 0 },
        ref: { type: String, default: '', maxlength: 200 },
      },
    ],
    subtotal: { type: Number },
    discount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    // Money received against this invoice. Missing on invoices made before this
    // field existed: those were receipts for payments, so they count as paid.
    paid: { type: Number },
    mode: { type: String, default: '' },
    notes: { type: String, default: '' },
  },
  { timestamps: true, toJSON: clean }
);
invoiceSchema.index({ patientId: 1 });
invoiceSchema.index({ name: 1 });

// Running number for patient IDs (PT-00001, PT-00002, ...).
const counterSchema = new mongoose.Schema({ _id: String, seq: Number }, { versionKey: false });

export const Patient = mongoose.model('Patient', patientSchema);
export const Appointment = mongoose.model('Appointment', appointmentSchema);
export const Payment = mongoose.model('Payment', paymentSchema);
export const Cost = mongoose.model('Cost', costSchema);
export const Invoice = mongoose.model('Invoice', invoiceSchema);
export const Counter = mongoose.model('Counter', counterSchema);

export async function nextPatientId() {
  const c = await Counter.findOneAndUpdate({ _id: 'patient' }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return 'PT-' + String(c.seq).padStart(5, '0');
}

export async function nextInvoiceNo() {
  const c = await Counter.findOneAndUpdate({ _id: 'invoice' }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return c.seq;
}
