import * as webpush from 'web-push';
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import defaults from '../config/schedule.json' with { type: 'json' };
import { validateConfig, routineClock, dueReminders } from '../shared/schedule.js';

validateConfig(defaults);
const hash = value => createHash('sha256').update(value).digest('hex');
const json = (body, status = 200, extra = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const configFor = async env => {
  const row = await env.DB.prepare('SELECT config FROM settings WHERE id=1').first();
  return { config: row ? validateConfig(JSON.parse(row.config)) : defaults, source: row ? 'app' : 'file' };
};
async function bodyOf(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw fail('Use JSON.', 415);
  const text = await request.text();
  if (text.length > 32768) throw fail('That file is too large.', 413);
  try { return JSON.parse(text); } catch { throw fail('That is not valid JSON.'); }
}
export function validateSubscription(subscription) {
  let url;
  try { url = new URL(subscription.endpoint); } catch { throw fail('Invalid push subscription.'); }
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || !(
    host === 'web.push.apple.com' || host.endsWith('.push.apple.com') || host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' || host.endsWith('.notify.windows.com')
  )) throw fail('This push provider is not supported.');
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(subscription.keys?.p256dh) || !/^[A-Za-z0-9_-]{20,30}$/.test(subscription.keys?.auth) || subscription.endpoint.length > 2048) throw fail('Invalid push keys.');
  return { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } };
}
export async function sendPush(env, subscription, payload) {
  validateSubscription(subscription);
  const details = webpush.generateRequestDetails(subscription, JSON.stringify(payload), {
    TTL: 3600, urgency: 'normal', vapidDetails: { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY }
  });
  return fetch(details.endpoint, { method: 'POST', headers: details.headers, body: details.body, redirect: 'error', signal: AbortSignal.timeout(15000) });
}
function pushReady(env) { return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT); }
async function authenticate(request, env) {
  const token = request.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith('compass_session='))?.slice(16);
  if (!token || token.length !== 64) return null;
  return env.DB.prepare('SELECT hash FROM sessions WHERE hash=? AND expires>?').bind(hash(token), Date.now()).first();
}
function sessionCookie(request, token, age) {
  return `compass_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}
async function api(request, env) {
  const url = new URL(request.url), path = url.pathname, now = Date.now();
  if (request.method !== 'GET' && request.headers.get('origin') && request.headers.get('origin') !== url.origin) throw fail('Please use the app to make changes.', 403);
  if (path === '/api/login' && request.method === 'POST') {
    if (!env.APP_PASSWORD || env.APP_PASSWORD.length < 12) throw fail('Set APP_PASSWORD to a passphrase of at least 12 characters before using the app.', 503);
    const ip = hash(request.headers.get('cf-connecting-ip') || 'local');
    await env.DB.prepare('INSERT INTO login_limits(ip,attempts,reset_at) VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET attempts=CASE WHEN reset_at<=? THEN 1 ELSE attempts+1 END, reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END').bind(ip, now + 15 * 60000, now, now).run();
    const limit = await env.DB.prepare('SELECT attempts FROM login_limits WHERE ip=?').bind(ip).first();
    if (limit.attempts > 10) throw fail('Too many attempts. Try again in 15 minutes.', 429);
    const body = await bodyOf(request);
    if (typeof body.password !== 'string' || !timingSafeEqual(Buffer.from(hash(body.password)), Buffer.from(hash(env.APP_PASSWORD)))) throw fail('That passphrase does not match.', 401);
    const token = randomBytes(32).toString('hex');
    await env.DB.prepare('INSERT INTO sessions(hash,expires) VALUES(?,?)').bind(hash(token), now + 90 * 86400000).run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, token, 90 * 86400) });
  }
  const session = await authenticate(request, env);
  if (!session) throw fail('Unlock your planner to continue.', 401);
  if (path === '/api/logout' && request.method === 'POST') {
    await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(session.hash).run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, '', 0) });
  }
  if (path === '/api/state' && request.method === 'GET') {
    const settings = await configFor(env);
    const since = new Date(now - 365 * 86400000).toISOString().slice(0, 10);
    const { results } = await env.DB.prepare('SELECT date,task_id,done,skipped,updated_at FROM completions WHERE date>=?').bind(since).all();
    const { results: dayOffs } = await env.DB.prepare('SELECT * FROM days_off WHERE date>=?').bind(since).all();
    const { results: quickTasks } = await env.DB.prepare('SELECT * FROM quick_tasks WHERE date>=?').bind(since).all();
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM subscriptions').first();
    return json({ ...settings, completions: results, dayOffs, quickTasks, pushReady: pushReady(env), publicKey: env.VAPID_PUBLIC_KEY || null, deviceCount: count.count });
  }
  if (path === '/api/config' && request.method === 'PUT') {
    let config;
    try { config = validateConfig(await bodyOf(request)); } catch (e) { throw fail(e.message); }
    await env.DB.prepare('INSERT INTO settings(id,config) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config').bind(JSON.stringify(config)).run();
    return json({ config, source: 'app' });
  }
  if (path === '/api/config' && request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM settings WHERE id=1').run();
    return json({ config: defaults, source: 'file' });
  }
  if ((path === '/api/completions' || path === '/api/changes') && request.method === 'PUT') {
    const { changes } = await bodyOf(request);
    if (!Array.isArray(changes) || !changes.length || changes.length > 100) throw fail('Send 1–100 changes at a time.');
    const { config } = await configFor(env);
    const valid = changes.map(c => {
      if (!c || typeof c.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.date) || !Number.isFinite(Date.parse(c.date)) || new Date(c.date).toISOString().slice(0, 10) !== c.date || !Number.isInteger(c.updated_at) || c.updated_at < now - 366 * 86400000 || c.updated_at > now + 60000) throw fail('A saved change is invalid. Export your backup before clearing it.');
      const kind = c.kind || 'completion';
      if (kind === 'completion') {
        if (typeof c.task_id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,49}$/.test(c.task_id) || typeof c.done !== 'boolean' || (c.skipped !== undefined && typeof c.skipped !== 'boolean') || (c.done && c.skipped)) throw fail('Choose either done, skipped, or pending for a task.');
        return env.DB.prepare('INSERT INTO completions(date,task_id,done,skipped,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(date,task_id) DO UPDATE SET done=excluded.done,skipped=excluded.skipped,updated_at=excluded.updated_at WHERE excluded.updated_at>completions.updated_at').bind(c.date, c.task_id, Number(c.done), Number(c.skipped || false), c.updated_at);
      }
      if (kind === 'dayOff') {
        if (typeof c.skipped !== 'boolean') throw fail('Choose whether this is a day off.');
        return env.DB.prepare('INSERT INTO days_off(date,skipped,updated_at) VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET skipped=excluded.skipped,updated_at=excluded.updated_at WHERE excluded.updated_at>days_off.updated_at').bind(c.date, Number(c.skipped), c.updated_at);
      }
      if (kind === 'quickTask') {
        if (typeof c.id !== 'string' || !/^quick-[a-z0-9-]{1,43}$/.test(c.id) || typeof c.title !== 'string' || !c.title.trim() || c.title.length > 120 || !config.sections.some(s => s.id === c.section_id) || typeof c.deleted !== 'boolean' || !Number.isInteger(c.created_at) || c.created_at > c.updated_at || c.created_at < 0) throw fail('Enter a task name and choose a section.');
        return env.DB.prepare('INSERT INTO quick_tasks(id,date,section_id,title,created_at,updated_at,deleted) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET date=excluded.date,section_id=excluded.section_id,title=excluded.title,updated_at=excluded.updated_at,deleted=excluded.deleted WHERE excluded.updated_at>quick_tasks.updated_at').bind(c.id, c.date, c.section_id, c.title.trim(), c.created_at, c.updated_at, Number(c.deleted));
      }
      throw fail('Unknown saved change.');
    });
    await env.DB.batch(valid);
    return json({ ok: true });
  }
  if (path === '/api/subscriptions' && request.method === 'POST') {
    if (!pushReady(env)) throw fail('Finish notification setup on the server first.', 503);
    const subscription = validateSubscription(await bodyOf(request));
    const id = hash(subscription.endpoint);
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM subscriptions WHERE id<>?').bind(id).first();
    if (count.count >= 5) throw fail('Five devices are already connected. Remove an old device first.');
    await env.DB.prepare('INSERT INTO subscriptions(id,subscription,created_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET subscription=excluded.subscription').bind(id, JSON.stringify(subscription), now).run();
    return json({ ok: true });
  }
  if (path === '/api/subscriptions' && request.method === 'DELETE') {
    const body = await bodyOf(request);
    if (body.all === true) await env.DB.prepare('DELETE FROM subscriptions').run();
    else if (typeof body.endpoint === 'string') await env.DB.prepare('DELETE FROM subscriptions WHERE id=?').bind(hash(body.endpoint)).run();
    else throw fail('Choose a device to remove.');
    return json({ ok: true });
  }
  if (path === '/api/push/test' && request.method === 'POST') {
    const { endpoint } = await bodyOf(request);
    if (typeof endpoint !== 'string') throw fail('Enable reminders on this device first.');
    const row = await env.DB.prepare('SELECT subscription FROM subscriptions WHERE id=?').bind(hash(endpoint)).first();
    if (!row) throw fail('Enable reminders on this device first.');
    const response = await sendPush(env, JSON.parse(row.subscription), { title: 'Your next small win', body: 'Reminders are connected. You have got this.', tag: 'compass-test', url: '/' });
    if (!response.ok) throw fail(`The notification provider returned ${response.status}. Try enabling reminders again.`, 502);
    return json({ ok: true });
  }
  throw fail('Not found.', 404);
}
export async function runReminders(env, now = new Date()) {
  if (!pushReady(env)) return;
  const { config } = await configFor(env);
  const clock = routineClock(now, config), stamp = now.getTime();
  const { results: rows } = await env.DB.prepare('SELECT task_id FROM completions WHERE date=? AND (done=1 OR skipped=1)').bind(clock.date).all();
  const dayOff = await env.DB.prepare('SELECT skipped FROM days_off WHERE date=?').bind(clock.date).first();
  const { results: quickTasks } = await env.DB.prepare('SELECT * FROM quick_tasks WHERE date=? AND deleted=0').bind(clock.date).all();
  const due = dueReminders(config, now, new Set(rows.map(r => r.task_id)), quickTasks, Boolean(dayOff?.skipped));
  if (due.length) {
    const { results: devices } = await env.DB.prepare('SELECT * FROM subscriptions').all();
    for (const item of due) for (const device of devices) {
      const claimed = await env.DB.prepare("INSERT INTO deliveries(date,section_id,subscription_id,status,attempted_at) VALUES(?,?,?,'pending',?) ON CONFLICT(date,section_id,subscription_id) DO UPDATE SET status='pending',attempted_at=excluded.attempted_at WHERE deliveries.status<>'sent' AND deliveries.attempted_at<?").bind(item.date, item.section.id, device.id, stamp, stamp - 15 * 60000).run();
      if (!claimed.meta.changes) continue;
      try {
        const response = await sendPush(env, JSON.parse(device.subscription), { title: `${item.section.label}: a little check-in`, body: `${item.remaining.length} task${item.remaining.length === 1 ? '' : 's'} still open. Start with five minutes; that counts too.`, tag: `compass-${item.date}-${item.section.id}`, url: '/' });
        if (response.status === 404 || response.status === 410) await env.DB.prepare('DELETE FROM subscriptions WHERE id=?').bind(device.id).run();
        if (!response.ok) throw new Error(`push status ${response.status}`);
        await env.DB.prepare("UPDATE deliveries SET status='sent' WHERE date=? AND section_id=? AND subscription_id=?").bind(item.date, item.section.id, device.id).run();
      } catch (e) { console.error('Reminder delivery failed:', e.message); }
    }
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(stamp),
    env.DB.prepare('DELETE FROM login_limits WHERE reset_at<?').bind(stamp),
    env.DB.prepare('DELETE FROM deliveries WHERE date<?').bind(new Date(stamp - 30 * 86400000).toISOString().slice(0, 10))
  ]);
}
export default {
  async fetch(request, env) {
    try {
      if (new URL(request.url).pathname.startsWith('/api/')) return await api(request, env);
      return await env.ASSETS.fetch(request);
    } catch (e) {
      if (!e.status) console.error('Request failed:', e.message);
      return json({ error: e.status ? e.message : 'Could not complete that request. Please try again.' }, e.status || 500);
    }
  },
  async scheduled(event, env) { await runReminders(env, new Date(event.scheduledTime)); }
};
