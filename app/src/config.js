// ─────────────────────────────────────────────────────────────
// Evolve Well 360 — app configuration
// API_URL: address of your Python backend on the Angani VPS, ending in /api.
// While it is empty the app runs in DEMO mode with sample data on the device.
// ─────────────────────────────────────────────────────────────

// Set it here, or at build time with VITE_API_URL (the GitHub APK build uses the repository variable API_URL).
export const API_URL = import.meta.env.VITE_API_URL || '';   // e.g. 'https://app.evolvewellhealthcare.co.ke/api'

export const CLINIC = {
  name: 'Evolve Well Healthcare',
  website: 'https://evolvewellhealthcare.co.ke',
  // Publish these pages before submitting to the stores.
  privacyUrl: 'https://evolvewellhealthcare.co.ke/privacy',
  termsUrl: 'https://evolvewellhealthcare.co.ke/terms',
  supportEmail: 'support@evolvewellhealthcare.co.ke'
};

// Membership plans, shown for information. The clinic changes a member's plan in the
// clinician portal after payment (see README, "Payments").
export const PLANS = {
  essential: { n: 'Essential', p: 1500, f: ['Food, fitness and body tracking', 'Exercise plan from a fitness coach', 'AI meal scans (5 a day)', 'Symptom triage', 'Mood and cycle tracking'] },
  plus: { n: 'Plus', p: 4500, f: ['Everything in Essential', 'More AI meal scans (30 a day)', 'Monthly doctor video consult', 'Nuru, the AI nutrition coach, reviewed by a nutritionist', "Women's health programme"] },
  premier: { n: 'Premier', p: 9500, f: ['Everything in Plus', 'Doctor follow-up every two weeks', '2 psychologist sessions a month', 'Medical weight-loss and diabetes programme', 'Quarterly lab panel'] }
};

// The web build of the clinician portal is served by the same server as the API,
// so in a browser on that domain it can use the API without configuration.
const sameOrigin = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname) ? location.origin + '/api' : '';
export const API = API_URL || sameOrigin;
export const DEMO = !API;
