# Dua Vault

**Your duas, always at hand.** Built for the LaunchGood x Replit *Build a Better Ramadan* buildathon (Productivity track).

People save dua reels on Instagram and then forget them. Dua Vault lets you upload a screenshot of a reel (or paste its caption). AI reads out the dua, you check it, and it goes into a searchable personal library you can come back to and listen to.

- 📸 Screenshot or caption → Claude reads the Arabic, transliteration, meaning, tags and source
- ✅ Nothing is saved until you confirm it. Words the AI wasn't sure about are flagged
- 🔎 Search across Arabic (with or without diacritics), transliteration, meaning, tags and notes
- 🔊 Listen to the Arabic with the phone's built-in Arabic voice
- 📱 Installable to the iPhone home screen, and the vault opens offline
- 👤 Optional sign-in with an emailed code (no password). Duas back up to your account and sync across devices
- 🔒 Works without an account too (duas stay in that browser). The API key never leaves the server

## Run locally

Requires Node.js 18+.

```bash
cp .env.example .env          # then open .env and paste your Anthropic API key
npm install
npm start                     # http://localhost:3000
```

Use `npm run dev` to restart automatically on file changes. Set `PORT` to change the port.

Without `ANTHROPIC_API_KEY` the app still runs. AI reading returns a clear error, and you can still type duas in by hand.

## Accounts and cloud sync (Supabase)

Sign-in is optional. Without these settings the app still works, and each device keeps its own duas.

1. Create a free project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query**, paste everything in [`supabase/schema.sql`](supabase/schema.sql), then click **Run**. This creates the `duas` table with row level security, so each person can only read and change their own duas.
3. **Authentication → Sign In / Providers → Email**: keep Email enabled.
4. **Authentication → Emails → Templates**: in both **Magic Link** and **Confirm signup**, add the code to the message, for example:
   ```html
   <p>Your Dua Vault sign-in code is: <strong>{{ .Token }}</strong></p>
   ```
   The app signs in with this code rather than the link, because on iPhone a link opens in Safari, not in the home-screen app.
5. **Authentication → URL Configuration**: set **Site URL** to your live app URL.
6. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key into `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Both are meant to be public. Never use the `service_role` / secret key here.

**Email delivery:** Supabase's built-in email is for testing. It only sends to members of your Supabase team, at a few emails an hour. To let anyone sign in, connect a free SMTP service under **Project Settings → Authentication → SMTP Settings** (for example Brevo or Resend).

## Deploy on Render

1. Push this repo to GitHub.
2. On [render.com](https://render.com): **New → Web Service** → connect the repo.
3. Settings:
   - **Runtime:** Node
   - **Build command:** `npm install`
   - **Start command:** `npm start`
   - **Environment variables:** `ANTHROPIC_API_KEY` = your key, plus `SUPABASE_URL` and `SUPABASE_ANON_KEY` for accounts
4. Deploy, then open the `https://…onrender.com` URL on your phone.

It also runs as-is on **Railway** or **Fly.io**: any Node host that sets `PORT` works. Set `ANTHROPIC_API_KEY` in that host's environment settings.

## Install on iPhone

Open the live URL in **Safari** → Share → **Add to Home Screen**.

## How it works

| Part | What it does |
| --- | --- |
| `server.js` | Express app. Serves `/public` and one route, `POST /api/extract` (8 MB body limit, 20 requests per 10 min per IP). It calls Claude (`claude-sonnet-5-5`) with the image and/or caption and returns cleaned JSON. Image data is never logged. |
| `public/app.js` | Vanilla JS app: vault, search, tag filters, add flow, client-side image resize (1400px for the AI, 160px thumbnail), confirm form, speech. |
| `public/sw.js` | Caches the app shell and fonts so the saved vault opens offline. |
| `supabase/schema.sql` | The `duas` table and row level security policies. The browser talks to Supabase directly with the public anon key; `/api/config` hands it the URL and key. |

`POST /api/extract` body: `{ "imageBase64": "<jpeg base64, no data: prefix>", "caption": "..." }` (at least one is required).
It returns `{ found, arabic, transliteration, english, tags[], source, uncertain[] }`.

## A note on accuracy

AI can misread Arabic. The prompt tells the model to copy only what's visible and never complete a dua from memory, and the app makes you confirm every dua before saving it. Always verify a dua against a trusted source.
