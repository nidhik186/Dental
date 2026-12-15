// Demo data so the app looks alive before the database is connected.
import { DOCTOR } from '../config.js';

const basic = (id, name, gender, dob, phone, extra = {}) => ({
  id,
  name,
  gender,
  dob,
  phone,
  email: '',
  occupation: '',
  address: '',
  emergency: { name: '', relation: '', phone: '' },
  referredBy: '',
  medical: { conditions: [], allergies: '', medications: '', bloodGroup: 'Unknown', surgeries: '', physician: '' },
  dental: { complaint: '', lastVisit: '', brushing: '', pain: 0, history: [] },
  chart: {},
  gums: 'Healthy',
  hygiene: 'Good',
  notes: '',
  consents: { confirmed: true, examination: true, reminders: true },
  status: 'Active treatment',
  // New patients are dated to the current month so the dashboard KPI has data.
  since: extra.status === 'New' ? new Date().toISOString().slice(0, 8) + '02' : '2026-09-12',
  plan: [],
  paid: 0,
  visits: [],
  files: [],
  ...extra,
});

export const seedPatients = [
  basic('PT-00124', 'Ananya Sharma', 'Female', '1992-03-14', '+91 98200 00000', {
    email: 'ananya@example.com',
    occupation: 'Architect',
    address: '[Street, area], Pune 411001',
    emergency: { name: 'Rohit Sharma', relation: 'Spouse', phone: '+91 98200 00001' },
    referredBy: 'Friend / family',
    medical: {
      conditions: ['Diabetes', 'High blood pressure'],
      allergies: 'Penicillin',
      medications: 'Metformin 500 mg, twice daily; Amlodipine 5 mg',
      bloodGroup: 'B+',
      surgeries: '',
      physician: '',
    },
    dental: {
      complaint: 'Pain on lower left while chewing',
      lastVisit: 'More than 2 years',
      brushing: 'Once a day',
      pain: 7,
      history: ['Fillings', 'Teeth grinding'],
    },
    chart: { 18: 'M', 16: 'C', 14: 'F', 26: 'F', 48: 'M', 46: 'R', 36: 'D', 37: 'D' },
    toothNotes: {
      46: 'Deep decay into the nerve. Root canal in progress (2 of 3 sittings), zirconia crown to follow.',
      36: 'Occlusal decay, composite filling planned.',
      37: 'Proximal decay, composite filling planned.',
      16: 'Old PFM crown, margins intact.',
    },
    gums: 'Mild gingivitis',
    hygiene: 'Fair',
    habits: 'Teeth grinding at night',
    since: '2026-10-28',
    plan: [
      { date: '2026-09-12', tooth: 'All', procedure: 'Scaling & polishing', status: 'Done', cost: 1200 },
      { date: '2026-11-10', tooth: '46', procedure: 'Root canal treatment', sub: 'Sitting 2 of 3', status: 'In progress', cost: 6500 },
      { tooth: '46', procedure: 'Zirconia crown', status: 'Planned', cost: 9000 },
      { tooth: '36', procedure: 'Composite filling', status: 'Planned', cost: 1800 },
      { tooth: '37', procedure: 'Composite filling', status: 'Planned', cost: 1800 },
    ],
    paid: 6000,
    nextAppt: { date: '2026-11-27', time: '11:30 AM', what: 'RCT sitting 3 (obturation) · tooth 46 · 45 min' },
    visits: [
      { date: '2026-11-12', doctor: 'Dr. Nidhi Khandelwal', title: 'RCT sitting 2 on tooth 46', text: 'Canals cleaned and shaped, medicated dressing placed. Pain reduced from 7 to 2.' },
      { date: '2026-11-05', doctor: 'Dr. Nidhi Khandelwal', title: 'RCT sitting 1 on 46 + IOPA X-ray', text: 'Access opening and pulp extirpation. Antibiotic prescribed (non-penicillin).' },
      { date: '2026-10-28', doctor: 'Dr. Nidhi Khandelwal', title: 'First visit: examination, OPG, scaling', text: 'Complaint: pain on lower left while chewing. Decay found on 36, 37 and deep decay on 46.' },
    ],
    files: [
      { name: 'OPG X-ray', date: '2026-10-28', kind: 'opg' },
      { name: 'IOPA · tooth 46', date: '2026-11-05', kind: 'iopa' },
    ],
  }),
  basic('PT-00098', 'Rahul Verma', 'Male', '1985-07-02', '+91 98111 22334', {
    plan: [{ date: '2026-10-04', tooth: 'All', procedure: 'Scaling & polishing', status: 'Done', cost: 1200 }],
    paid: 1200,
    status: 'Recall',
  }),
  basic('PT-00117', 'Meera Joshi', 'Female', '1990-11-21', '+91 99870 11223', {
    chart: { 26: 'F' },
    plan: [{ date: '2026-11-26', tooth: '26', procedure: 'Composite filling', status: 'Done', cost: 1800 }],
    paid: 1800,
  }),
  basic('PT-00061', 'Farhan Ali', 'Male', '1979-04-18', '+91 98450 77812', {
    chart: { 38: 'M' },
    plan: [{ tooth: '38', procedure: 'Extraction', status: 'Done', cost: 2500 }],
    paid: 2500,
  }),
  basic('PT-00130', 'Sneha Pillai', 'Female', '1996-01-09', '+91 97690 44110', { status: 'New' }),
  basic('PT-00089', 'Kavita Rao', 'Female', '1988-06-30', '+91 98201 33445', {
    chart: { 15: 'D' },
    plan: [{ tooth: '15', procedure: 'Composite filling', status: 'Planned', cost: 1800 }],
  }),
  basic('PT-00131', 'Imran Shaikh', 'Male', '1993-09-12', '+91 90040 55667', { status: 'New' }),
  basic('PT-00102', 'Pooja Nair', 'Female', '1999-02-25', '+91 98330 66778', {
    plan: [{ tooth: 'All', procedure: 'Clear aligners', sub: 'Month 4 of 12', status: 'In progress', cost: 85000 }],
    paid: 60000,
  }),
  basic('PT-00077', 'Vikram Singh', 'Male', '1975-12-05', '+91 98190 88990', {
    chart: { 36: 'C' },
    plan: [{ tooth: '36', procedure: 'Zirconia crown', status: 'In progress', cost: 9000 }],
    paid: 4500,
  }),
  basic('PT-00132', 'Riya Gupta', 'Female', '2018-08-14', '+91 98670 12121', { status: 'New', chart: { 75: ['D'], 84: ['F'], 16: ['F'] } }),
  basic('PT-00133', 'Aarav Mehta', 'Male', '2022-05-03', '+91 98200 44556', { status: 'New', chart: { 54: ['D'], 64: ['D'], 51: ['X'] } }),
  basic('PT-00045', 'Suresh Patil', 'Male', '1968-03-03', '+91 98220 45454', {
    chart: { 46: ['I'], 36: ['M'] },
    implants: { 46: { system: 'Osstem TS III', size: '4.5 × 10', placed: '2026-10-20', stage: 'Healing' } },
    plan: [{ date: '2026-10-20', tooth: '46', procedure: 'Implant, stage 1', status: 'In progress', cost: 32000 }],
    paid: 20000,
  }),
  basic('PT-00052', 'Neha Kulkarni', 'Female', '1997-10-10', '+91 98500 78787', {
    plan: [{ tooth: 'All', procedure: 'Aligners, month 3', status: 'In progress', cost: 70000 }],
    paid: 60500,
  }),
  basic('PT-00066', 'Arjun Desai', 'Male', '1983-05-27', '+91 98900 32323', {
    chart: { 24: ['C'], 25: ['P'], 26: ['C', 'R'] },
    bridges: [[24, 25, 26]],
    plan: [{ date: '2026-11-18', tooth: '24–26', procedure: 'Bridge 24–26', status: 'In progress', cost: 21000 }],
    paid: 13200,
  }),
];

export const seedAppointments = [
  { id: 'a1', time: '09:30', patientId: 'PT-00098', name: 'Rahul Verma', procedure: 'Scaling & polishing', doctor: DOCTOR, chair: 'C2', status: 'Done' },
  { id: 'a2', time: '10:00', patientId: 'PT-00117', name: 'Meera Joshi', procedure: 'Composite filling 26', doctor: DOCTOR, chair: 'C1', status: 'Done' },
  { id: 'a3', time: '10:45', patientId: 'PT-00061', name: 'Farhan Ali', procedure: 'Extraction 38', doctor: DOCTOR, chair: 'C1', status: 'Done' },
  { id: 'a4', time: '11:30', patientId: 'PT-00130', name: 'Sneha Pillai', procedure: 'Consultation', doctor: DOCTOR, chair: 'C2', status: 'No-show' },
  { id: 'a5', time: '12:30', patientId: 'PT-00124', name: 'Ananya Sharma', procedure: 'RCT sitting 2 · 46', doctor: DOCTOR, chair: 'C1', status: 'In chair' },
  { id: 'a6', time: '13:00', patientId: 'PT-00089', name: 'Kavita Rao', procedure: 'Composite filling 15', doctor: DOCTOR, chair: 'C2', status: 'Waiting', waitingSince: Date.now() - 12 * 60000 },
  { id: 'a7', time: '13:15', patientId: 'PT-00131', name: 'Imran Shaikh', procedure: 'Consultation', doctor: DOCTOR, chair: 'C2', status: 'Waiting', waitingSince: Date.now() - 4 * 60000 },
  { id: 'a8', time: '14:00', patientId: 'PT-00102', name: 'Pooja Nair', procedure: 'Aligner check', doctor: DOCTOR, chair: 'C2', status: 'Booked' },
  { id: 'a9', time: '15:30', patientId: 'PT-00077', name: 'Vikram Singh', procedure: 'Crown fitting 36', doctor: DOCTOR, chair: 'C1', status: 'Booked' },
  { id: 'a10', time: '16:15', patientId: 'PT-00132', name: 'Riya Gupta', procedure: 'Kids check-up', doctor: DOCTOR, chair: 'C2', status: 'Booked' },
];

export const seedCollections = [
  { day: 'Wed', amount: 14200 },
  { day: 'Thu', amount: 16800 },
  { day: 'Fri', amount: 21500 },
  { day: 'Sat', amount: 24100 },
  { day: 'Sun', amount: 0 },
  { day: 'Mon', amount: 13700 },
  { day: 'Tue', amount: 18400 },
];

// Appointments on other days (offset from today) so the Appointments tab has
// past and upcoming days to browse.
export const seedOtherDays = [
  { day: -2, id: 'b1', time: '10:00', patientId: 'PT-00102', name: 'Pooja Nair', procedure: 'Aligner fitting', chair: 'C2', status: 'Done' },
  { day: -2, id: 'b2', time: '11:30', patientId: 'PT-00077', name: 'Vikram Singh', procedure: 'Crown preparation 36', chair: 'C1', status: 'Done' },
  { day: -2, id: 'b3', time: '17:00', patientId: 'PT-00132', name: 'Riya Gupta', procedure: 'Fluoride application', chair: 'C2', status: 'No-show' },
  { day: -1, id: 'b4', time: '09:30', patientId: 'PT-00124', name: 'Ananya Sharma', procedure: 'RCT sitting 1 · 46', chair: 'C1', status: 'Done' },
  { day: -1, id: 'b5', time: '12:00', patientId: 'PT-00089', name: 'Kavita Rao', procedure: 'Scaling & polishing', chair: 'C2', status: 'Done' },
  { day: -1, id: 'b6', time: '16:30', patientId: 'PT-00061', name: 'Farhan Ali', procedure: 'Consultation', chair: 'C1', status: 'Done' },
  { day: 1, id: 'b7', time: '10:00', patientId: 'PT-00117', name: 'Meera Joshi', procedure: 'Follow-up check', chair: 'C1', status: 'Booked' },
  { day: 1, id: 'b8', time: '11:15', patientId: 'PT-00131', name: 'Imran Shaikh', procedure: 'Extraction 48', chair: 'C1', status: 'Booked' },
  { day: 1, id: 'b9', time: '15:00', patientId: 'PT-00098', name: 'Rahul Verma', procedure: 'Implant consultation', chair: 'C2', status: 'Booked' },
  { day: 1, id: 'b10', time: '18:00', patientId: 'PT-00130', name: 'Sneha Pillai', procedure: 'Consultation (rebooked)', chair: 'C2', status: 'Booked' },
  { day: 2, id: 'b11', time: '10:30', patientId: 'PT-00124', name: 'Ananya Sharma', procedure: 'RCT sitting 3 · 46', chair: 'C1', status: 'Booked' },
  { day: 2, id: 'b12', time: '12:00', patientId: 'PT-00077', name: 'Vikram Singh', procedure: 'Crown cementation 36', chair: 'C1', status: 'Booked' },
  { day: 3, id: 'b13', time: '11:00', patientId: 'PT-00102', name: 'Pooja Nair', procedure: 'Aligner check', chair: 'C2', status: 'Booked' },
  { day: 5, id: 'b14', time: '17:30', patientId: 'PT-00089', name: 'Kavita Rao', procedure: 'Composite filling 25', chair: 'C2', status: 'Booked' },
].map((a) => ({ ...a, doctor: DOCTOR }));

export const seedCosts = [
  { type: 'material', name: 'Composite resin kit (3M Filtek)', price: 6800, day: -12 },
  { type: 'material', name: 'Gloves – box of 100 (×5)', price: 1750, day: -6 },
  { type: 'material', name: 'Local anaesthetic cartridges', price: 2400, day: -3 },
  { type: 'material', name: 'Impression material (alginate)', price: 950, day: -1 },
  { type: 'lab', name: 'Zirconia crown', tooth: '36', price: 4500, day: -9, due: -2, status: 'Received', lab: 'Smile Dental Lab', ref: 'SDL-2231', patientId: 'PT-00077', patientName: 'Vikram Singh' },
  { type: 'lab', name: 'PFM bridge – 3 units', tooth: '24–26', price: 7200, day: -6, due: -1, status: 'Sent', lab: 'Precision Ceramics', ref: 'PC-8812', patientId: 'PT-00066', patientName: 'Arjun Desai' },
  { type: 'lab', name: 'Night guard', tooth: 'Upper', price: 1800, day: -2, due: 4, status: 'Sent', lab: 'Smile Dental Lab', ref: 'SDL-2290', patientId: 'PT-00089', patientName: 'Kavita Rao' },
  { type: 'lab', name: 'Implant crown (screw-retained)', tooth: '46', price: 6500, day: -1, due: 9, status: 'Sent', lab: 'Precision Ceramics', ref: 'PC-8840', patientId: 'PT-00045', patientName: 'Suresh Patil' },
];

export const seedInvoices = [
  { day: -2, title: 'Mr.', name: 'Vikram Singh', patientId: 'PT-00077', items: [{ description: 'Prosthetic Treatment', detail: 'Crown preparation 36', qty: 1, rate: 6000 }], paid: 4500, mode: 'UPI' },
  { day: -1, title: 'Mrs.', name: 'Ananya Sharma', patientId: 'PT-00124', items: [{ description: 'Consultation', detail: '', qty: 1, rate: 500 }, { description: 'Root Canal', detail: 'Sitting 1 · 46', qty: 1, rate: 4500 }], discount: 500, paid: 4500, mode: 'Cash' },
  { day: -1, title: 'Mrs.', name: 'Kavita Rao', patientId: 'PT-00089', items: [{ description: 'Gum Treatment', detail: 'Scaling & polishing', qty: 1, rate: 1500 }], paid: 0 },
];
