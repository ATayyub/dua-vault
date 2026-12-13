# Dua Vault

**Your duas, always at hand.** Built for the LaunchGood x Replit *Build a Better Ramadan* buildathon (Productivity track).

People save dua reels on Instagram and then forget them. Dua Vault lets you upload a screenshot of a reel (or paste its caption). AI reads out the dua, you check it, and it goes into a searchable personal library you can come back to and listen to.

- 📸 Screenshot or caption → Claude reads the Arabic, transliteration, meaning, tags and source
- ✅ Nothing is saved until you confirm it. Words the AI wasn't sure about are flagged
- 🔎 Search across Arabic (with or without diacritics), transliteration, meaning, tags and notes
- 🔊 Listen to the Arabic and the meaning with the phone's built-in voices
- 📱 Installable to the iPhone home screen, and the vault opens offline
- 🔒 No accounts. Duas stay in your browser (localStorage). The API key never leaves the server

## Run locally

Requires Node.js 18+.

```bash
cp .env.example .env          # then open .env and paste your Anthropic API key
npm install
npm start                     # http://localhost:3000
```

Use `npm run dev` to restart automatically on file changes. Set `PORT` to change the port.

Without `ANTHROPIC_API_KEY` the app still runs. AI reading returns a clear error, and you can still type duas in by hand.

## Deploy on Render

1. Push this repo to GitHub.
2. On [render.com](https://render.com): **New → Web Service** → connect the repo.
3. Settings:
   - **Runtime:** Node
   - **Build command:** `npm install`
   - **Start command:** `npm start`
   - **Environment variable:** `ANTHROPIC_API_KEY` = your key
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

`POST /api/extract` body: `{ "imageBase64": "<jpeg base64, no data: prefix>", "caption": "..." }` (at least one is required).
It returns `{ found, arabic, transliteration, english, tags[], source, uncertain[] }`.

## A note on accuracy

AI can misread Arabic. The prompt tells the model to copy only what's visible and never complete a dua from memory, and the app makes you confirm every dua before saving it. Always verify a dua against a trusted source.
