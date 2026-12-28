import React, { useEffect, useRef, useState } from 'react';
import defaults from '../config/schedule.json';
import { dayMinute, routineClock, tasksForDate, tasksForSection, shiftDate, timeOf, minuteOf, validateConfig } from '../shared/schedule.js';
import { operationKey, applyOperations, queueOperation, summarizeDay } from '../shared/progress.js';
import { Icon, prettyTime, dateLabel, api, download } from './ui.jsx';

const STORAGE = 'daily-compass-v1';
const demo = new URLSearchParams(location.search).has('demo');
const blank = { config: defaults, source: 'file', completions: [], dayOffs: [], quickTasks: [], queue: [], pushReady: false, deviceCount: 0 };
function readCache() {
  try { const saved = JSON.parse(localStorage.getItem(STORAGE)); return saved ? { ...blank, ...saved } : null; } catch { return null; }
}
const cached = demo ? null : readCache();
const timing = (task, config) => task.start ? `${prettyTime(task.start)}–${prettyTime(timeOf(minuteOf(task.start) + task.minutes))}${dayMinute(task.start, config) + task.minutes >= 1440 ? ' · after midnight' : ''}` : '';

export default function App({ Routine, Reminders }) {
  const [state, setState] = useState(cached || structuredClone(blank));
  const ref = useRef(state), busy = useRef(false), routineDirty = useRef(false);
  const [locked, setLocked] = useState(!demo && !cached);
  const [loading, setLoading] = useState(!demo);
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState(demo ? 'Preview mode' : 'Connecting…');
  const [tab, setTab] = useState('today');
  const [now, setNow] = useState(new Date());
  const [selected, setSelected] = useState(null);
  const [working, setWorking] = useState(false);
  const [removedTask, setRemovedTask] = useState(null);
  const [updateReady, setUpdateReady] = useState(false);

  function navigate(next) {
    if (next !== tab && routineDirty.current && !confirm('Leave without saving your routine changes?')) return;
    if (next !== tab) routineDirty.current = false;
    setTab(next); setMessage(''); window.scrollTo({ top: 0 });
  }
  function update(next) {
    const value = typeof next === 'function' ? next(ref.current) : next;
    ref.current = value; setState(value);
    if (!demo) try { localStorage.setItem(STORAGE, JSON.stringify(value)); } catch { setMessage('Could not save an offline copy. Keep this page open until your changes sync.'); }
  }
  async function sync() {
    if (demo || busy.current) return;
    busy.current = true;
    let succeeded = false;
    try {
      setStatus('Syncing…');
      while (ref.current.queue.length) {
        const sent = ref.current.queue.slice(0, 100);
        await api('changes', 'PUT', { changes: sent });
        update(s => ({ ...s, queue: s.queue.filter(c => !sent.some(old => operationKey(old) === operationKey(c) && old.updated_at === c.updated_at)) }));
      }
      const remote = await api('state');
      update(s => ({ ...applyOperations(remote, s.queue), queue: s.queue }));
      setLocked(false); setStatus(ref.current.queue.length ? 'Syncing…' : 'All changes saved'); succeeded = true;
    } catch (error) {
      if (error.status === 401) { setLocked(true); setStatus('Unlock to sync'); }
      else if (error.status) { setMessage(error.message); setStatus('Sync needs attention'); }
      else setStatus('Offline · saved on this device');
    } finally {
      busy.current = false; setLoading(false);
      if (succeeded && ref.current.queue.length) queueMicrotask(sync);
    }
  }
  useEffect(() => {
    sync();
    const resume = () => { setNow(new Date()); if (!document.hidden) sync(); };
    const timer = setInterval(resume, 60000);
    const offline = () => setStatus('Offline · saved on this device');
    window.addEventListener('online', resume); window.addEventListener('offline', offline); document.addEventListener('visibilitychange', resume);
    if ('serviceWorker' in navigator && !import.meta.env.DEV) navigator.serviceWorker.register('/sw.js').then(registration => {
      if (registration.waiting) setUpdateReady(true);
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        installing?.addEventListener('statechange', () => { if (installing.state === 'installed' && navigator.serviceWorker.controller) setUpdateReady(true); });
      });
    }).catch(error => { console.warn('Service worker:', error.message); setMessage('Offline installation is unavailable here. You can still use the planner online.'); });
    return () => { clearInterval(timer); window.removeEventListener('online', resume); window.removeEventListener('offline', offline); document.removeEventListener('visibilitychange', resume); };
  }, []);

  const clock = routineClock(now, state.config), date = selected || clock.date;
  const tasks = tasksForDate(state.config, date, state.quickTasks);
  const summary = summarizeDay(state, date, tasks);
  const { done: completed, skipped, dayOff, count: done, total, skippedCount } = summary;
  const percent = total ? Math.round(done / total * 100) : 0;
  const current = state.config.sections.find(s => dayMinute(s.start, state.config) <= clock.dayMinute && clock.dayMinute <= dayMinute(s.remindAt, state.config))?.id;
  const remaining = summary.active.filter(t => !completed.has(t.id));
  const nextTask = remaining[0];
  const week = Array.from({ length: 7 }, (_, i) => shiftDate(clock.date, i - 6));
  const stamp = old => Math.max(Date.now(), (old?.updated_at || 0) + 1);

  function commit(change) {
    update(s => queueOperation(s, change));
    if (demo) update(s => ({ ...s, queue: [] })); else sync();
  }
  function taskStatus(task, value) {
    const latest = ref.current.completions.find(c => c.date === date && c.task_id === task.id);
    commit({ kind: 'completion', date, task_id: task.id, done: value === 'done', skipped: value === 'skipped', updated_at: stamp(latest) });
  }
  function toggleDayOff() {
    const latest = ref.current.dayOffs.find(c => c.date === date);
    commit({ kind: 'dayOff', date, skipped: !latest?.skipped, updated_at: stamp(latest) });
  }
  function addQuickTask(title, section) {
    const created = Date.now();
    commit({ kind: 'quickTask', id: `quick-${crypto.randomUUID()}`, date, section_id: section, title: title.trim(), created_at: created, updated_at: created, deleted: false });
  }
  function removeQuickTask(task, remove = true) {
    const latest = ref.current.quickTasks.find(t => t.id === task.id);
    commit({ ...latest, kind: 'quickTask', deleted: remove, updated_at: stamp(latest) });
    setRemovedTask(remove ? latest : null);
  }
  async function login(event) {
    event.preventDefault(); setWorking(true); setMessage('');
    try { await api('login', 'POST', { password }); setPassword(''); await sync(); } catch (e) { setMessage(e.message); } finally { setWorking(false); }
  }
  async function saveConfig(config, reset = false) {
    validateConfig(config);
    if (ref.current.queue.length) { await sync(); if (ref.current.queue.length) throw new Error('Sync your pending changes before editing the routine.'); }
    if (demo) { update(s => ({ ...s, config, source: reset ? 'file' : 'app' })); return; }
    const result = await api('config', reset ? 'DELETE' : 'PUT', reset ? undefined : config);
    update(s => ({ ...s, ...result })); setStatus('All changes saved');
  }
  async function installUpdate() {
    if (routineDirty.current) { setMessage('Save your routine before updating the app.'); return; }
    await sync();
    if (ref.current.queue.length) { setMessage('Connect to the internet and sync your pending changes first.'); return; }
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration?.waiting) {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else location.reload();
  }
  const nav = <>{[['today','grid','My day'],['routine','edit','My routine'],['reminders','bell','Reminders']].map(([id,icon,label]) => <button key={id} className={tab === id ? 'nav-button active' : 'nav-button'} onClick={() => navigate(id)} aria-current={tab === id ? 'page' : undefined}><Icon name={icon}/><span>{label}</span></button>)}</>;

  if (locked) return <main className="welcome">
    <a className="brand" href="/"><span className="brand-mark"><Icon name="compass" size={27}/></span>daily compass<span className="brand-dot">.</span></a>
    <div className="welcome-card"><div className="eyebrow">A LITTLE STRUCTURE. A LITTLE PROGRESS.</div><h1>Make space for<br/><em>your next chapter.</em></h1><p>Your learning, your pace. A simple daily routine that helps you keep showing up.</p>
      <form onSubmit={login}><label htmlFor="password">Your planner passphrase</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={12}/><button className="primary" disabled={working || loading}>{working ? 'Opening…' : loading ? 'Connecting…' : 'Open my planner'}<Icon name="arrow"/></button></form>
      {message && <p role="alert" className="notice">{message}</p>}<a className="text-link" href="/?demo=1">Explore a sample day ↗</a><p className="small">On iPhone: open in Safari, tap Share, then Add to Home Screen.</p>
    </div><div className="welcome-footer"><Icon name="leaf"/> Small steps are still steps.</div>
  </main>;

  return <div className="app-shell">
    <header className="topbar"><a className="brand" href={demo ? '/?demo=1' : '/'}><span className="brand-mark"><Icon name="compass" size={25}/></span>daily compass<span className="brand-dot">.</span></a><nav aria-label="Main navigation">{nav}</nav><div className="avatar" title={state.config.name}>{state.config.name.slice(0,1).toUpperCase()}</div></header>
    <main className="main-content">
      {demo && <div className="preview-note">Interactive preview · changes stay in this preview <a href="/">Open your planner ↗</a></div>}
      {updateReady && <div className="notice">A new version is ready.<button className="text-button" onClick={installUpdate}>Update app</button></div>}
      {message && <div className="notice" role="alert">{message}<button aria-label="Dismiss message" onClick={() => setMessage('')}>×</button></div>}
      {tab === 'today' && <>
        <div className="page-heading"><div><div className="eyebrow">{date === clock.date ? 'YOUR DAY, WITH INTENTION' : 'A LOOK BACK'}</div><h1>{date === clock.date ? `A little better, ${state.config.name}.` : dateLabel(date)}</h1><p>You don’t need a perfect day. Just a place to begin.</p></div><button className="date-pill" onClick={() => setSelected(null)}><span className="status-dot"/>{dateLabel(clock.date)}</button></div>
        <div className="daily-controls">
          <div className="sleep-rhythm"><Icon name="moon" size={16}/>{state.config.sleepAt ? <>Sleep {prettyTime(state.config.sleepAt)} <span>·</span> Wake {prettyTime(state.config.dayStartsAt || '00:00')}</> : <>A fresh plan every day</>}</div>
          <button className={`secondary day-off-button ${dayOff ? 'is-off' : ''}`} aria-pressed={dayOff} onClick={toggleDayOff}><Icon name="leaf" size={16}/>{dayOff ? 'Resume this day' : 'Skip day · take a day off'}</button>
        </div>
        {clock.calendarDate !== clock.date && date === clock.date && <p className="overnight-note">After midnight: you’re still on {dateLabel(date)}’s plan. A new day starts at {prettyTime(state.config.dayStartsAt)}.</p>}
        <section className={`overview ${dayOff ? 'resting' : ''}`} aria-label="Daily progress">
          <div className="overview-main"><div className="eyebrow">{dayOff ? 'REST COUNTS, TOO' : 'ONE SMALL WIN AT A TIME'}</div>
            <h2>{dayOff ? 'Today is a day off.' : total && done === total ? 'Look at you. You showed up.' : done ? 'You’re building momentum.' : 'A fresh page. Your pace.'}</h2>
            <p>{dayOff ? 'Your routine is still here. Reminders for this day are paused; pick things up when you’re ready.' : total && done === total ? 'Let that be enough for today. Rest is part of the routine.' : nextTask ? <>Start small with <strong>{nextTask.title}</strong>. Even five focused minutes can move you forward.</> : skippedCount ? 'Your remaining tasks are skipped for this day. You can undo a skip anytime.' : 'A little breathing room. Enjoy your day.'}</p>
            <button className="primary" onClick={() => dayOff ? toggleDayOff() : nextTask ? document.getElementById(`task-${nextTask.id}`)?.focus() : navigate('routine')}>{dayOff ? 'Resume my day' : nextTask ? 'Take the next small step' : 'Shape my routine'}<Icon name="arrow" size={18}/></button><span className="overview-decoration" aria-hidden="true">✳</span>
          </div>
          <div className="progress-panel"><div className="progress-ring" style={{ '--progress': `${percent}%` }}><div>{dayOff ? <><Icon name="leaf" size={35}/><small>day off</small></> : <><strong>{done}<span>/{total}</span></strong><small>small wins today</small></>}</div></div><div className="progress-caption"><span className="status-dot"/>{dayOff ? 'Rest without a catch-up list' : `${remaining.reduce((sum,t) => sum + (t.minutes || 0), 0)} planned min left${skippedCount ? ` · ${skippedCount} skipped` : ''}`}</div></div>
        </section>
        <section className="week-strip" aria-label="Recent days"><div className="week-intro"><span className="eyebrow">KEEP SHOWING UP</span><strong>Your last 7 days</strong></div><div className="week-days">{week.map(d => {
          const info = summarizeDay(state, d, tasksForDate(state.config, d, state.quickTasks));
          return <button key={d} className={`day ${date === d ? 'selected' : ''}`} onClick={() => setSelected(d === clock.date ? null : d)} aria-label={`${dateLabel(d)}, ${info.dayOff ? 'day off' : `${info.count} completed, ${info.skippedCount} skipped`}`} aria-pressed={date === d}><span>{new Date(`${d}T12:00:00Z`).toLocaleDateString('en',{weekday:'short',timeZone:'UTC'})}</span><strong>{d.slice(8)}</strong><i className={info.dayOff ? 'off' : info.count && info.count === info.total ? 'full' : info.count ? 'partial' : ''}/></button>;
        })}</div></section>
        <QuickAdd key={date} date={date} sections={state.config.sections} current={current} onAdd={addQuickTask}/>
        {removedTask && <div className="notice" role="status">Removed “{removedTask.title}” from this day.<button className="text-button" onClick={() => removeQuickTask(removedTask, false)}>Undo remove</button></div>}
        <div className="section-heading"><h2>Your daily rhythm<span>{tasks.length} commitments{skippedCount ? ` · ${skippedCount} skipped` : ''}</span></h2><button className="text-button" onClick={() => navigate('routine')}><Icon name="edit" size={16}/> Edit routine</button></div>
        <div className="rhythm-grid">{state.config.sections.map((section, i) => {
          const st = tasksForSection(section, date, state.quickTasks), count = st.filter(t => completed.has(t.id)).length;
          const skipCount = st.filter(t => skipped.has(t.id)).length;
          return <section key={section.id} className={`rhythm-card tone-${i}`}>
            <header><div className="section-symbol"><Icon name={['sun','sun','sunset','moon'][i]} size={22}/></div><div className="section-title"><h3>{section.label}</h3><span>{prettyTime(section.start)} · check-in {prettyTime(section.remindAt)}{dayMinute(section.remindAt,state.config) >= 1440 ? ' next day' : ''}</span></div>{dayOff ? <span className="now-tag">DAY OFF</span> : current === section.id && date === clock.date ? <span className="now-tag">NOW</span> : <span className="count">{count}/{st.length - skipCount}</span>}</header>
            <p className="section-description">{section.description}</p>
            <div className="task-list">{st.length ? st.map(task => {
              const isDone = completed.has(task.id), isSkipped = skipped.has(task.id);
              return <div key={task.id} className={`task ${isDone ? 'completed' : ''} ${isSkipped || (dayOff && !isDone) ? 'skipped' : ''}`}>
                <button id={`task-${task.id}`} className="task-check" role="checkbox" aria-checked={isDone} aria-label={`Mark ${task.title} ${isDone ? 'incomplete' : 'complete'}`} disabled={dayOff} onClick={() => taskStatus(task, isDone ? 'pending' : 'done')}>{isDone ? <Icon name="check" size={17}/> : isSkipped ? <span aria-hidden="true">−</span> : null}</button>
                <div className="task-copy">
                  {task.start && <div className="task-time">{timing(task, state.config)}</div>}
                  <button className="task-title" disabled={dayOff} onClick={() => taskStatus(task, isDone ? 'pending' : 'done')}>{task.title}</button>
                  <p>{task.note}</p><span className="task-meta">{task.quick ? <span className="quick-tag">ONE-OFF</span> : <><Icon name="clock" size={12}/>{task.minutes} min</>}{task.url && <a href={task.url} target="_blank" rel="noopener noreferrer">Open lesson <Icon name="link" size={11}/></a>}</span>
                  <div className="task-actions">{!isDone && !dayOff && <button className="skip-button" onClick={() => taskStatus(task, isSkipped ? 'pending' : 'skipped')} aria-label={`${isSkipped ? 'Undo skip for' : 'Skip'} ${task.title}`}>{isSkipped ? 'Skipped · undo' : 'Skip today'}</button>}{dayOff && !isDone && <span className="small">Paused for your day off</span>}{task.quick && <button className="text-button" aria-label={`Remove ${task.title}`} onClick={() => removeQuickTask(task)}><Icon name="trash" size={13}/> Remove</button>}</div>
                </div>
              </div>;
            }) : <p className="empty-section">Nothing scheduled. Quick tasks added here will appear for this day only.</p>}</div>
            {section.openBlocks?.map((block,j) => <div className="open-block" key={j}><Icon name="clock" size={16}/><div><strong>{block.label}</strong><p>{timing(block,state.config)} · {block.minutes} minutes reserved</p></div></div>)}
            <footer><span>{dayOff ? 'Day off · reminders paused' : `${count} complete${skipCount ? ` · ${skipCount} skipped` : ''}`}</span><div className="mini-progress"><i style={{width:`${!dayOff && st.length - skipCount ? count / (st.length - skipCount) * 100 : 0}%`}}/></div></footer>
          </section>;
        })}</div>
        <div className="gentle-note"><Icon name="leaf" size={22}/><div><strong>Consistency is coming back, not never missing.</strong><p>Skip a task or take a day off when you need to. Tomorrow’s routine stays ready for you.</p></div></div>
      </>}
      {tab === 'routine' && <Routine config={state.config} source={state.source} onSave={saveConfig} onDirtyChange={dirty => { routineDirty.current = dirty; }} onBackup={() => download(`compass-backup-${clock.date}.json`,{...state,exportedAt:new Date().toISOString()})}/>}
      {tab === 'reminders' && <Reminders state={state} onSave={saveConfig} onRefresh={sync} demo={demo}/>}
      <footer className="app-footer"><span><span className="status-dot"/>{status}{state.queue.length ? ` · ${state.queue.length} pending` : ''}</span><span>{state.config.timezone} · New day at {prettyTime(state.config.dayStartsAt || '00:00')}</span><button onClick={sync} className="text-button" disabled={demo}>Sync now</button>{!demo && <button className="text-button" onClick={async () => { if (ref.current.queue.length) { setMessage('Sync your changes before locking the planner.'); return; } try { await api('logout','POST'); localStorage.removeItem(STORAGE); location.reload(); } catch(e) { setMessage(e.message); } }}>Lock planner</button>}</footer>
    </main><nav className="mobile-nav" aria-label="Mobile navigation">{nav}</nav>
  </div>;
}

function QuickAdd({ date, sections, current, onAdd }) {
  const [title, setTitle] = useState(''), [section, setSection] = useState(current || sections[0].id), [added, setAdded] = useState('');
  function submit(event) { event.preventDefault(); if (!title.trim()) return; onAdd(title, section); setAdded(`Added “${title.trim()}” to ${sections.find(s => s.id === section)?.label}.`); setTitle(''); }
  return <section className="quick-add" aria-label="Quick task"><div><div className="eyebrow">CATCH IT BEFORE YOU FORGET</div><h2>Add a quick task</h2><p>Just for {dateLabel(date)}. It won’t repeat tomorrow.</p></div><form onSubmit={submit}><label className="quick-title">Task name<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={120} placeholder="e.g. Send the updated report"/></label><label>Section<select value={section} onChange={e => setSection(e.target.value)}>{sections.map(s => <option value={s.id} key={s.id}>{s.label}</option>)}</select></label><button className="primary" type="submit"><Icon name="plus" size={17}/> Add task</button></form>{added && <p className="quick-feedback" role="status">{added}</p>}</section>;
}
