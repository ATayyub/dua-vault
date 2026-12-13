'use strict';

require('dotenv').config({ quiet: true });

const path = require('path');
const express = require('express');
const AnthropicSDK = require('@anthropic-ai/sdk');

const Anthropic = AnthropicSDK.default || AnthropicSDK;

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'claude-sonnet-5-5';
const API_KEY = (process.env.ANTHROPIC_API_KEY || '').trim();
const HAS_KEY = API_KEY.length > 0 && !API_KEY.includes('your-key-here');

const client = HAS_KEY ? new Anthropic({ apiKey: API_KEY, maxRetries: 1, timeout: 60_000 }) : null;

// Supabase powers sign-in and cloud sync. The URL and anon (publishable) key are
// designed to be public: row level security in supabase/schema.sql protects the data.
function readSupabaseUrl() {
  const raw = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol === 'https:' || (local && u.protocol === 'http:')) return u.origin;
  } catch {}
  console.warn('SUPABASE_URL is not a valid https URL; sign-in is off.');
  return '';
}
const SUPABASE_URL = readSupabaseUrl();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || '').trim();
const HAS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.includes('your-'));
const SUPABASE_JS = path.join(path.dirname(require.resolve('@supabase/supabase-js/package.json')), 'dist/umd/supabase.js');

const ALLOWED_TAGS = [
  'forgiveness', 'protection', 'anxiety', 'rizq', 'family', 'travel',
  'health', 'guidance', 'gratitude', 'ramadan', 'morning-evening', 'other',
];

const PROMPT =
  'You read screenshots or captions from Instagram reels that contain a dua (supplication). ' +
  'Copy ONLY what is actually visible or written. Never invent or complete Arabic from memory. ' +
  'Return ONLY a JSON object with keys: found (boolean), arabic (string, keep diacritics if visible), ' +
  'transliteration (string, empty if not shown), english (string, the meaning as written, or a faithful ' +
  'short translation if only Arabic is shown), tags (array of up to 3 from: forgiveness, protection, ' +
  'anxiety, rizq, family, travel, health, guidance, gratitude, ramadan, morning-evening, other), source ' +
  '(string, a Quran or hadith reference ONLY if stated in the input, else empty), uncertain (array of ' +
  'short strings naming words or lines you could not read clearly). If no dua is present set found to false.';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render / Railway / Fly sit behind one proxy

// Basic security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      `connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com${HAS_SUPABASE ? ' ' + SUPABASE_URL : ''}`,
      "manifest-src 'self'",
      "worker-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  next();
});

// ---- Simple in-memory per-IP rate limit: 20 requests / 10 minutes ----
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 20;
const hits = new Map();

function rateLimit(req, res, next) {
  const now = Date.now();
  const ip = req.ip || 'unknown';
  let entry = hits.get(ip);
  if (!entry || now > entry.reset) {
    entry = { count: 0, reset: now + RATE_WINDOW_MS };
    hits.set(ip, entry);
  }
  entry.count += 1;
  res.setHeader('RateLimit-Limit', String(RATE_MAX));
  res.setHeader('RateLimit-Remaining', String(Math.max(0, RATE_MAX - entry.count)));
  if (entry.count > RATE_MAX) {
    const retry = Math.ceil((entry.reset - now) / 1000);
    res.setHeader('Retry-After', String(retry));
    return res.status(429).json({
      error: `You've read a lot of duas in a short time. Please wait about ${Math.ceil(retry / 60)} minute(s) and try again.`,
      code: 'rate_limited',
    });
  }
  next();
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, e] of hits) if (now > e.reset) hits.delete(ip);
}, 60 * 1000).unref();

// ---- Helpers ----
function str(v, max = 4000) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function strArr(v, maxItems, maxLen = 120) {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, maxLen)).slice(0, maxItems);
}

function normalize(raw) {
  const tags = strArr(raw.tags, 10, 40)
    .map((t) => t.toLowerCase())
    .filter((t, i, a) => ALLOWED_TAGS.includes(t) && a.indexOf(t) === i)
    .slice(0, 3);
  const out = {
    found: raw.found === true || raw.found === 'true',
    arabic: str(raw.arabic),
    transliteration: str(raw.transliteration),
    english: str(raw.english),
    tags,
    source: str(raw.source, 300),
    uncertain: strArr(raw.uncertain, 12),
  };
  if (out.found && !out.arabic && !out.english && !out.transliteration) out.found = false;
  return out;
}

function parseModelJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(text.slice(start, end + 1));
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

// ---- API ----
app.post('/api/extract', rateLimit, express.json({ limit: '8mb' }), async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  let imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const caption = str(body.caption, 5000);

  // Be forgiving if a data: prefix sneaks in.
  if (imageBase64.startsWith('data:')) imageBase64 = imageBase64.slice(imageBase64.indexOf(',') + 1);

  if (!imageBase64 && !caption) {
    return res.status(400).json({ error: 'Add a screenshot or paste a caption first.', code: 'empty' });
  }
  if (imageBase64 && !/^[A-Za-z0-9+/=\s]+$/.test(imageBase64)) {
    return res.status(400).json({ error: "That image couldn't be read. Try a different screenshot.", code: 'bad_image' });
  }

  if (!client) {
    return res.status(503).json({
      error: 'The server has no ANTHROPIC_API_KEY set, so AI reading is off. You can still type duas in yourself.',
      code: 'no_api_key',
    });
  }

  const content = [];
  if (imageBase64) {
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageBase64.replace(/\s/g, '') } });
  }
  content.push({
    type: 'text',
    text: caption
      ? `Reel caption (copied by the user):\n"""\n${caption}\n"""\n\nReturn only the JSON object.`
      : 'Read the dua in this screenshot. Return only the JSON object.',
  });

  try {
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: PROMPT,
      messages: [{ role: 'user', content }],
    });
    const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    const parsed = parseModelJson(text);
    if (!parsed) {
      return res.status(502).json({ error: "The AI reply couldn't be understood. Please try again.", code: 'bad_ai_reply' });
    }
    return res.json(normalize(parsed));
  } catch (err) {
    // Never log request bodies or image data — only status and type.
    const status = err && typeof err.status === 'number' ? err.status : 0;
    console.error(`[extract] Anthropic error status=${status} type=${err && err.name}`);
    if (err instanceof Anthropic.APIConnectionError) {
      return res.status(504).json({ error: "Couldn't reach the AI service. Check back in a moment.", code: 'upstream_unreachable' });
    }
    if (status === 400) {
      return res.status(422).json({ error: "That image couldn't be read. Try a clearer screenshot or paste the caption.", code: 'unreadable' });
    }
    if (status === 401 || status === 403) {
      return res.status(500).json({ error: "The server's AI key isn't working. The app owner needs to check it.", code: 'bad_api_key' });
    }
    if (status === 429 || status === 529 || status >= 500) {
      return res.status(503).json({ error: 'The AI is busy right now. Please try again in a minute.', code: 'upstream_busy' });
    }
    return res.status(500).json({ error: 'Something went wrong reading that. Please try again.', code: 'server_error' });
  }
});

app.get('/api/health', (req, res) => res.json({ ok: true, ai: HAS_KEY, accounts: HAS_SUPABASE }));

app.get('/api/config', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(HAS_SUPABASE ? { supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY } : { supabaseUrl: '', supabaseAnonKey: '' });
});

app.get('/vendor/supabase.js', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(SUPABASE_JS);
});

app.all('/api/{*rest}', (req, res) => res.status(404).json({ error: 'Not found', code: 'not_found' }));

// ---- Static frontend ----
const PUBLIC_DIR = path.join(__dirname, 'public');
app.use(
  express.static(PUBLIC_DIR, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js') || filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      if (filePath.endsWith('manifest.json')) res.setHeader('Content-Type', 'application/manifest+json');
    },
  })
);
app.get('/{*rest}', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

// ---- JSON error handler (body too large, bad JSON, etc.) ----
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That image is too large. Try a smaller screenshot.', code: 'too_large' });
  }
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return res.status(400).json({ error: 'The request was not valid JSON.', code: 'bad_json' });
  }
  console.error(`[server] ${err && err.name}: ${err && err.message}`);
  res.status(500).json({ error: 'Something went wrong. Please try again.', code: 'server_error' });
});

app.listen(PORT, () => {
  console.log(`Dua Vault running on http://localhost:${PORT}`);
  if (!HAS_SUPABASE) console.warn('SUPABASE_URL / SUPABASE_ANON_KEY not set: accounts and cloud sync are off (duas stay on each device).');
  if (!HAS_KEY) console.warn('ANTHROPIC_API_KEY is not set: /api/extract will return a clear error until you add it to .env');
});
