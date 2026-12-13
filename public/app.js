/* Dua Vault: vanilla JS single page app. All user/AI text goes through textContent. */
(() => {
  'use strict';

  const STORE_KEY = 'duaVault.v1';
  const $ = (sel) => document.querySelector(sel);

  const SHADES = {
    forgiveness: '#ECECEA', protection: '#111111', anxiety: '#D6D6D3', rizq: '#F8F8F6',
    family: '#BDBDBA', travel: '#9C9C99', health: '#E2E2DF', guidance: '#2E2E2E',
    gratitude: '#C9C9C6', ramadan: '#000000', 'morning-evening': '#FFFFFF', other: '#EFEFED',
  };
  const DARK_TAGS = new Set(['protection', 'guidance', 'ramadan']);

  const SAMPLES = [
    {
      id: 'sample-2-201',
      arabic: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
      translit: "Rabbana atina fid-dunya hasanatan wa fil-akhirati hasanatan wa qina 'adhaban-nar",
      english: 'Our Lord, give us good in this world and good in the Hereafter, and protect us from the punishment of the Fire.',
      tags: ['guidance', 'protection'],
      note: 'Sample dua · Quran 2:201',
      link: '',
      thumb: '',
      sample: true,
      added: 1,
    },
    {
      id: 'sample-qadr',
      arabic: 'اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي',
      translit: "Allahumma innaka 'afuwwun tuhibbul-'afwa fa'fu 'anni",
      english: 'O Allah, You are Most Forgiving and You love forgiveness, so forgive me.',
      tags: ['ramadan', 'forgiveness'],
      note: 'Sample dua · Laylat al-Qadr. Taught by the Prophet ﷺ to Aisha (Tirmidhi 3513)',
      link: '',
      thumb: '',
      sample: true,
      added: 2,
    },
  ];

  // ---------- State ----------
  const state = {
    duas: load(),
    query: '',
    tag: 'all',
    openId: null,
    pending: null, // { base64, thumb, preview }
    lastExtract: null,
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw === null) {
        const seeded = SAMPLES.map((s) => ({ ...s }));
        localStorage.setItem(STORE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((d) => d && typeof d === 'object' && d.id) : [];
    } catch {
      return SAMPLES.map((s) => ({ ...s }));
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state.duas));
      return true;
    } catch {
      toast('Storage is full. Delete a few duas and try again.');
      return false;
    }
  }

  // ---------- Utils ----------
  function el(tag, opts = {}, children = []) {
    const node = document.createElement(tag);
    if (opts.className) node.className = opts.className;
    if (opts.text != null) node.textContent = opts.text;
    if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
    for (const c of children) if (c) node.appendChild(c);
    return node;
  }

  function svgIcon(pathD, size = 18) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', pathD);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2.2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
    return svg;
  }

  function hashLightGray(tag) {
    let h = 0;
    for (let i = 0; i < tag.length; i++) h = (h * 31 + tag.charCodeAt(i)) >>> 0;
    const l = 88 + (h % 8); // 88%–95% lightness, zero saturation
    return `hsl(0, 0%, ${l}%)`;
  }

  function shadeFor(dua) {
    const t = (dua.tags && dua.tags[0]) || 'other';
    return { bg: SHADES[t] || hashLightGray(t), dark: DARK_TAGS.has(t) };
  }

  function isHttpsUrl(s) {
    if (typeof s !== 'string' || !s.startsWith('https://')) return false;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' && !!u.hostname;
    } catch {
      return false;
    }
  }

  function parseTags(s) {
    return String(s || '')
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-؀-ۿ]/g, '').slice(0, 30))
      .filter((t, i, a) => t && a.indexOf(t) === i)
      .slice(0, 6);
  }

  function uid() {
    return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  }

  let toastTimer;
  function toast(msg, ms = 2800) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    t.style.animation = 'none';
    void t.offsetWidth;
    t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }

  // ---------- Navigation ----------
  const VIEWS = { vault: '#view-vault', add: '#view-add', account: '#view-account' };
  function go(tab) {
    if (!VIEWS[tab]) tab = 'vault';
    for (const [name, sel] of Object.entries(VIEWS)) $(sel).hidden = name !== tab;
    document.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // restart rise animation
    const v = $(VIEWS[tab]);
    v.style.animation = 'none';
    void v.offsetWidth;
    v.style.animation = '';
    if (tab === 'vault') renderVault();
    if (tab === 'account') { hideError('#acct-error'); updateAccountUI(); }
    window.scrollTo(0, 0);
  }

  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

  // ---------- Vault rendering ----------
  function matches(d, q) {
    if (!q) return true;
    const hay = [d.arabic, d.translit, d.english, d.note, (d.tags || []).join(' ')].join(' ').toLowerCase();
    // Also match Arabic without diacritics
    const strip = (s) => s.replace(/[ً-ٰٟۖ-ۭـ]/g, '');
    return hay.includes(q) || strip(hay).includes(strip(q));
  }

  function renderVault() {
    const duas = [...state.duas].sort((a, b) => (b.added || 0) - (a.added || 0));
    const n = duas.length;
    $('#count-line').textContent = `${n} ${n === 1 ? 'dua' : 'duas'} saved. Tap one to open it.`;

    // chips
    const allTags = [];
    duas.forEach((d) => (d.tags || []).forEach((t) => { if (!allTags.includes(t)) allTags.push(t); }));
    if (state.tag !== 'all' && !allTags.includes(state.tag)) state.tag = 'all';
    const chips = $('#chips');
    chips.replaceChildren();
    if (allTags.length >= 2) {
      chips.hidden = false;
      ['all', ...allTags].forEach((t) => {
        const c = el('button', { className: 'chip', text: t === 'all' ? 'All' : t, attrs: { type: 'button', 'aria-pressed': String(state.tag === t) } });
        c.addEventListener('click', () => { state.tag = t; renderVault(); });
        chips.appendChild(c);
      });
    } else {
      chips.hidden = true;
    }

    const q = state.query.trim().toLowerCase();
    const shown = duas.filter((d) => (state.tag === 'all' || (d.tags || []).includes(state.tag)) && matches(d, q));

    const list = $('#list');
    list.replaceChildren();
    shown.forEach((d, i) => list.appendChild(renderCard(d, i)));

    $('#empty').hidden = n !== 0;
    $('#no-results').hidden = !(n > 0 && shown.length === 0);
  }

  function renderCard(d, index) {
    const { bg, dark } = shadeFor(d);
    const open = state.openId === d.id;
    const card = el('article', { className: `card${dark ? ' dark' : ''}${open ? ' open' : ''}`, attrs: { 'data-id': d.id } });
    card.style.setProperty('--card-bg', bg);
    card.style.animationDelay = `${Math.min(index, 8) * 40}ms`;

    const head = el('div', { className: 'card-head', attrs: { role: 'button', tabindex: '0', 'aria-expanded': String(open) } });
    const top = el('div', { className: 'card-top' });
    if (d.sample) top.appendChild(el('span', { className: 'badge', text: 'Sample' }));
    const chev = svgIcon('M6 9l6 6 6-6', 20);
    chev.classList.add('chev');
    top.appendChild(chev);
    head.appendChild(top);

    if (d.arabic) head.appendChild(el('p', { className: 'arabic', text: d.arabic, attrs: { lang: 'ar', dir: 'rtl' } }));
    if (d.translit) head.appendChild(el('p', { className: 'translit', text: d.translit }));
    if (d.english) head.appendChild(el('p', { className: 'meaning', text: d.english }));

    const toggle = () => {
      state.openId = state.openId === d.id ? null : d.id;
      renderVault();
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
    card.appendChild(head);

    if (open) {
      const body = el('div', { className: 'card-body' });
      if (d.thumb && typeof d.thumb === 'string' && d.thumb.startsWith('data:image/')) {
        body.appendChild(el('img', { className: 'card-thumb', attrs: { src: d.thumb, alt: 'Reel screenshot' } }));
      }
      if (d.tags && d.tags.length) {
        const tags = el('div', { className: 'tags' });
        d.tags.forEach((t) => tags.appendChild(el('span', { className: 'tag', text: t })));
        body.appendChild(tags);
      }
      if (d.note) body.appendChild(el('p', { className: 'note', text: d.note }));

      const actions = el('div', { className: 'actions' });
      const mkBtn = (label, fn, cls = 'btn') => {
        const b = el('button', { className: cls, text: label, attrs: { type: 'button' } });
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
        actions.appendChild(b);
        return b;
      };
      mkBtn('Copy', () => copyDua(d));
      if (d.arabic) mkBtn('Hear Arabic', () => speakArabic(d.arabic));
      if (isHttpsUrl(d.link)) {
        const a = el('a', { className: 'btn', text: 'Open reel', attrs: { href: d.link, target: '_blank', rel: 'noopener noreferrer' } });
        actions.appendChild(a);
      }
      mkBtn('Delete', () => deleteDua(d), 'btn-text');
      body.appendChild(actions);
      card.appendChild(body);
    }
    return card;
  }

  $('#search').addEventListener('input', (e) => { state.query = e.target.value; renderVault(); });
  $('#clear-search').addEventListener('click', () => {
    state.query = '';
    state.tag = 'all';
    $('#search').value = '';
    renderVault();
  });

  async function copyDua(d) {
    const text = [d.arabic, d.translit, d.english, d.note].filter(Boolean).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied');
    } catch {
      const ta = el('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('Copied'); } catch { toast("Couldn't copy on this device"); }
      ta.remove();
    }
  }

  function deleteDua(d) {
    if (!confirm('Delete this dua from your vault?')) return;
    state.duas = state.duas.filter((x) => x.id !== d.id);
    if (state.openId === d.id) state.openId = null;
    if (!d.sample && (d.synced || acct.user)) saveDeleted([...loadDeleted(), d.id]);
    persist();
    renderVault();
    toast('Deleted');
    sync();
  }

  // ---------- Narration (Web Speech API) ----------
  let voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = window.speechSynthesis.getVoices() || [];
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
  }

  function pickVoice(prefix, preferred) {
    const list = voices.filter((v) => (v.lang || '').toLowerCase().replace('_', '-').startsWith(prefix));
    return list.find((v) => (v.lang || '').replace('_', '-') === preferred) || list[0] || null;
  }

  function speakArabic(text) {
    if (!('speechSynthesis' in window)) {
      toast("This browser can't read aloud.");
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel(); // tapping while speaking stops the current speech first
    if (!voices.length) loadVoices();

    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ar-SA';
    u.rate = 0.85;
    const v = pickVoice('ar', 'ar-SA');
    if (v) u.voice = v;
    else if (voices.length) {
      toast('No Arabic voice on this device. Add one in Settings → Accessibility → Spoken Content → Voices.', 4500);
      return;
    }
    u.onerror = (e) => { if (e.error !== 'canceled' && e.error !== 'interrupted') toast("Couldn't play audio."); };
    // Safari needs a tick after cancel()
    setTimeout(() => synth.speak(u), 60);
  }

  // ---------- Add: image handling ----------
  const fileInput = $('#file');
  const uploadTile = $('#upload-tile');

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  function drawScaled(img, maxSide, quality) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, cw, ch);
    return c.toDataURL('image/jpeg', quality);
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    hideError('#add-error');
    try {
      const { img, url } = await loadImage(file);
      const full = drawScaled(img, 1400, 0.85);
      const thumb = drawScaled(img, 160, 0.7);
      URL.revokeObjectURL(url);
      state.pending = { base64: full.slice(full.indexOf(',') + 1), thumb, preview: full };
      const prev = $('#upload-preview');
      prev.src = full;
      prev.hidden = false;
      uploadTile.classList.add('has-image');
      $('#upload-title').textContent = 'Screenshot ready';
      $('#upload-sub').textContent = 'Tap to change it';
      $('#clear-image').hidden = false;
    } catch {
      clearImage();
      showError('#add-error', "That image couldn't be opened. Try a PNG or JPEG screenshot.");
    }
  });

  function clearImage() {
    state.pending = null;
    fileInput.value = '';
    const prev = $('#upload-preview');
    prev.hidden = true;
    prev.removeAttribute('src');
    uploadTile.classList.remove('has-image');
    $('#upload-title').textContent = 'Upload a reel screenshot';
    $('#upload-sub').textContent = 'Tap to choose from Photos';
    $('#clear-image').hidden = true;
  }
  $('#clear-image').addEventListener('click', clearImage);

  function showError(sel, msg) {
    const e = $(sel);
    e.textContent = msg;
    e.hidden = false;
  }
  function hideError(sel) { $(sel).hidden = true; }

  // ---------- Add: extraction ----------
  const addForm = $('#add-form');
  const readBtn = $('#read-btn');

  function setStep(step) {
    addForm.hidden = step !== 'input' && step !== 'loading';
    $('#skeleton').hidden = step !== 'loading';
    $('#not-found').hidden = step !== 'notfound';
    $('#confirm-form').hidden = step !== 'confirm';
    readBtn.disabled = step === 'loading';
    readBtn.textContent = step === 'loading' ? 'Reading...' : 'Read the dua';
    $('#manual-btn').disabled = step === 'loading';
  }

  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError('#add-error');
    const caption = $('#caption').value.trim();
    const link = $('#link').value.trim();
    if (!state.pending && !caption) {
      showError('#add-error', 'Add a screenshot or paste a caption first.');
      return;
    }
    if (link && !isHttpsUrl(link)) {
      showError('#add-error', 'Reel links must start with https://');
      return;
    }
    if (!navigator.onLine) {
      showError('#add-error', "You're offline. AI reading needs internet. You can still type the dua in yourself.");
      return;
    }

    setStep('loading');
    $('#skeleton').scrollIntoView({ behavior: 'smooth', block: 'center' });
    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: state.pending ? state.pending.base64 : '', caption }),
      });
      let data = null;
      try { data = await res.json(); } catch { data = null; }

      if (!res.ok) {
        setStep('input');
        let msg = (data && data.error) || 'Something went wrong. Please try again.';
        if (res.status === 429 && !(data && data.error)) msg = 'Too many requests. Please wait a few minutes and try again.';
        if (res.status === 413) msg = 'That image is too large. Try a smaller screenshot.';
        showError('#add-error', msg);
        return;
      }
      state.lastExtract = data;
      if (!data || !data.found) {
        setStep('notfound');
        return;
      }
      openConfirm({
        arabic: data.arabic,
        translit: data.transliteration,
        english: data.english,
        tags: data.tags,
        note: data.source,
        link,
        uncertain: data.uncertain,
      });
    } catch {
      setStep('input');
      showError('#add-error', navigator.onLine
        ? "Couldn't reach the server. Check your connection and try again."
        : "You're offline. AI reading needs internet. You can still type the dua in yourself.");
    }
  });

  function openConfirm(v) {
    $('#f-arabic').value = v.arabic || '';
    $('#f-translit').value = v.translit || '';
    $('#f-english').value = v.english || '';
    $('#f-tags').value = (v.tags || []).join(', ');
    $('#f-note').value = v.note || '';
    $('#f-link').value = v.link || '';
    const list = $('#uncertain-list');
    list.replaceChildren();
    const unc = Array.isArray(v.uncertain) ? v.uncertain.filter(Boolean) : [];
    unc.forEach((u) => list.appendChild(el('li', { text: String(u) })));
    $('#uncertain-wrap').hidden = unc.length === 0;
    hideError('#confirm-error');
    setStep('confirm');
    document.querySelectorAll('#confirm-form textarea').forEach(autosize);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function autosize(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight + 4, 480)}px`;
  }
  document.querySelectorAll('#confirm-form textarea, #caption').forEach((ta) =>
    ta.addEventListener('input', () => autosize(ta)));

  function manualEntry() {
    openConfirm({ link: $('#link').value.trim() });
    $('#f-arabic').focus({ preventScroll: true });
  }
  $('#manual-btn').addEventListener('click', manualEntry);
  $('#nf-manual').addEventListener('click', manualEntry);
  $('#try-again').addEventListener('click', () => setStep('input'));
  $('#cancel-confirm').addEventListener('click', () => setStep('input'));

  $('#confirm-form').addEventListener('submit', (e) => {
    e.preventDefault();
    hideError('#confirm-error');
    const arabic = $('#f-arabic').value.trim();
    const translit = $('#f-translit').value.trim();
    const english = $('#f-english').value.trim();
    const link = $('#f-link').value.trim();
    if (!arabic && !english && !translit) {
      showError('#confirm-error', 'Add the Arabic or the meaning before saving.');
      return;
    }
    if (link && !isHttpsUrl(link)) {
      showError('#confirm-error', 'Reel links must start with https://');
      return;
    }
    const dua = {
      id: uid(),
      arabic: arabic.slice(0, 4000),
      translit: translit.slice(0, 4000),
      english: english.slice(0, 4000),
      tags: parseTags($('#f-tags').value),
      note: $('#f-note').value.trim().slice(0, 2000),
      link: link,
      thumb: state.pending ? state.pending.thumb : '',
      added: Date.now(),
      synced: false,
    };
    state.duas.push(dua);
    if (!persist()) {
      state.duas.pop();
      return;
    }
    // reset add flow
    clearImage();
    $('#caption').value = '';
    $('#link').value = '';
    setStep('input');

    state.openId = dua.id;
    state.query = '';
    state.tag = 'all';
    $('#search').value = '';
    go('vault');
    requestAnimationFrame(() => {
      const card = document.querySelector(`.card[data-id="${CSS.escape(dua.id)}"]`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    toast(acct.user ? 'Saved and backing up' : 'Saved to your vault');
    sync();
  });

  // ---------- Online / offline ----------
  function updateOnline() {
    $('#online-note').textContent = navigator.onLine
      ? 'AI reading needs an internet connection.'
      : "You're offline. AI reading needs internet, but you can type duas in yourself.";
  }
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
  updateOnline();

  // ---------- Accounts + cloud sync (Supabase) ----------
  const DELETED_KEY = 'duaVault.deleted.v1';
  const CONFIG_KEY = 'duaVault.config.v1';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const acct = { sb: null, user: null, status: 'idle', lastSync: 0, syncing: null, again: false, otpEmail: '' };

  function loadDeleted() {
    try {
      const a = JSON.parse(localStorage.getItem(DELETED_KEY) || '[]');
      return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : [];
    } catch { return []; }
  }
  function saveDeleted(ids) {
    try { localStorage.setItem(DELETED_KEY, JSON.stringify([...new Set(ids)])); } catch {}
  }

  function toRow(d, userId) {
    const thumbOk = typeof d.thumb === 'string' && d.thumb.startsWith('data:image/jpeg;base64,') && d.thumb.length <= 60000;
    return {
      user_id: userId,
      id: String(d.id).slice(0, 64),
      arabic: String(d.arabic || '').slice(0, 4000),
      translit: String(d.translit || '').slice(0, 4000),
      english: String(d.english || '').slice(0, 4000),
      tags: (Array.isArray(d.tags) ? d.tags : []).slice(0, 6),
      note: String(d.note || '').slice(0, 2000),
      link: isHttpsUrl(d.link) ? d.link : '',
      thumb: thumbOk ? d.thumb : '',
      added: Number(d.added) || Date.now(),
      updated_at: new Date().toISOString(),
    };
  }
  function fromRow(r) {
    return {
      id: r.id, arabic: r.arabic || '', translit: r.translit || '', english: r.english || '',
      tags: Array.isArray(r.tags) ? r.tags : [], note: r.note || '', link: r.link || '',
      thumb: r.thumb || '', added: Number(r.added) || 0, synced: true,
    };
  }

  // Push local changes (deletes, then new/edited duas), then pull the account's full list.
  function sync() {
    if (!acct.sb || !acct.user) return Promise.resolve();
    if (!navigator.onLine) { acct.status = 'offline'; updateAccountUI(); return Promise.resolve(); }
    if (acct.syncing) { acct.again = true; return acct.syncing; }
    const userId = acct.user.id;
    acct.status = 'syncing';
    updateAccountUI();
    acct.syncing = (async () => {
      try {
        const deleted = loadDeleted();
        if (deleted.length) {
          const { error } = await acct.sb.from('duas').delete().in('id', deleted);
          if (error) throw error;
          saveDeleted(loadDeleted().filter((id) => !deleted.includes(id)));
        }
        const pending = state.duas.filter((d) => !d.sample && !d.synced);
        if (pending.length) {
          const { error } = await acct.sb.from('duas').upsert(pending.map((d) => toRow(d, userId)), { onConflict: 'user_id,id' });
          if (error) throw error;
          const ids = new Set(pending.map((d) => d.id));
          state.duas.forEach((d) => { if (ids.has(d.id)) d.synced = true; });
        }
        const { data, error } = await acct.sb.from('duas')
          .select('id,arabic,translit,english,tags,note,link,thumb,added')
          .order('added', { ascending: false });
        if (error) throw error;
        if (!acct.user || acct.user.id !== userId) return; // signed out meanwhile
        const remote = (data || []).map(fromRow);
        const remoteIds = new Set(remote.map((d) => d.id));
        const stillDeleted = new Set(loadDeleted());
        const localOnly = state.duas.filter((d) => (d.sample || !d.synced) && !remoteIds.has(d.id));
        state.duas = [...remote.filter((d) => !stillDeleted.has(d.id)), ...localOnly];
        persist();
        acct.status = 'ok';
        acct.lastSync = Date.now();
      } catch {
        acct.status = navigator.onLine ? 'error' : 'offline';
      } finally {
        acct.syncing = null;
        updateAccountUI();
        if (!$('#view-vault').hidden) renderVault();
      }
      if (acct.again) { acct.again = false; await sync(); }
    })();
    return acct.syncing;
  }

  function updateAccountUI() {
    const enabled = !!acct.sb;
    const signedIn = enabled && !!acct.user;
    $('#acct-btn').hidden = !enabled;
    $('#acct-dot').hidden = !signedIn;
    const line = $('#sync-line');
    line.hidden = !enabled;
    if (enabled) {
      let text = 'Only on this phone. Sign in to back up →';
      if (signedIn) {
        text = {
          syncing: 'Backing up…',
          error: "Couldn't back up. Tap to retry",
          offline: "Offline. Will back up when you're online",
        }[acct.status] || '✓ Backed up to your account';
      }
      line.textContent = text;
    }

    $('#acct-off').hidden = enabled;
    $('#email-form').hidden = !enabled || signedIn || !!acct.otpEmail;
    $('#code-form').hidden = !enabled || signedIn || !acct.otpEmail;
    $('#acct-in').hidden = !signedIn;
    $('#acct-title').textContent = signedIn ? 'Your account' : 'Keep your duas safe';
    $('#acct-lead').hidden = signedIn;
    $('#code-email').textContent = acct.otpEmail;
    if (signedIn) {
      $('#acct-email').textContent = acct.user.email || '';
      const n = state.duas.filter((d) => !d.sample).length;
      const when = acct.lastSync ? ` · ${new Date(acct.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
      $('#acct-status').textContent = {
        syncing: 'Backing up…',
        error: "The last backup didn't go through. Tap Sync now to retry.",
        offline: "You're offline. Changes will back up when you reconnect.",
        ok: `${n} ${n === 1 ? 'dua' : 'duas'} backed up${when}`,
      }[acct.status] || '';
    }
  }

  function authMessage(err, fallback) {
    const msg = String((err && err.message) || '').toLowerCase();
    if (!navigator.onLine) return "You're offline. Connect to the internet to sign in.";
    if ((err && err.status === 429) || msg.includes('rate limit') || msg.includes('security purposes')) {
      return 'Too many codes were requested. Please wait a minute and try again.';
    }
    if (err && err.status >= 500) return "The sign-in email couldn't be sent right now. Please try again in a few minutes.";
    return fallback;
  }

  async function sendCode(email) {
    const { error } = await acct.sb.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: location.origin },
    });
    if (error) throw error;
  }

  $('#acct-btn').addEventListener('click', () => go('account'));
  $('#sync-line').addEventListener('click', () => {
    if (acct.user && (acct.status === 'error' || acct.status === 'offline')) sync();
    else go('account');
  });

  $('#email-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError('#acct-error');
    const email = $('#email').value.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { showError('#acct-error', 'Enter a valid email address.'); return; }
    const btn = $('#email-btn');
    btn.disabled = true;
    btn.textContent = 'Sending...';
    try {
      await sendCode(email);
      acct.otpEmail = email;
      $('#code').value = '';
      updateAccountUI();
      $('#code').focus();
      toast('Code sent. Check your email');
    } catch (err) {
      showError('#acct-error', authMessage(err, "Couldn't send the code. Please try again."));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Email me a sign-in code';
    }
  });

  $('#code-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError('#acct-error');
    const token = $('#code').value.replace(/\D/g, '');
    if (token.length < 6) { showError('#acct-error', 'Enter the code from your email.'); return; }
    const btn = $('#code-btn');
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      const { error } = await acct.sb.auth.verifyOtp({ email: acct.otpEmail, token, type: 'email' });
      if (error) throw error;
      acct.otpEmail = '';
      go('vault');
      toast('Signed in. Your duas are backing up');
    } catch (err) {
      showError('#acct-error', authMessage(err, "That code didn't work or has expired. Check it, or send a new one."));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  });

  $('#resend-btn').addEventListener('click', async () => {
    hideError('#acct-error');
    try { await sendCode(acct.otpEmail); toast('New code sent'); }
    catch (err) { showError('#acct-error', authMessage(err, "Couldn't send the code. Please try again.")); }
  });
  $('#change-email').addEventListener('click', () => {
    acct.otpEmail = '';
    hideError('#acct-error');
    updateAccountUI();
    $('#email').focus();
  });

  $('#sync-btn').addEventListener('click', async () => {
    await sync();
    if (acct.status === 'ok') toast('Backed up');
  });

  $('#signout-btn').addEventListener('click', async () => {
    await sync();
    const unsynced = state.duas.filter((d) => !d.sample && !d.synced).length;
    const msg = unsynced
      ? `${unsynced} ${unsynced === 1 ? "dua hasn't" : "duas haven't"} backed up yet and will be lost. Sign out anyway?`
      : 'Sign out? Your duas stay safe in your account and are removed from this device until you sign in again.';
    if (!confirm(msg)) return;
    try { await acct.sb.auth.signOut({ scope: 'local' }); } catch {}
    acct.user = null;
    acct.status = 'idle';
    state.duas = [];
    state.openId = null;
    saveDeleted([]);
    persist();
    go('vault');
    toast('Signed out');
  });

  async function initAccounts() {
    let cfg = null;
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (res.ok) {
        cfg = await res.json();
        try { localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); } catch {}
      }
    } catch {}
    if (!cfg) {
      try { cfg = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null'); } catch {}
    }
    if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) {
      updateAccountUI();
      return;
    }
    acct.sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'duaVault.auth' },
    });
    acct.sb.auth.onAuthStateChange((event, session) => {
      const prevId = acct.user && acct.user.id;
      acct.user = session ? session.user : null;
      updateAccountUI();
      // Run outside the auth callback (supabase-js recommends not awaiting inside it).
      if (acct.user && acct.user.id !== prevId) setTimeout(sync, 0);
    });
    updateAccountUI();
  }

  window.addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - acct.lastSync > 30000) sync();
  });

  // ---------- Init ----------
  renderVault();
  updateAccountUI();
  initAccounts();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // When a new version of the app takes over, reload once so the new code runs.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => reg.update())
        .catch(() => {});
    });
  }
})();
