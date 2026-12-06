// Meter Maids: the household chore app at pkworks.co/meter-maids.
// One function serves the password page, the app itself, its data and its notifications.
// Settings (Vercel environment variables): MM_PASSWORD, MM_SECRET, MM_SUPABASE_URL,
// MM_SUPABASE_SECRET_KEY, MM_VAPID_PUBLIC_KEY, MM_VAPID_PRIVATE_KEY, CRON_SECRET, and for the
// weekly email MM_RESEND_API_KEY, MM_EMAIL_FROM, MM_EMAIL_LAUREN, MM_EMAIL_PHIL.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PEOPLE = ['Lauren', 'Phil'];
const HOUSE_TZ = 'America/New_York'; // reminders go out at 8 am and 3 pm here
const APP_URL = 'https://www.pkworks.co/meter-maids';
const COOKIE = 'mm_auth';
const MAX_AGE = 400 * 24 * 3600; // browsers keep a cookie at most 400 days
const env = k => (process.env[k] || '').trim();

let appHtml = null;
function app() {
  if (!appHtml) appHtml = fs.readFileSync(path.join(__dirname, '_mm', 'app.html'), 'utf8');
  return appHtml.replace('__VAPID_PUBLIC_KEY__', env('MM_VAPID_PUBLIC_KEY')).replace('__EMAIL_READY__', emailReady() ? '1' : '0');
}

// ---------- responses ----------
function send(res, code, body, type, extra) {
  res.statusCode = code;
  res.setHeader('content-type', type || 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-robots-tag', 'noindex, nofollow');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('referrer-policy', 'same-origin');
  for (const [k, v] of Object.entries(extra || {})) res.setHeader(k, v);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
const json = (res, code, obj) => send(res, code, obj);
const redirect = (res, to, cookie) => send(res, 303, '', 'text/plain', Object.assign({ location: to }, cookie ? { 'set-cookie': cookie } : {}));

async function readBody(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body !== 'string' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : null;
  if (raw === null) {
    raw = await new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', c => { size += c.length; if (size > 1e6) { reject(new Error('too big')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }
  const type = String(req.headers['content-type'] || '');
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  return raw ? JSON.parse(raw) : {};
}

// ---------- sign-in ----------
const sign = exp => crypto.createHmac('sha256', env('MM_SECRET')).update('mm:' + exp).digest('base64url');
function cookieValue(req) {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)mm_auth=([^;]+)/);
  return m ? m[1] : '';
}
function signedIn(req) {
  if (!env('MM_SECRET') || !env('MM_PASSWORD')) return false;
  const [exp, sig] = cookieValue(req).split('.');
  if (!exp || !sig || !(Number(exp) > Date.now() / 1000)) return false;
  const want = Buffer.from(sign(exp)), got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
function authCookie() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}
const clearCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
function samePassword(given) {
  const a = crypto.createHash('sha256').update(String(given || '')).digest();
  const b = crypto.createHash('sha256').update(env('MM_PASSWORD')).digest();
  return crypto.timingSafeEqual(a, b);
}

// Only the check-in link's own query survives sign-in.
const safeNext = q => { const m = String(q || '').match(/^\?who=(Lauren|Phil)&energy=(10|[1-9])$/); return m ? m[0] : ''; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function loginPage(message, next) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#e4e8ea">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Meter Maids">
<link rel="manifest" href="/meter-maids/manifest.webmanifest">
<link rel="apple-touch-icon" href="/meter-maids/apple-touch-icon.png">
<link rel="icon" type="image/png" href="/meter-maids/icon-192.png">
<title>Meter Maids</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;600&family=Instrument+Serif&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f7f5f2,#1c1310);--ink:light-dark(#3f1a10,#f2e8e0);--soft:light-dark(#7a5f55,#c2aca2);--card:light-dark(#fffdfb,#281b16);--line:light-dark(#e6ddd5,#3e2c25);--red:light-dark(#8e3b1f,#e08a6b);--hdr:light-dark(#e4e8ea,#2a1d18);--title:light-dark(#a65b48,#e3a28f)}
*{box-sizing:border-box}
html,body{min-height:100%}
body{margin:0;background:var(--hdr);color:var(--ink);font:16px/1.5 "Instrument Sans",system-ui,sans-serif;display:grid;place-items:center;padding:max(24px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom))}
form{background:var(--card);border:2px solid var(--line);border-radius:22px;padding:28px 24px;width:100%;max-width:380px;display:grid;gap:14px}
h1{font:400 52px/.95 "Instrument Serif",Georgia,serif;text-transform:uppercase;color:var(--title);margin:0}
p{margin:0;color:var(--soft)}
p.err{color:var(--red);font-weight:600}
label{display:grid;gap:6px;font-weight:600;font-size:14px}
input{font:inherit;font-size:16px;color:inherit;border:2px solid var(--line);background:var(--bg);border-radius:12px;padding:10px 12px;min-height:48px}
button{font:inherit;font-weight:600;border:0;border-radius:999px;min-height:48px;background:var(--red);color:#fffaf6;cursor:pointer}
:focus-visible{outline:3px solid #a5853a;outline-offset:2px}
</style></head><body>
<form method="post" action="/meter-maids/login">${next ? `<input type="hidden" name="next" value="${esc(next)}">` : ''}
<h1>Meter Maids</h1>
<p>Chores sized to your energy. Enter the household password to open your list.</p>
${message ? `<p class="err" role="alert">${esc(message)}</p>` : ''}
<label>Household password<input type="password" name="password" autocomplete="current-password" required autofocus></label>
<button type="submit">Open Meter Maids</button>
</form></body></html>`;
}

// ---------- database (Meter Maids' own Supabase project) ----------
async function rpc(fn, args) {
  const url = env('MM_SUPABASE_URL').replace(/\/+$/, ''), key = env('MM_SUPABASE_SECRET_KEY');
  if (!url || !key) throw Object.assign(new Error('Database settings are missing'), { status: 503 });
  const headers = { apikey: key, 'content-type': 'application/json' };
  if (!key.startsWith('sb_')) headers.authorization = 'Bearer ' + key;
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args || {}) });
  const text = await r.text();
  const body = text ? JSON.parse(text) : null;
  if (!r.ok) throw Object.assign(new Error((body && body.message) || 'Database error'), { status: r.status, code: body && body.code });
  return body;
}
async function table(method, query, body, prefer) {
  const url = env('MM_SUPABASE_URL').replace(/\/+$/, ''), key = env('MM_SUPABASE_SECRET_KEY');
  const headers = { apikey: key, 'content-type': 'application/json' };
  if (!key.startsWith('sb_')) headers.authorization = 'Bearer ' + key;
  if (prefer) headers.prefer = prefer;
  const r = await fetch(`${url}/rest/v1/mm_push${query}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error('Database error: ' + text.slice(0, 200)), { status: r.status });
  return text ? JSON.parse(text) : null;
}

// ---------- data rules ----------
const SEG = /^[A-Za-z0-9_\-.~:@+]+$/;
const validDoc = p => typeof p === 'string' && p.length < 300 && p.split('/').length % 2 === 0 && p.split('/').every(s => SEG.test(s) && s !== '.' && s !== '..');
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
function merge(a, b) {
  const out = Object.assign({}, a);
  for (const k of Object.keys(b)) out[k] = isObj(b[k]) && isObj(out[k]) ? merge(out[k], b[k]) : b[k];
  return out;
}

// ---------- notifications ----------
let webpush = null;
function pusher() {
  if (!env('MM_VAPID_PUBLIC_KEY') || !env('MM_VAPID_PRIVATE_KEY')) return null;
  if (!webpush) {
    webpush = require('web-push');
    webpush.setVapidDetails('https://www.pkworks.co/meter-maids', env('MM_VAPID_PUBLIC_KEY'), env('MM_VAPID_PRIVATE_KEY'));
  }
  return webpush;
}
async function subsFor(who) {
  return (await table('GET', `?who=eq.${encodeURIComponent(who)}&select=endpoint,sub,prefs,tz`)) || [];
}
async function pushTo(rows, payload) {
  const wp = pusher(); if (!wp || !rows.length) return 0;
  let sent = 0;
  await Promise.allSettled(rows.map(async row => {
    try {
      await wp.sendNotification(row.sub, JSON.stringify(payload), { TTL: 12 * 3600, timeout: 8000 });
      sent++;
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) {
        await table('DELETE', `?endpoint=eq.${encodeURIComponent(row.endpoint)}`).catch(() => {});
      } else console.error('Push failed:', e && (e.statusCode || e.message));
    }
  }));
  return sent;
}
async function notify(who, kind, payload) {
  const rows = (await subsFor(who)).filter(r => !r.prefs || r.prefs[kind] !== false);
  return pushTo(rows, Object.assign({ url: '/meter-maids' }, payload));
}

// What changed in one write, as notifications for the other person.
function eventsFor(actor, ops, before) {
  const out = [], after = {};
  for (const o of ops) {
    const prev = o.path in after ? after[o.path] : before[o.path] || null;
    after[o.path] = o.op === 'delete' ? null : o.op === 'set' ? o.data : merge(prev || {}, o.data);
  }
  for (const [p, now] of Object.entries(after)) {
    const was = before[p] || null;
    const [col] = p.split('/');
    if (col === 'chores' && now && !now.pending && now.name) {
      const oldOwner = was ? (was.owner || 'Either') : null, owner = now.owner || 'Either';
      if (PEOPLE.includes(owner) && owner !== actor && owner !== oldOwner && now.assignedBy === actor)
        out.push({ who: owner, kind: 'assigned', title: `New chore from ${actor}`, body: was ? `${actor} gave you “${now.name}”.` : `${actor} added “${now.name}” and gave it to you.`, tag: 'mm-assign-' + p });
      else if (was && PEOPLE.includes(oldOwner) && oldOwner !== actor && owner === actor)
        out.push({ who: oldOwner, kind: 'assigned', title: `${actor} took a chore`, body: `${actor} took “${now.name}” off your list.`, tag: 'mm-assign-' + p });
    }
    if (col === 'log' && now && !was && now.by === actor && now.name)
      out.push({ who: PEOPLE.find(x => x !== actor), kind: 'done', title: `${actor} checked one off`, body: `“${now.name}” is done.`, tag: 'mm-done-' + p });
    if (p === 'household/main' && now && now.stage === 'review' && PEOPLE.includes(now.turn) && now.turn !== actor && (!was || was.turn !== now.turn || was.stage !== 'review'))
      out.push({ who: now.turn, kind: 'review', title: 'Your turn', body: `${actor} sent the chore list to you to review.`, tag: 'mm-review' });
  }
  return out;
}

// ---------- the morning reminder ----------
const pad = n => String(n).padStart(2, '0');
const dayIn = tz => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch { return new Date().toISOString().slice(0, 10); } };
const okDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
const diff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);

function choresDueToday(docs, today) {
  return Object.entries(docs).filter(([p, c]) => p.startsWith('chores/') && c && c.name && !c.pending && !c.paused && c.last !== today &&
    diff(today, okDate(c.last) ? addDays(c.last, +c.every || 7) : today) >= 0).map(([, c]) => c);
}
function cleanerNote(docs, today) {
  const s = docs['settings/house'];
  if (!s || !okDate(s.next)) return '';
  let n = s.next, g = 0; const every = +s.every || 14;
  while (diff(n, today) < 0 && g++ < 500) n = addDays(n, every);
  return diff(n, today) === 1 ? 'The cleaner comes tomorrow, so the checklist is open.' : diff(n, today) === 0 ? 'The cleaner comes today.' : '';
}
const checkedIn = (who, docs, today) => +((docs['energy/' + today] || {})[who]) >= 1;

// Morning phone reminder: only for someone who hasn't checked in yet.
function morningFor(who, docs, today) {
  const hh = docs['household/main'];
  if (hh && hh.stage === 'review' && hh.turn === who) return { title: 'Your turn', body: 'It’s your turn to look over the chore list.', tag: 'mm-morning' };
  if (!hh || hh.stage !== 'agreed' || checkedIn(who, docs, today)) return null;
  const n = choresDueToday(docs, today).length, other = PEOPLE.find(x => x !== who);
  const body = (n ? `How’s your energy today? Check in and Meter Maids will split ${plural(n, 'chore')} between you and ${other}.` : 'How’s your energy today? Nothing is due, but check in anyway.') + (cleanerNote(docs, today) ? ' ' + cleanerNote(docs, today) : '');
  return { title: `Good morning, ${who}`, body, tag: 'mm-morning' };
}

// Afternoon email (3 pm Eastern): the check-in reminder, with one-tap check-in buttons.
function dailyEmailFor(who, docs, today) {
  const other = PEOPLE.find(x => x !== who), n = choresDueToday(docs, today).length;
  const theirs = +((docs['energy/' + today] || {})[other]) || null;
  const lines = [
    n ? `${plural(n, 'chore')} ${n === 1 ? 'is' : 'are'} still due today. Tap your energy and Meter Maids will split them between you and ${other}, sized to how you both feel.` : 'Nothing else is due today. Check in anyway so the week stays on track.',
    theirs ? `${other} checked in at ${theirs}.` : `${other} hasn’t checked in yet.`,
    cleanerNote(docs, today)
  ].filter(Boolean);
  const link = k => `${APP_URL}?who=${encodeURIComponent(who)}&energy=${k}`;
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const btn = k => `<td style="padding:3px"><a href="${link(k)}" style="display:block;width:40px;height:44px;line-height:44px;text-align:center;border-radius:12px;border:2px solid ${k <= 3 ? '#cbb57f' : k >= 7 ? '#d9a99a' : '#e6ddd5'};background:#f7f5f2;color:#3f1a10;text-decoration:none;font:700 17px/44px Helvetica,Arial,sans-serif">${k}</a></td>`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#f7f5f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:#e4e8ea;border-radius:18px 18px 0 0;padding:26px 26px 20px"><div style="font:600 13px Helvetica,Arial,sans-serif;color:#86691f">The Kukawinski House</div><div style="font:400 44px/1 Georgia,'Times New Roman',serif;text-transform:uppercase;color:#a65b48">Meter Maids</div><div style="font:16px/1.4 Helvetica,Arial,sans-serif;color:#3f1a10;margin-top:6px">Hi ${esc(who)}. How’s your energy today?</div></td></tr>
<tr><td style="background:#fffdfb;border:2px solid #e6ddd5;border-top:0;border-radius:0 0 18px 18px;padding:24px 22px">
${lines.map(l => `<p style="margin:0 0 10px;font:16px/1.5 Helvetica,Arial,sans-serif;color:#3f1a10">${esc(l)}</p>`).join('')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 4px"><tr>${nums.slice(0, 5).map(btn).join('')}</tr><tr>${nums.slice(5).map(btn).join('')}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:240px"><tr><td style="font:13px Helvetica,Arial,sans-serif;color:#7a5f55">Running on empty</td><td align="right" style="font:13px Helvetica,Arial,sans-serif;color:#7a5f55">Ready for anything</td></tr></table>
<p style="margin:16px 0 0;font:14px/1.5 Helvetica,Arial,sans-serif;color:#7a5f55">Tapping a number opens Meter Maids and checks you in. You may need to enter the household password the first time on this device.</p>
</td></tr>
<tr><td style="padding:16px 8px;font:13px/1.5 Helvetica,Arial,sans-serif;color:#7a5f55">You get this at 3 pm Eastern on days you haven’t checked in yet. To stop it, open Meter Maids and turn off the afternoon email in the Notifications card at the bottom.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [`Hi ${who}. How’s your energy today?`, '', ...lines, '', 'Tap to check in:', ...nums.map(k => `${k}: ${link(k)}`), '', 'To stop this email, turn off the afternoon email in Meter Maids, in the Notifications card at the bottom.'].join('\n');
  return { subject: n ? `Meter Maids: check in, ${plural(n, 'chore')} due today` : 'Meter Maids: check in for today', html, text };
}

async function dailyEmails(docs, today) {
  if (!emailReady()) return { skipped: 'email not set up' };
  const hh = docs['household/main'];
  if (!hh || hh.stage !== 'agreed') return { skipped: 'chore list not started' };
  const out = {};
  for (const who of PEOPLE) {
    const to = emailOf(who), pref = docs['prefs/' + who];
    if (!to || (pref && pref.dailyEmail === false) || checkedIn(who, docs, today)) { out[who] = 'skipped'; continue; }
    try { await sendEmail(to, dailyEmailFor(who, docs, today)); out[who] = 'sent'; }
    catch (e) { console.error('Check-in email failed for', who, e.message); out[who] = 'failed'; }
  }
  return out;
}

async function morning(docs) {
  let sent = 0;
  for (const who of PEOPLE) {
    const rows = (await subsFor(who)).filter(r => !r.prefs || r.prefs.daily !== false);
    const byTz = {};
    for (const r of rows) (byTz[r.tz || 'America/Chicago'] = byTz[r.tz || 'America/Chicago'] || []).push(r);
    for (const [tz, list] of Object.entries(byTz)) {
      const msg = morningFor(who, docs, dayIn(tz));
      if (msg) sent += await pushTo(list, Object.assign({ url: '/meter-maids' }, msg));
    }
  }
  return sent;
}

// ---------- the weekly email ----------
const emailReady = () => !!(env('MM_RESEND_API_KEY') && env('MM_EMAIL_FROM'));
const emailOf = who => env('MM_EMAIL_' + who.toUpperCase());
const longDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function weeklyFor(who, docs, today) {
  const other = PEOPLE.find(x => x !== who);
  const weekAgo = Date.now() - 7 * 864e5;
  const logs = Object.entries(docs).filter(([p, l]) => p.startsWith('log/') && l && +l.at >= weekAgo).map(([, l]) => l);
  const mineDone = logs.filter(l => l.by === who), theirsDone = logs.filter(l => l.by === other);
  const chores = Object.entries(docs).filter(([p, c]) => p.startsWith('chores/') && c && c.name && !c.pending && !c.paused).map(([, c]) => c);
  const mine = chores.filter(c => !c.owner || c.owner === 'Either' || c.owner === who);
  const dueOf = c => okDate(c.last) ? addDays(c.last, +c.every || 7) : today;
  const late = mine.filter(c => diff(today, dueOf(c)) >= 1).sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
  const regular = mine.filter(c => (+c.every || 7) <= 3).map(c => c.name);
  const coming = mine.filter(c => (+c.every || 7) > 3 && diff(dueOf(c), today) >= 0 && diff(dueOf(c), today) <= 6).sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || a.name.localeCompare(b.name));
  const s = docs['settings/house'], visits = [];
  if (s && okDate(s.next)) {
    let n = s.next, g = 0; const every = +s.every || 14;
    while (diff(n, today) < 0 && g++ < 500) n = addDays(n, every);
    while (diff(n, today) <= 6 && g++ < 520) { visits.push(n); n = addDays(n, every); }
  }
  const hh = docs['household/main'];
  const waiting = hh && hh.stage === 'review' && hh.turn === who ? `It’s your turn to review the chore list. ${other} is waiting on you.`
    : hh && hh.stage === 'setup' ? 'The chore list isn’t finished yet. Either of you can finish picking chores in Meter Maids, then tap “Start using the list”.'
    : hh && hh.stage !== 'agreed' && hh.turn === other ? `The chore list is with ${other} to review.` : '';

  const counts = new Map(); for (const l of mineDone) counts.set(l.name, (counts.get(l.name) || 0) + 1);
  const doneList = [...counts].sort((a, b) => b[1] - a[1]).map(([n, k]) => k > 1 ? `${n} (${k}×)` : n);
  const lastWeek = mineDone.length || theirsDone.length
    ? `You checked off ${plural(mineDone.length, 'chore')}. ${other} checked off ${theirsDone.length}.`
    : 'Nothing was checked off last week.';

  // Plain text and HTML from the same sections.
  const sections = [];
  sections.push({ title: 'Last week', lines: [lastWeek], list: doneList.slice(0, 12) });
  if (waiting) sections.push({ title: 'Waiting on you', lines: [waiting] });
  if (late.length) sections.push({ title: 'Running late', list: late.map(c => `${c.name}: ${plural(diff(today, dueOf(c)), 'day')} late`) });
  sections.push({ title: 'Coming up this week', lines: coming.length ? [] : ['Nothing beyond the regulars.'], list: coming.map(c => `${longDay(dueOf(c))}: ${c.name}`) });
  if (regular.length) sections.push({ title: 'The regulars', lines: ['Every day or two, as your energy allows:'], list: regular });
  if (visits.length) sections.push({ title: 'Cleaner', lines: visits.map(v => `The cleaner comes ${longDay(v)}. The checklist opens the day before.`) });

  const subject = `Meter Maids: your week of ${longDay(today).replace(/^\w+, /, '')}`;
  const text = [`Good morning, ${who}.`, '', ...sections.flatMap(x => [x.title.toUpperCase(), ...(x.lines || []), ...(x.list || []).map(i => '- ' + i), '']), `Open Meter Maids: ${APP_URL}`, '', 'You get this every Saturday. Turn it off in Meter Maids, in the Notifications card at the bottom.'].join('\n');
  const sec = x => `<tr><td style="padding:0 0 22px"><div style="font:400 24px/1.1 Georgia,'Times New Roman',serif;text-transform:uppercase;color:#a65b48;margin:0 0 8px">${esc(x.title)}</div>${(x.lines || []).map(l => `<p style="margin:0 0 6px;font:16px/1.5 Helvetica,Arial,sans-serif;color:#3f1a10">${esc(l)}</p>`).join('')}${x.list && x.list.length ? `<ul style="margin:4px 0 0;padding:0 0 0 20px;font:16px/1.6 Helvetica,Arial,sans-serif;color:#3f1a10">${x.list.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</td></tr>`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#f7f5f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:#e4e8ea;border-radius:18px 18px 0 0;padding:26px 26px 20px"><div style="font:600 13px Helvetica,Arial,sans-serif;color:#86691f">The Kukawinski House</div><div style="font:400 44px/1 Georgia,'Times New Roman',serif;text-transform:uppercase;color:#a65b48">Meter Maids</div><div style="font:16px/1.4 Helvetica,Arial,sans-serif;color:#3f1a10;margin-top:6px">Good morning, ${esc(who)}. Here’s your week.</div></td></tr>
<tr><td style="background:#fffdfb;border:2px solid #e6ddd5;border-top:0;border-radius:0 0 18px 18px;padding:24px 26px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sections.map(sec).join('')}
<tr><td style="padding:0 0 24px"><a href="${APP_URL}" style="display:inline-block;background:#8e3b1f;color:#fffaf6;text-decoration:none;font:600 16px Helvetica,Arial,sans-serif;padding:13px 22px;border-radius:999px">Open Meter Maids</a></td></tr></table></td></tr>
<tr><td style="padding:16px 8px;font:13px/1.5 Helvetica,Arial,sans-serif;color:#7a5f55">You get this every Saturday at 8 am Eastern. To stop it, open Meter Maids and turn off the weekly email in the Notifications card at the bottom.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

async function sendEmail(to, msg) {
  const r = await fetch(env('MM_RESEND_URL') || 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env('MM_RESEND_API_KEY'), 'content-type': 'application/json' },
    body: JSON.stringify({ from: env('MM_EMAIL_FROM'), to: [to], subject: msg.subject, html: msg.html, text: msg.text })
  });
  if (!r.ok) throw Object.assign(new Error('Email failed: ' + (await r.text()).slice(0, 200)), { status: 502 });
  return true;
}

async function weekly(docs, today) {
  if (!emailReady()) return { skipped: 'email not set up' };
  const out = {};
  for (const who of PEOPLE) {
    const to = emailOf(who);
    const pref = docs['prefs/' + who];
    if (!to || (pref && pref.weeklyEmail === false)) { out[who] = 'skipped'; continue; }
    try { await sendEmail(to, weeklyFor(who, docs, today)); out[who] = 'sent'; }
    catch (e) { console.error('Weekly email failed for', who, e.message); out[who] = 'failed'; }
  }
  return out;
}

const nowIn = (tz, opt) => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz }, opt)).format(new Date());

// Runs at 12:00 and 13:00 UTC so one run always falls in the 8 am Eastern hour, and at 19:00 and
// 20:00 UTC for the 3 pm hour, summer or winter. Only those runs send. A note in the data stops a repeat.
async function scheduled(force) {
  const hour = Number(nowIn(HOUSE_TZ, { hour: 'numeric', hourCycle: 'h23' }));
  // 8 am: phone reminders, and the Saturday summary. 3 pm: the check-in email.
  if (hour !== 8 && hour !== 15 && !force) return { skipped: `it is ${hour}:00 Eastern` };
  const docs = (await rpc('mm_all', { since: -1 })).docs || {};
  const today = dayIn(HOUSE_TZ), sent = Object.assign({}, docs['system/sent']), out = {};
  if ((force === 'daily' || (!force && hour === 8)) && sent.daily !== today) { out.daily = await morning(docs); sent.daily = today; }
  if ((force === 'checkin' || (!force && hour === 15)) && sent.checkin !== today) { out.dailyEmail = await dailyEmails(docs, today); sent.checkin = today; }
  const saturday = nowIn(HOUSE_TZ, { weekday: 'short' }) === 'Sat';
  if ((force === 'weekly' || (!force && saturday && hour === 8)) && sent.weekly !== today) { out.weekly = await weekly(docs, today); sent.weekly = today; }
  if (Object.keys(out).length) await rpc('mm_write', { ops: [{ op: 'set', path: 'system/sent', data: sent }] });
  return out;
}

// ---------- routes ----------
module.exports = async (req, res) => {
  const url = new URL(req.url, 'https://www.pkworks.co');
  const r = url.searchParams.get('r') || 'page';
  try {
    if (r === 'cron') {
      const want = env('CRON_SECRET');
      if (!want || req.headers.authorization !== `Bearer ${want}`) return json(res, 401, { code: 'unauthenticated' });
      const force = ['daily', 'weekly', 'checkin'].includes(url.searchParams.get('force')) ? url.searchParams.get('force') : null;
      return json(res, 200, await scheduled(force));
    }

    if (r === 'login') {
      if (req.method !== 'POST') return redirect(res, '/meter-maids');
      if (!env('MM_PASSWORD') || !env('MM_SECRET')) return send(res, 503, loginPage('Meter Maids isn’t set up yet: the household password is missing.'), 'text/html; charset=utf-8');
      const body = await readBody(req).catch(() => ({}));
      if (!(await rpc('mm_login', { failed: false }))) return send(res, 429, loginPage('Too many wrong passwords. Wait 15 minutes, then try again.'), 'text/html; charset=utf-8');
      if (!samePassword(body.password)) {
        await rpc('mm_login', { failed: true });
        return send(res, 401, loginPage('That password didn’t work. Try again.', safeNext(body.next)), 'text/html; charset=utf-8');
      }
      return redirect(res, '/meter-maids' + safeNext(body.next), authCookie());
    }

    if (r === 'logout') return redirect(res, '/meter-maids', clearCookie);

    if (r === 'page') {
      if (!signedIn(req)) return send(res, 200, loginPage('', safeNext(`?who=${url.searchParams.get('who')}&energy=${url.searchParams.get('energy')}`)), 'text/html; charset=utf-8');
      return send(res, 200, app(), 'text/html; charset=utf-8');
    }

    // Everything below is data, for signed-in devices only.
    if (!signedIn(req)) return json(res, 401, { code: 'unauthenticated' });
    const actor = PEOPLE.includes(req.headers['x-mm-who']) ? req.headers['x-mm-who'] : null;

    if (r === 'all' && req.method === 'GET') {
      const since = Number(url.searchParams.get('since'));
      return json(res, 200, await rpc('mm_all', { since: Number.isFinite(since) ? since : -1 }));
    }

    if (r === 'write' && req.method === 'POST') {
      let ops;
      try { ops = (await readBody(req)).ops; } catch { return json(res, 400, { code: 'invalid_argument' }); }
      if (!Array.isArray(ops) || !ops.length || ops.length > 50) return json(res, 400, { code: 'invalid_argument' });
      for (const o of ops) {
        if (!o || !['set', 'update', 'delete'].includes(o.op) || !validDoc(o.path)) return json(res, 400, { code: 'invalid_argument', message: 'bad path' });
        if (o.op !== 'delete' && !isObj(o.data)) return json(res, 400, { code: 'invalid_argument' });
      }
      let result;
      try { result = await rpc('mm_write', { ops }); }
      catch (e) {
        if (e.code === 'MM404') return json(res, 400, { code: 'invalid_argument', message: 'missing document' });
        if (e.code === 'MM413') return json(res, 400, { code: 'quota_exceeded' });
        throw e;
      }
      if (actor) {
        const events = eventsFor(actor, ops, result.before || {});
        await Promise.allSettled(events.map(ev => notify(ev.who, ev.kind, { title: ev.title, body: ev.body, tag: ev.tag })));
      }
      return json(res, 200, { v: result.v });
    }

    if (r === 'sub' && req.method === 'POST') {
      const b = await readBody(req);
      const sub = b && b.sub;
      const okEndpoint = e => typeof e === 'string' && e.length < 1000 && (/^https:\/\//.test(e) || (!process.env.VERCEL && /^http:\/\/localhost[:/]/.test(e)));
      if (!sub || !okEndpoint(sub.endpoint) || !sub.keys || !PEOPLE.includes(b.who)) return json(res, 400, { code: 'invalid_argument' });
      const prefs = {};
      for (const k of ['assigned', 'done', 'daily', 'review']) prefs[k] = !(b.prefs && b.prefs[k] === false);
      const tz = typeof b.tz === 'string' && b.tz.length < 64 ? b.tz : null;
      await table('POST', '?on_conflict=endpoint', [{ endpoint: sub.endpoint, who: b.who, sub, prefs, tz, updated_at: new Date().toISOString() }], 'resolution=merge-duplicates,return=minimal');
      return json(res, 200, { ok: true });
    }

    if (r === 'unsub' && req.method === 'POST') {
      const b = await readBody(req);
      if (typeof (b && b.endpoint) !== 'string') return json(res, 400, { code: 'invalid_argument' });
      await table('DELETE', `?endpoint=eq.${encodeURIComponent(b.endpoint)}`);
      return json(res, 200, { ok: true });
    }

    if (r === 'email' && req.method === 'POST') {
      if (!actor) return json(res, 400, { code: 'invalid_argument' });
      const to = emailOf(actor);
      if (!emailReady() || !to) return json(res, 503, { code: 'unavailable', message: 'Email isn’t set up' });
      const docs = (await rpc('mm_all', { since: -1 })).docs || {};
      await sendEmail(to, weeklyFor(actor, docs, dayIn(HOUSE_TZ)));
      return json(res, 200, { to: to.replace(/^(.).*(@.*)$/, '$1…$2') });
    }

    if (r === 'test' && req.method === 'POST') {
      const b = await readBody(req);
      const rows = (await table('GET', `?endpoint=eq.${encodeURIComponent(String(b && b.endpoint))}&select=endpoint,sub,prefs,tz`)) || [];
      if (!rows.length) return json(res, 404, { code: 'not_found' });
      const sent = await pushTo(rows, { title: 'Meter Maids', body: 'Notifications are working on this device.', tag: 'mm-test', url: '/meter-maids' });
      return json(res, sent ? 200 : 502, { sent });
    }

    return json(res, 404, { code: 'not_found' });
  } catch (e) {
    console.error('Meter Maids error:', e && e.message);
    return json(res, e && e.status === 503 ? 503 : 500, { code: 'unavailable', message: 'Something went wrong. Try again.' });
  }
};
