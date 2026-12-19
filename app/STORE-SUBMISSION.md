# Store submission pack — Evolve Well

Copy these into Google Play Console and App Store Connect. Check every answer against how you actually run the service before you submit.

## Listing text

**App name:** Evolve Well

**Subtitle (Apple, 30 characters) / short description (Google, 80 characters):**
- Apple: `Wellness 360 with your doctor`
- Google: `Track food, fitness, mood and women's health with your Evolve Well care team.`

**Full description:**

> Evolve Well brings your Evolve Well Healthcare programme to your phone, so your care team can follow your progress between visits.
>
> • Scan a meal: photograph your plate and get an estimate of calories, protein, carbs and fat. Works with Kenyan dishes like ugali, sukuma wiki, githeri and chapati. Your meals are saved with their photos, with a weekly summary.
> • AI nutrition coach: ask what to eat, get Kenyan meal ideas and a weekly review of your eating, based on your own targets.
> • Food diary, workouts, steps and water.
> • Body composition: weight, body fat, muscle and waist, plus blood glucose for members managing diabetes.
> • Mind: daily mood and sleep check-ins, a private journal, a quick mood screen and a breathing exercise. Premier members can book a psychologist.
> • Women's health: cycle and fertile-window calendar, pregnancy weeks, menopause symptom check-ins and screening reminders.
> • Symptom check: tells you how soon to seek care, from self-care to emergency.
> • Your care team: your doctor sets your daily plan and targets. Message the clinic and request appointments.
>
> Evolve Well is for members of Evolve Well Healthcare. It supports your care and does not replace seeing a doctor. In an emergency call 999 or 112.

**Category:** Health & Fitness (Apple: Medical is also possible; Health & Fitness is usually smoother).
**Age rating:** 17+ / Mature 17+, because of medical and mental-health content. Target audience 18+.
**Keywords (Apple):** `wellness,weight loss,calorie,diabetes,menopause,period,mental health,doctor,Kenya,nutrition`

**Screenshots:** take them from the app in demo mode (sample data):
- iPhone 6.9" (1320 × 2868)
- Android phone (at least 1080 px wide)

Show Home, Scan a meal, Track, Mind, Her health and Care.

## App review notes (Apple "App Review Information" / Google "App access")

Reviewers must be able to sign in. Create a **test member** account in the app with some sample logs, and a **test doctor** account with `python -m app.manage create-staff` (see `deploy/DEPLOY.md`). Then paste:

> Test member: review-member@evolvewellhealthcare.co.ke / (password)
> Test clinician: review-doctor@evolvewellhealthcare.co.ke / (password)
> Members are patients of Evolve Well Healthcare, a licensed clinic in Kenya. Clinicians see the clinic view after signing in. Membership plans are arranged with the clinic for real-time consultations; there are no in-app purchases. Meal scanning and the nutrition coach send the photo or question, with the member's targets and food log, through our server to Google Gemini. Account deletion: Care → Account and privacy → Delete account. Steps: on Track → Fitness, "Count my steps automatically" reads daily step totals and exercise minutes (read only) from Apple Health / Health Connect so the member's fitness coach can follow their activity; nothing is written back and the data is never used for advertising.

## Google Play — Data safety form

| Data type | Collected | Shared | Purpose | Optional? |
|---|---|---|---|---|
| Email address | Yes | No | Account management | Required |
| Name | Yes | No | App functionality, account | Required |
| Health info (weight, glucose, symptoms, cycle, mood) | Yes | No* | App functionality | Optional per feature |
| Fitness info (workouts, steps, active minutes, read from Health Connect if the member connects it) | Yes | No | App functionality | Optional |
| Photos (meal photos) | Yes, stored with the meal on Evolve Well's server | No* | App functionality (AI estimate, food diary) | Optional |
| Messages (in-app messages with care team) | Yes | No | App functionality | Optional |
| AI coach chats (with Nuru) | Yes, stored, read by the member's nutritionist | No* | App functionality | Optional |

\* Data is stored on Evolve Well's own server, hosted by Angani in Nairobi. Meal photos are passed to Google Gemini, which processes them as a service provider. Google Play does not count service providers as "sharing".

Also answer:
- Data encrypted in transit: **Yes**
- Users can request deletion: **Yes, in the app** (Care → Account and privacy → Delete account)
- Health apps declaration: choose the categories that fit, such as nutrition and weight management, medical care / telehealth, mental health, and reproductive health.

## Steps from Apple Health and Health Connect

The app reads **daily step totals and exercise time only**, and writes nothing.

**Apple (HealthKit)**
- In Xcode → App target → Signing & Capabilities, add **HealthKit** (the entitlement file `ios/App/App/App.entitlements` is already linked; Xcode also turns the capability on for your App ID). Leave "Clinical Health Records" and "Background Delivery" off.
- `Info.plist` already has `NSHealthShareUsageDescription` (why we read) and `NSHealthUpdateUsageDescription`.
- Review guideline 5.1.3: health data must not be used for advertising or sold, and must not be stored in iCloud. The privacy policy must say what is read and why.

**Google (Health Connect)**
- The Android manifest asks only for `READ_STEPS` and `READ_EXERCISE`; the many other health permissions the plugin declares are removed.
- Play Console → App content → **Health apps** and **Health Connect permissions**: declare each permission with its reason ("show the member their daily steps and share them with their fitness coach"). Google reviews this declaration before the release goes live; allow a few extra days.
- The privacy-policy link Health Connect shows is set in `android/app/src/main/res/values/strings.xml` (`health_connect_privacy_policy_url`). Point it at your real policy.
- Members need the Health Connect app (built into Android 14 and later; from the Play Store on Android 9–13).

## Apple — App Privacy ("nutrition label")

Data **linked to the user**, used for **App Functionality**, **not** used for tracking:
- Contact info: email address, name
- Health & Fitness: health, fitness
- User content: photos (meal photos, stored with the meal), other user content (messages, journal, AI coach chat)
- Identifiers: user ID

No advertising, no third-party tracking, no analytics SDK.

## Before you press Submit

- [ ] Backend running on the Angani VPS (`deploy/DEPLOY.md`). `API_URL` set in `src/config.js`. `/api/health` answers. Gemini key set.
- [ ] Privacy policy and terms live at the URLs in `src/config.js`, covering health data, Gemini processing, retention, deletion and contact details.
- [ ] ODPC registration certificate in place.
- [ ] Clinical sign-off on triage, screening and crisis content.
- [ ] Steps tested on a real iPhone and a real Android phone (simulators have no step data). HealthKit capability on; Health Connect declaration approved.
- [ ] Test accounts created and working on a real phone.
- [ ] Screenshots, icon (generated), and description in both stores.
- [ ] Android: signed `.aab` uploaded. Organisation account, or 12 testers for 14 days if it is a new personal account.
- [ ] iOS: archive uploaded from Xcode. Export compliance is answered by `ITSAppUsesNonExemptEncryption = false` (the app only uses standard HTTPS).

## Production-signed Android builds (APK and Play Store bundle)

GitHub builds the production APK and the `.aab` bundle for Google Play once these four repository secrets exist
(Settings › Secrets and variables › Actions › **Secrets** tab): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Without them it builds a debug APK.

Make the upload key once, on your laptop (WSL or Ubuntu):

```bash
sudo apt install -y openjdk-21-jdk-headless
keytool -genkeypair -v -keystore ~/evolve-upload.jks -alias evolve -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 ~/evolve-upload.jks; echo
```

- `ANDROID_KEYSTORE_BASE64`: the long line the last command prints.
- `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_PASSWORD`: the password you chose (keytool uses the same one for both).
- `ANDROID_KEY_ALIAS`: `evolve`.

Keep `evolve-upload.jks` and its password in a password manager and off GitHub. Every update to the app must be signed
with the same key. On Google Play, turn on Play App Signing (the default): Google then holds the final signing key, and
a lost upload key can be replaced through Play support.

A production APK is signed differently from the debug test APKs: uninstall any test copy from a phone before installing
it. Each GitHub build has a higher version number, so later production APKs install over earlier ones.
