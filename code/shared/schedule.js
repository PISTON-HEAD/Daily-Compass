export const minuteOf = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
export const timeOf = minute => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const dayMinute = (time, config) => minuteOf(time) + (minuteOf(time) < minuteOf(config.dayStartsAt || '00:00') ? 1440 : 0);
export function shiftDate(date, amount) {
  const day = new Date(`${date}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + amount); return day.toISOString().slice(0, 10);
}
export function validateConfig(config) {
  const fail = message => { throw new Error(message); };
  const short = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,49}$/.test(value);
  const time = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (!config || config.version !== 1) fail('Config version must be 1.');
  if (!short(config.name, 60)) fail('Enter a name of 1–60 characters.');
  if (!short(config.timezone, 100)) fail('Choose a valid time zone.');
  try { new Intl.DateTimeFormat('en', { timeZone: config.timezone }).format(); } catch { fail('Choose a valid IANA time zone, such as Asia/Kolkata.'); }
  if (typeof config.notificationsEnabled !== 'boolean') fail('notificationsEnabled must be true or false.');
  if (config.dayStartsAt !== undefined && !time(config.dayStartsAt)) fail('Choose a valid wake-up time.');
  if (config.sleepAt !== undefined && (!time(config.sleepAt) || config.sleepAt === (config.dayStartsAt || '00:00'))) fail('Choose a valid sleep time different from wake-up.');
  if (!Array.isArray(config.sections) || config.sections.length !== 4) fail('Keep exactly four daily sections.');
  const sectionIds = new Set(), taskIds = new Set();
  let previousEnd = -1, total = 0;
  for (const s of config.sections) {
    if (!id(s.id) || sectionIds.has(s.id)) fail('Section IDs must be unique lowercase names.');
    sectionIds.add(s.id);
    if (!short(s.label, 40) || typeof s.description !== 'string' || s.description.length > 160) fail('Check section labels and descriptions.');
    if (!time(s.start) || !time(s.remindAt) || dayMinute(s.start, config) <= previousEnd || dayMinute(s.remindAt, config) < dayMinute(s.start, config)) fail('Sections must run in order from wake-up, with each check-in before the next section starts. Night may finish after midnight.');
    previousEnd = dayMinute(s.remindAt, config);
    if (!Array.isArray(s.tasks) || s.tasks.length > 20) fail('Use at most 20 tasks per section.');
    for (const t of s.tasks) {
      total++;
      if (!id(t.id) || taskIds.has(t.id)) fail('Every task needs a unique lowercase ID. Keep IDs stable to preserve progress.');
      taskIds.add(t.id);
      if (!short(t.title, 120) || typeof t.note !== 'string' || t.note.length > 300) fail('Check task titles and notes.');
      if (!Number.isInteger(t.minutes) || t.minutes < 1 || t.minutes > 240) fail('Task duration must be 1–240 minutes.');
      if (t.start && (!time(t.start) || dayMinute(t.start, config) < dayMinute(s.start, config) || dayMinute(t.start, config) + t.minutes > dayMinute(s.remindAt, config))) fail(`The time for ${t.title} must fit between its section start and check-in.`);
      if (!Array.isArray(t.days) || !t.days.length || t.days.some(d => !Number.isInteger(d) || d < 1 || d > 7) || new Set(t.days).size !== t.days.length) fail('Choose weekdays 1 (Monday) through 7 (Sunday), without duplicates.');
      if (t.url) { try { if (new URL(t.url).protocol !== 'https:') fail('Use HTTPS links.'); } catch { fail('Use valid HTTPS task links.'); } }
    }
    if (s.openBlocks !== undefined) {
      if (!Array.isArray(s.openBlocks) || s.openBlocks.length > 10) fail('Use at most 10 reserved blocks per section.');
      for (const block of s.openBlocks) if (!short(block.label, 120) || !time(block.start) || !Number.isInteger(block.minutes) || block.minutes < 1 || block.minutes > 240 || dayMinute(block.start, config) < dayMinute(s.start, config) || dayMinute(block.start, config) + block.minutes > dayMinute(s.remindAt, config)) fail('Reserved blocks must fit within their section.');
    }
  }
  if (total > 50) fail('Use at most 50 tasks.');
  return config;
}
export function localClock(now, timezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, minute: Number(parts.hour) * 60 + Number(parts.minute), weekday: new Date(`${date}T12:00:00Z`).getUTCDay() || 7 };
}
export function routineClock(now, config) {
  const clock = localClock(now, config.timezone);
  const beforeWake = clock.minute < minuteOf(config.dayStartsAt || '00:00');
  const date = beforeWake ? shiftDate(clock.date, -1) : clock.date;
  return { ...clock, calendarDate: clock.date, date, dayMinute: clock.minute + (beforeWake ? 1440 : 0), weekday: new Date(`${date}T12:00:00Z`).getUTCDay() || 7 };
}
export function tasksForSection(section, date, quickTasks = []) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  return [...section.tasks.filter(t => t.days.includes(weekday)), ...quickTasks.filter(t => t.date === date && t.section_id === section.id && !t.deleted).map(t => ({ ...t, quick: true, note: 'Just for this day', minutes: 0 }))];
}
export function tasksForDate(config, date, quickTasks = []) {
  return config.sections.flatMap(s => tasksForSection(s, date, quickTasks));
}
export function dueReminders(config, now, resolved, quickTasks = [], dayOff = false) {
  if (!config.notificationsEnabled || dayOff) return [];
  const clock = routineClock(now, config);
  if (config.sleepAt && clock.dayMinute >= dayMinute(config.sleepAt, config)) return [];
  return config.sections.flatMap(s => {
    const elapsed = clock.dayMinute - dayMinute(s.remindAt, config);
    const remaining = tasksForSection(s, clock.date, quickTasks).filter(t => !resolved.has(t.id));
    return elapsed >= 0 && elapsed < 90 && remaining.length ? [{ section: s, remaining, date: clock.date }] : [];
  });
}
