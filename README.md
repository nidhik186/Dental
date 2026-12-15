# Dental Clinic — patient records

React + Vite + Framer Motion front end, Express + MongoDB back end.

## Run it

```
npm install
npm run dev      # API on :4000 + app on http://localhost:5173
```

Without a MongoDB URL the app runs in **demo mode**: data stays in this browser
and the sidebar says "Demo mode". Once `MONGODB_URI` is set it switches to the
database automatically and the sidebar shows a green "Connected to database".

## Try it with demo data (safe)

```
npm run seed:demo   # fills a separate "dental-demo" database (run again any time to reset it)
npm run dev:demo    # runs the app on that demo database
```
The sidebar then says "Connected to DEMO database". Your real `dental` database is
never touched. Use `npm run dev` to go back to real data.

## Connect MongoDB

1. Open `.env` (copy `.env.example` if it's missing) and fill in:
   - `MONGODB_URI`: your connection string, e.g.
     `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/dental?retryWrites=true&w=majority`
     (put the database name, e.g. `dental`, before the `?`).
   - `APP_PASSWORD`: the password staff type to open the app. Leave it empty only on your own computer.
   - `SESSION_SECRET`: already filled with a random value; keep it secret.
2. On MongoDB Atlas, under **Network Access**, allow the IP address of the computer/server running the app.
3. Optional: load the demo patients into the database: `npm run seed`
   (`npm run seed -- --force` wipes patients, appointments and payments first).
   Skip this to start with an empty database for real patients.
4. Restart `npm run dev`.

## Deploy on Vercel

The project is ready for Vercel: the React app is built to `dist/` and the API
runs as one serverless function (`api/index.js`), routed by `vercel.json`.

1. Put the project on GitHub (the `.gitignore` keeps `.env` and `node_modules` out),
   then on vercel.com choose **Add New → Project** and import the repository.
   Or, from this folder: `npx vercel` (first time) and `npx vercel --prod`.
2. In **Project → Settings → Environment Variables** add:
   | Name | Value |
   |---|---|
   | `MONGODB_URI` | your Atlas connection string (with the database name, e.g. `/dental?`) |
   | `APP_PASSWORD` | the clinic login password (**required** on the internet) |
   | `SESSION_SECRET` | a long random text (copy the one from your `.env`) |
   | `CLINIC_TZ` | `Asia/Kolkata` |
3. MongoDB Atlas → **Network Access** → add `0.0.0.0/0` (Vercel has no fixed IP
   addresses). Use a strong database user password.
4. Optional, for speed: in **Settings → Functions**, choose a region close to your
   Atlas cluster (e.g. Mumbai `bom1` for an Atlas cluster in Mumbai).
5. Redeploy after changing environment variables.

Limits on Vercel: each uploaded file can be up to **4 MB** (Vercel allows 4.5 MB per
request); the app tells the user if a file is too big. On a normal server the limit is 25 MB.

## Run on your own server instead

```
npm run build
npm start        # serves the app and the API on PORT (default 4000)
```
Set `NODE_ENV=production` and serve it over HTTPS (login cookies are HTTPS-only in production).

## Backups

`.github/workflows/db-backup.yml` backs up the whole database every night at
02:00 India time, including uploaded X-rays. It runs on GitHub Actions.

**Setup (once):** in the GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret** and add:
- `MONGODB_URI`: the same value as on Vercel.
- `BACKUP_PASSWORD`: a long password. Each backup is encrypted with it. Store it somewhere safe; without it the backups can't be opened.

Test it right away: **Actions → Database backup → Run workflow**. Each run keeps its
backup for 30 days under the run's **Artifacts**. Keep the repo private.

**Restore** (on a computer with [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools) and gpg installed):
```
gpg --decrypt dental-2026-11-26_0200.archive.gz.gpg > dental.archive.gz
mongorestore --uri="YOUR_MONGODB_URI" --gzip --archive=dental.archive.gz --drop
```
`--drop` replaces the current data with the backup. Leave it out to only add missing records.

## What's stored where (MongoDB collections)
- `patients`: all patient details, medical/dental history, tooth chart, treatment plan, visits, file list, total paid.
- `appointments`: date, time, patient, procedure, doctor, chair, status (Booked / Waiting / In chair / Done / No-show).
- `payments`: every payment (amount, mode, time). Feeds "Collected today" and the weekly chart.
- `files.files` / `files.chunks` (GridFS): uploaded X-rays and documents, up to 25 MB each.
- `invoices`: bills in the clinic's printed format (Srl. No., date, Mr./Mrs./Miss, name, the 8 treatment lines with details and amounts, total).
- `costs`: Material costing (products bought) and Lab costing (work sent to labs). Lab jobs also store the patient, lab name, lab ref no., tooth, due date and status (Sent / Received / Fitted), and show on that patient's profile.
- `counters`: running number for patient IDs (PT-00001, ...).

## API (all under `/api`, login required when `APP_PASSWORD` is set)
| Method | Path | What |
|---|---|---|
| GET | `/health` | server / database status |
| POST | `/login`, `/logout` | start / end a session |
| GET | `/patients?q=` | list or search by name, phone or ID |
| GET / PATCH | `/patients/:id` | read / update a patient |
| POST | `/patients` | create (name and phone required) |
| GET / POST | `/patients/:id/payments` | payment history / record a payment |
| POST | `/patients/:id/files` | upload files (multipart field `files`) |
| DELETE | `/patients/:id/files/:fileId` | delete a file |
| GET | `/files/:fileId` | open/download a file |
| GET | `/appointments?date=YYYY-MM-DD`, `?from=&to=` or `?patientId=` | a day's schedule / a date range / a patient's appointments |
| POST / PATCH | `/appointments`, `/appointments/:id` | book / change status |
| GET | `/collections?days=7` | money collected per day |
| GET / POST | `/invoices`, `/invoices?patientId=` | list / create invoices (Srl. No. is automatic) |
| GET / PATCH / DELETE | `/invoices/:id` | read / edit / delete an invoice |
| GET / POST | `/costs/material`, `/costs/lab` | list / add a cost (name, price) |
| PATCH / DELETE | `/costs/:type/:id` | update (e.g. lab status) / delete a cost entry |
| GET | `/costs/lab?patientId=` | lab work for one patient |
| GET | `/payments?from=&to=` | payments in a date range (Billing, Reports) |
| PATCH / DELETE | `/payments/:payId` | correct / remove a payment (the patient's balance follows) |
| GET | `/payments-last` | each patient's last payment date (Pending dues) |
| DELETE | `/patients/:id` | delete a patient, their appointments and files |
| POST / DELETE | `/patients/:id/photo` | set (multipart field `photo`) / remove the profile picture |

## Code map
- `server/`: `app.js` (Express app), `index.js` (long-running server), `api.js` (routes), `models.js` (schemas), `auth.js` (login), `seed.js` (demo data).
- `api/index.js` + `vercel.json`: Vercel serverless entry and routing.
- `src/data/store.js`: the only place the screens get data from; picks database or demo mode.
- Screens: `src/pages/Dashboard.jsx`, `Patients.jsx`, `NewPatient.jsx`, `PatientProfile.jsx`, `Costing.jsx` (Material costing and Lab costing), `Billing.jsx` (payments ledger, record payment, pending dues, day closing), `Appointments.jsx` (week view, check-in, reschedule), `Invoices.jsx` + `components/InvoicePaper.jsx` (invoices, printed on A5).

The clinic name shown in the app is `CLINIC_NAME` in `src/App.jsx`. The doctor's details printed on invoices and the 8 invoice lines are in `src/config.js`.
