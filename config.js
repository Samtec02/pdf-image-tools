/* =====================================================================
   PDF & Image Tools – business configuration
   Edit this file, then rebuild the APK (./build.sh).
   ===================================================================== */
window.PIT_CONFIG = {
  /* Your backend (see /server/README.md). Example:
       'https://abcdxyz.supabase.co/functions/v1'
     (Now connected. Emptying this puts the app back in demo mode, which gives Premium away free.) */
  API_BASE: 'https://eeqvzcadnsshycielxmm.supabase.co/functions/v1',

  /* Public half of your token-signing key (printed by server/gen-keys.mjs). Safe to ship. */
  PUBLIC_KEY_JWK: {"kty": "EC", "crv": "P-256", "x": "D1tA_1olkmJf-Q_eACLxXUwVuom1xIWEV5QeEuvJPLM", "y": "KX7Zsi8AkG5lEk3IA2iydgmRUvYvKACPxCbddZY7Y4o", "ext": true},

  /* What free users get. Premium has no limits. */
  FREE: { opsPerDay: 5, maxFileMB: 10, maxFiles: 5, maxPages: 20, premiumToolTrialsPerDay: 1 },

  /* Plans shown when the server cannot be reached.
     SAMPLE PRICES – set your own here AND in the server `plans` table (the server is the authority). */
  CURRENCY: 'GHS',
  PLANS: [
    { id: 'pass_7',   kind: 'pass', title: 'Weekly pass',  price: 5,   days: 7,   note: 'Card or mobile money' },
    { id: 'pass_30',  kind: 'pass', title: 'Monthly pass', price: 15,  days: 30,  note: 'Card or mobile money' },
    { id: 'pass_365', kind: 'pass', title: 'Yearly pass',  price: 120, days: 365, note: 'Card or mobile money' }
  ],
  /* Android app: where the app looks for a newer version. This file is created by build-web.sh and published with the website.
     Users who have the app installed are alerted when it lists a higher versionCode than theirs. */
  UPDATE_URL: 'https://pdftools-lake.vercel.app/version.json',

  /* Shown in About. Fill these in before publishing (Google Play requires a privacy policy). */
  SUPPORT_CONTACT: '',      // e.g. 'WhatsApp +233 ...' or 'support@yourdomain.com'
  PRIVACY_URL: '',
  TERMS_URL: ''
};
