# Evolve Well 360

```
app/       index.html = members' phone app (Android + iPhone); dashboard.html = clinicians' web dashboard
backend/   the API in Python (FastAPI + PostgreSQL), with Gemini meal scanning
deploy/    everything to run the backend on your Angani VPS (Docker, HTTPS, backups)
```

How the pieces connect:

```
 iPhone / Android app ─┐
                       ├──HTTPS──► app.evolvewellhealthcare.co.ke (Angani VPS, Nairobi)
 Clinician dashboard ──┘              Caddy ─► /api/* ─► Python API ─► PostgreSQL
                                                         └─► Google Gemini (meal photos only)
```

Patient records stay in your PostgreSQL database on the Angani server in Kenya. Only meal photos leave the server: they go to Google Gemini for the calorie estimate and are not stored by the app.

## Where to start

| You want to… | Read |
|---|---|
| Try the app now with sample data | **1** below |
| Put the backend on the Angani VPS | `deploy/DEPLOY.md` |
| Build and publish the store apps | **3** and **4** below, then `app/STORE-SUBMISSION.md` |
| Change the backend | **2** below |

---

## 1. Try the app (demo mode)

Needs Node.js 24 or newer.

```bash
cd app
npm install
npm run dev        # http://localhost:5173
```

While `API_URL` in `app/src/config.js` is empty, the app runs in **demo mode** with sample members on the device:

- `http://localhost:5173/` is the members' app.
- `http://localhost:5173/dashboard.html` is the clinicians' dashboard (try as a doctor or psychologist).

The phone app is for members only: a clinician who signs in there is pointed to the web dashboard. The dashboard is for staff only: a member who signs in there is told to use the app.

## 2. Backend (Python) for developers

Needs Python 3.13.

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
pytest                                   # 9 tests: roles, privacy, logs, deletion, reset, meal scan and photos, coach
uvicorn app.main:app --reload            # http://localhost:8000/api/docs
python -m app.manage create-staff --email dr@example.co.ke --name "Dr. Test" --role doctor
```

Without `DATABASE_URL` it uses a local SQLite file. Production uses PostgreSQL through Docker.

What the backend does:

- **Sign-in:**
  - email and password, with passwords hashed using Argon2
  - session tokens that are revocable and expire after 30 days
  - password reset by an emailed 8-digit code
  - limits on repeated sign-in attempts
- **Roles:** `member`, `doctor`, `psychologist`, `nutritionist`, `fitness`, `admin`. Members see only themselves. Staff see members, each with their own dashboard view:
  - **Nutritionist:** opens on *Diabetes & Nuru*: each meal's carbs against its budget, GI band and the after-meal reading; sets the member's diabetes type, low-sugar risk, carb budget per meal, latest HbA1c and written guidance that Nuru follows. Also reads members' chats with Nuru, plus food and body data, and follows up.
  - **Fitness coach:** opens on *Activity & plan*: a 14-day steps chart, active minutes, a weekly workout plan they write (the member sees it on Track → Fitness and ticks workouts off), and a "Low activity 3 days" flag when synced steps fall under 30% of the goal three days running.
  - Doctor, nutritionist and fitness coach share signed care notes.
  - Journal entries and therapy notes: the member and psychologists only.
  - Care notes: doctor, nutritionist and fitness coach.
- **Privacy:**
  - Journal entries, messages and notes are **encrypted in the database** with `FERNET_KEY`.
  - Every time staff open or change a record, it is written to an **audit log** (`python -m app.manage audit --email …`).
  - Members can delete their account in the app. Clinical and therapy notes are kept as medical records.
- **Meal scan with photos:** the photo goes from the phone to your server and then to Gemini, so the Gemini key never sits in the app.
  - The server re-saves each photo without location data and keeps it with the meal (Docker volume `media`).
  - Photos are shown through links that expire after 24 hours, to the member and their care team only.
  - Deleting the meal or the account deletes the photo.
- **AI nutrition coach, "Nuru"** (Care tab › Nutrition; replaces a human nutritionist and coach). Warm and personal: greets members by name, uses their own meals and progress, answers in Swahili if they write in Swahili, and always says it is an AI if asked. Change the name or voice in `COACH_RULES`:
  - **Chat:** the coach knows the member's targets, programme, today's food and the last 7 days. It does not see journals, notes or medicines. Chats are stored encrypted. The member's nutritionist can read them, to oversee Nuru's advice and follow up.
  - **Weekly insights:** what went well, what to focus on, and food swaps.
  - Rules in `COACH_RULES` (`backend/app/routers/ai.py`): stays inside the care team's targets, no medicine advice, sends urgent symptoms to triage or 999 / 112, and responds carefully to signs of disordered eating.
- **Daily limits per plan:** meal scans (`SCAN_LIMIT_*`) and coach messages (`COACH_LIMIT_*`).
- **Flags for clinicians:** computed on the server, e.g. positive mood screen, high glucose, triage alert, no logs, unanswered message.

API reference: `https://<your domain>/api/docs` once deployed.

## 3. Point the app at your server

In `app/src/config.js`:

```js
export const API_URL = 'https://app.evolvewellhealthcare.co.ke/api';
```

Also fill in the privacy policy, terms and support email there.

The clinician dashboard is served at your domain's address (`https://<your domain>/`) and uses the API automatically.

## 4. Build the store apps

### Android → Google Play (any computer with Android Studio)

```bash
cd app && npm install && npm run android
```

1. In Android Studio choose **Build → Generate Signed App Bundle**, and create a keystore. Keep the keystore safe: every future update needs it.
2. Upload `app-release.aab` to Play Console.
3. For each release, increase `versionCode` / `versionName` in `android/app/build.gradle`.

### iPhone → App Store (on a Mac with Xcode)

```bash
cd app && npm install && npm run ios
```

1. Under Signing & Capabilities, choose your organisation Team.
2. Choose **Product → Archive → Distribute → App Store Connect**.
3. For each release, increase Version / Build.

The app ID on both stores is `ke.co.evolvewellhealthcare.app`. You can change it in `app/capacitor.config.json` only before the first upload.

**Accounts.** Register both developer accounts as an **organisation** (Evolve Well Healthcare):

- Google Play: new *personal* accounts must first run a closed test with 12 testers for 14 days.
- Apple: expects medical apps to come from the provider, not an individual, and needs a D-U-N-S number.

## 5. Payments

The app shows the plans but has **no in-app purchase**. After a member pays by M-Pesa or at the clinic, staff change their plan in one of two ways:

- in the clinician dashboard (Programme tab)
- or with `python -m app.manage set-plan --email … --plan plus`

This keeps the first release clear of the stores' purchase rules. Apple allows payment outside the App Store for *real-time* one-to-one services such as consultations, but treats chat and app features as digital content that must use Apple's in-app purchase. Google Play has similar rules.

## 6. Before launch

- **Clinical sign-off:**
  - triage list and outcomes (`TRI` in `app/src/model.js`)
  - screening intervals (`screens()`)
  - crisis numbers (`HELP` in `app/src/app.js`)
  - default targets
- **Booking.** Appointment times are generated as the next working days. Members request a time, and staff confirm it in the clinician dashboard. Connect a real calendar later.
- **Privacy policy and terms** published, covering health data, Gemini processing of meal photos, retention and deletion.
- **Kenya data protection.** Register with the ODPC as a data controller. Ask your lawyer about the Digital Health Act notification and record retention.
- **Backups.** Daily backups running, a copy kept off the server, and `FERNET_KEY` stored separately (see `deploy/DEPLOY.md`).
- **Database changes.** Tables are created automatically on first start. For later changes to the structure, add Alembic migrations.

## Automatic steps

Members tap **Count my steps automatically** on Track → Fitness. The app then reads daily step totals and exercise minutes from **Apple Health** (iPhone) or **Health Connect** (Android) through `@capgo/capacitor-health` (`src/health.js`), on opening and whenever the app comes back to the front, and sends the last 14 days to `POST /api/members/{id}/steps-sync`. Read-only; nothing is written to the phone's health store. In the web demo it fills in sample steps. Store setup is in `app/STORE-SUBMISSION.md`.

## Nuru for diabetes: personal, Kenyan, in the member's language

Modelled on how the Macros AI coach routes diabetic users to their own prompts, adapted for a clinic:

- **Language.** The member picks English, Kiswahili or a mix (Consult › Nuru › Personalise). Nuru's replies, greeting, suggested questions and weekly review follow it.
- **Personal.** Foods they love and avoid, a "keep it affordable" option, and the nutritionist's written guidance all go into Nuru's instructions.
- **Diabetes mode** turns on when the care team sets a diabetes type, or glucose tracking is on. Nuru then:
  - plans on the Kenyan diabetes plate
  - prefers lower-GI local foods from a shared table of 68 Kenyan foods with carbs per usual portion (`backend/app/data/kenya_foods.json`, copied to `app/src/kenya-foods.json`; a test keeps them equal)
  - checks each meal against the care team's per-meal carb budget (defaults: breakfast 30–45 g, lunch and supper 45–60 g, snacks 15–20 g)
  - links meals to the member's own after-meal readings (logged 30 minutes to 3 hours later)
  - ends meal suggestions with a carb line.
- **In the app:** meal scans and meal details show carbs against the budget, the GI band and the after-meal reading. Food search shows carbs and GI and finds Swahili names. The weekly review has a carbs & blood sugar card computed from the logs, not by the AI.
- **Safety.** Unlike Macros AI, Nuru never calculates or changes insulin or medicine doses; doses stay with the doctor. If the care team ticks "can cause lows", Nuru adds hypo first aid (the rule of 15). Readings above 15 or below 4 with symptoms send the member to Check my symptoms or 999 / 112.
- GI bands are approximate (published GI tables and Kenyan studies). The clinic's nutritionist should review `kenya_foods.json` before launch.

Code: `backend/app/diabetes.py` (server) mirrors `nuruRules` in `app/src/ai.js` and `dietOf` / `mealChecks` / `carbMetrics` in `app/src/model.js` (demo).

## Test APK without Android Studio

`.github/workflows/android-apk.yml` builds a debug APK on GitHub (Actions tab › "Build Android test APK"). Set the repository variable `API_URL` to `https://<your domain>/api` first; without it the APK runs in demo mode. The server address can also be set in `app/src/config.js` or with `VITE_API_URL` at build time.
