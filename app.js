/**
 * StudyOS — Exam Prep Dashboard
 * Modular JavaScript Architecture
 *
 * Modules:
 *  1. State — centralized app state + localStorage persistence
 *  2. Router — panel navigation
 *  3. Theme — light/dark toggle
 *  4. Countdown — multi-exam countdown renderer
 *  5. Planner — subjects, weak topics, AI plan
 *  6. Progress — subject %, past papers, notes
 *  7. Tasks — daily checklist
 *  8. Focus — Pomodoro timer
 *  9. Motivation — tips & streak
 * 10. Modal — add exam dialog
 * 11. Toast — notification system
 * 12. Init — bootstrap
 */

'use strict';

/* ════════════════════════════════════════════
   1. STATE MODULE
════════════════════════════════════════════ */
const State = (() => {
  const STORAGE_KEY = 'studyos_v2';

  const defaults = {
    exams: [],
    subjects: [],
    weakTopics: [],
    tasks: [],
    papers: [],
    subjectProgress: {},
    notes: '',
    streak: 0,
    lastStreakDate: null,
    sessionsToday: 0,
    totalFocusMinutes: 0,
    lastFocusDate: null,
    theme: 'dark',
    plan: null,
  };

  let data = { ...defaults };

  function load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) data = { ...defaults, ...JSON.parse(saved) };
    } catch (e) {
      console.warn('State: failed to load from storage', e);
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('State: failed to save', e);
    }
  }

  function get(key) { return data[key]; }

  function set(key, value) {
    data[key] = value;
    save();
  }

  function update(updater) {
    updater(data);
    save();
  }

  return { load, save, get, set, update };
})();

/* ════════════════════════════════════════════
   2. ROUTER MODULE
════════════════════════════════════════════ */
const Router = (() => {
  const panels = document.querySelectorAll('.panel');
  const navItems = document.querySelectorAll('.nav-item');
  const breadcrumb = document.getElementById('panel-breadcrumb');

  const panelNames = {
    dashboard: 'Dashboard',
    planner:   'Study Planner',
    progress:  'Progress Tracker',
    tasks:     'Daily Tasks',
    focus:     'Focus Mode',
  };

  function navigate(panelId) {
    panels.forEach(p => p.classList.remove('active'));
    navItems.forEach(n => {
      n.classList.toggle('active', n.dataset.panel === panelId);
      n.setAttribute('aria-current', n.dataset.panel === panelId ? 'page' : 'false');
    });

    const target = document.getElementById(`panel-${panelId}`);
    if (target) target.classList.add('active');
    if (breadcrumb) breadcrumb.textContent = panelNames[panelId] || panelId;

    // Close mobile sidebar if open
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', 'false');
  }

  function init() {
    navItems.forEach(item => {
      item.addEventListener('click', () => navigate(item.dataset.panel));
    });

    // Text buttons that navigate (e.g. "View all →")
    document.querySelectorAll('[data-panel]').forEach(el => {
      if (!el.classList.contains('nav-item')) {
        el.addEventListener('click', () => navigate(el.dataset.panel));
      }
    });
  }

  return { init, navigate };
})();

/* ════════════════════════════════════════════
   3. THEME MODULE
════════════════════════════════════════════ */
const Theme = (() => {
  const root = document.documentElement;
  const btn = document.getElementById('theme-toggle');

  function set(theme) {
    root.setAttribute('data-theme', theme);
    State.set('theme', theme);
    if (btn) btn.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`);
  }

  function toggle() {
    const current = root.getAttribute('data-theme');
    set(current === 'dark' ? 'light' : 'dark');
  }

  function init() {
    set(State.get('theme') || 'dark');
    btn?.addEventListener('click', toggle);
  }

  return { init, set, toggle };
})();

/* ════════════════════════════════════════════
   4. COUNTDOWN MODULE
════════════════════════════════════════════ */
const Countdown = (() => {
  const grid = document.getElementById('countdowns-grid');
  const emptyEl = document.getElementById('countdown-empty');
  const nextLabel = document.getElementById('next-exam-label');

  const ACCENT_VARS = {
    teal:   '#2dd4bf',
    violet: '#a78bfa',
    amber:  '#fbbf24',
    rose:   '#fb7185',
    sky:    '#38bdf8',
    lime:   '#a3e635',
  };

  const CIRCUMFERENCE = 2 * Math.PI * 88; // ring

  let raf = null;
  let prevVals = {};

  function pad(n, len = 2) {
    return String(Math.max(0, n)).padStart(len, '0');
  }

  function alertLevel(days) {
    if (days > 60)  return { cls: 'alert-green',  label: 'On Track' };
    if (days > 30)  return { cls: 'alert-yellow', label: 'Step It Up' };
    if (days > 14)  return { cls: 'alert-orange', label: 'Final Push' };
    return              { cls: 'alert-red',    label: 'Crunch Time' };
  }

  function buildCard(exam) {
    const card = document.createElement('div');
    card.className = 'countdown-card';
    card.dataset.examId = exam.id;
    card.setAttribute('role', 'listitem');
    card.style.setProperty('--card-accent', ACCENT_VARS[exam.color] || ACCENT_VARS.teal);

    card.innerHTML = `
      <div class="card-top">
        <div>
          <div class="exam-name">${escHtml(exam.name)}</div>
          ${exam.board ? `<div class="exam-board">${escHtml(exam.board)}</div>` : ''}
        </div>
        <button class="delete-btn" data-id="${exam.id}" aria-label="Delete ${escHtml(exam.name)}">✕</button>
      </div>
      <div class="countdown-clock" aria-label="Countdown">
        <div class="clock-unit">
          <span class="clock-num" data-key="d-${exam.id}">000</span>
          <span class="clock-lbl">Days</span>
        </div>
        <span class="clock-sep" aria-hidden="true">:</span>
        <div class="clock-unit">
          <span class="clock-num" data-key="h-${exam.id}">00</span>
          <span class="clock-lbl">Hours</span>
        </div>
        <span class="clock-sep" aria-hidden="true">:</span>
        <div class="clock-unit">
          <span class="clock-num" data-key="m-${exam.id}">00</span>
          <span class="clock-lbl">Mins</span>
        </div>
        <span class="clock-sep" aria-hidden="true">:</span>
        <div class="clock-unit">
          <span class="clock-num" data-key="s-${exam.id}">00</span>
          <span class="clock-lbl">Secs</span>
        </div>
      </div>
      <div class="countdown-progress-wrap">
        <div class="countdown-progress-bar" data-bar="${exam.id}" style="width:0%"></div>
      </div>
      <div class="countdown-meta">
        <span>${new Date(exam.date).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' })}</span>
        <span class="countdown-alert" data-alert="${exam.id}"></span>
      </div>
    `;

    card.querySelector('.delete-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteExam(exam.id);
    });

    return card;
  }

  function deleteExam(id) {
    State.update(d => {
      d.exams = d.exams.filter(e => e.id !== id);
    });
    render();
    Toast.show('Exam removed', 'info');
  }

  function tickNum(key, val) {
    const el = document.querySelector(`[data-key="${key}"]`);
    if (!el) return;
    if (prevVals[key] !== val) {
      el.textContent = val;
      el.classList.remove('tick');
      void el.offsetWidth; // force reflow only on change
      el.classList.add('tick');
      prevVals[key] = val;
    }
  }

  function updateCounters() {
    const now = Date.now();
    const exams = State.get('exams');
    let nextMs = Infinity;

    exams.forEach(exam => {
      const target = new Date(exam.date).setHours(0, 0, 0, 0);
      const diff = target - now;

      if (diff <= 0) {
        tickNum(`d-${exam.id}`, '000');
        tickNum(`h-${exam.id}`, '00');
        tickNum(`m-${exam.id}`, '00');
        tickNum(`s-${exam.id}`, '00');
        const alertEl = document.querySelector(`[data-alert="${exam.id}"]`);
        if (alertEl) { alertEl.className = 'countdown-alert alert-red'; alertEl.textContent = 'Exam Day!'; }
        return;
      }

      nextMs = Math.min(nextMs, diff);

      const days = Math.floor(diff / 86400000);
      const hrs  = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000)  / 60000);
      const secs = Math.floor((diff % 60000)    / 1000);

      tickNum(`d-${exam.id}`, pad(days, 3));
      tickNum(`h-${exam.id}`, pad(hrs));
      tickNum(`m-${exam.id}`, pad(mins));
      tickNum(`s-${exam.id}`, pad(secs));

      // Progress bar (30-day prep window heuristic)
      const start = target - (30 * 24 * 60 * 60 * 1000);
      const pct = Math.min(100, Math.max(0, ((now - start) / (target - start)) * 100));
      const bar = document.querySelector(`[data-bar="${exam.id}"]`);
      if (bar) bar.style.width = pct.toFixed(2) + '%';

      // Alert
      const alertEl = document.querySelector(`[data-alert="${exam.id}"]`);
      if (alertEl) {
        const { cls, label } = alertLevel(days);
        alertEl.className = `countdown-alert ${cls}`;
        alertEl.textContent = label;
      }
    });

    // Next exam label
    if (nextMs !== Infinity && nextLabel) {
      const daysLeft = Math.ceil(nextMs / 86400000);
      nextLabel.textContent = `Next exam in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
    } else if (nextLabel) {
      nextLabel.textContent = 'No upcoming exams';
    }

    raf = requestAnimationFrame(updateCounters);
  }

  function render() {
    const exams = State.get('exams');

    // Remove old cards (not the empty placeholder)
    grid.querySelectorAll('.countdown-card').forEach(c => c.remove());

    if (exams.length === 0) {
      emptyEl.style.display = '';
      return;
    }

    emptyEl.style.display = 'none';

    // Sort by date ascending
    const sorted = [...exams].sort((a, b) => new Date(a.date) - new Date(b.date));
    sorted.forEach((exam, i) => {
      const card = buildCard(exam);
      card.style.animationDelay = `${i * 60}ms`;
      grid.insertBefore(card, emptyEl);
    });
  }

  function startLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(updateCounters);
  }

  function addExam(exam) {
    State.update(d => {
      d.exams.push(exam);
    });
    render();
    startLoop();
  }

  function init() {
    render();
    startLoop();
  }

  return { init, render, addExam, startLoop };
})();

/* ════════════════════════════════════════════
   5. PLANNER MODULE
════════════════════════════════════════════ */
const Planner = (() => {
  const subjectList   = document.getElementById('subject-list');
  const weakList      = document.getElementById('weak-list');
  const subjectInput  = document.getElementById('subject-input');
  const weakInput     = document.getElementById('weak-input');
  const genBtn        = document.getElementById('generate-plan-btn');
  const planOutput    = document.getElementById('generated-plan');

  function renderSubjects() {
    const subjects = State.get('subjects');
    subjectList.innerHTML = '';
    subjects.forEach((s, i) => {
      const el = createListItem(s, () => removeSubject(i));
      subjectList.appendChild(el);
    });
    Progress.renderSubjectProgress();
  }

  function renderWeak() {
    const weak = State.get('weakTopics');
    weakList.innerHTML = '';
    weak.forEach((w, i) => {
      const el = createListItem(w, () => removeWeak(i));
      weakList.appendChild(el);
    });
  }

  function createListItem(text, onRemove) {
    const el = document.createElement('div');
    el.className = 'list-item';
    el.setAttribute('role', 'listitem');
    el.innerHTML = `
      <span>${escHtml(text)}</span>
      <button class="remove-btn" aria-label="Remove ${escHtml(text)}">✕</button>
    `;
    el.querySelector('.remove-btn').addEventListener('click', onRemove);
    return el;
  }

  function addSubject() {
    const val = subjectInput.value.trim();
    if (!val) return;
    const subjects = State.get('subjects');
    if (subjects.includes(val)) { Toast.show('Subject already added', 'warning'); return; }
    State.update(d => d.subjects.push(val));
    subjectInput.value = '';
    renderSubjects();
    Toast.show(`Added: ${val}`, 'success');
  }

  function removeSubject(idx) {
    State.update(d => d.subjects.splice(idx, 1));
    renderSubjects();
  }

  function addWeak() {
    const val = weakInput.value.trim();
    if (!val) return;
    State.update(d => d.weakTopics.push(val));
    weakInput.value = '';
    renderWeak();
  }

  function removeWeak(idx) {
    State.update(d => d.weakTopics.splice(idx, 1));
    renderWeak();
  }

  async function generatePlan() {
    const subjects = State.get('subjects');
    const weak     = State.get('weakTopics');
    const exams    = State.get('exams');

    if (subjects.length === 0) {
      Toast.show('Add at least one subject first', 'warning');
      return;
    }

    planOutput.innerHTML = `
      <div class="plan-loading">
        <div class="loading-dots"><span></span><span></span><span></span></div>
        <span>Generating your personalised plan…</span>
      </div>`;

    genBtn.disabled = true;
    genBtn.textContent = 'Generating…';

    try {
      const examInfo = exams.length > 0
        ? exams.map(e => `${e.name} on ${new Date(e.date).toDateString()}`).join(', ')
        : 'exams in approximately 4 weeks';

      const prompt = `You are an expert academic coach. Create a 7-day study plan for a student preparing for: ${examInfo}.

Subjects: ${subjects.join(', ')}
Weak topics to prioritize: ${weak.length > 0 ? weak.join(', ') : 'none specified'}

Generate a structured, actionable 7-day study plan. For each day provide:
- Day title (e.g. "Day 1 — Monday")
- 3-4 specific study tasks (concise, actionable, 10-20 words each)

Focus on spaced repetition, active recall, and past paper practice. Prioritize weak topics early.
Format: output ONLY valid JSON in this exact structure with no markdown, no code fences, just raw JSON:
{
  "days": [
    {
      "title": "Day 1 — Monday",
      "tasks": ["Task 1", "Task 2", "Task 3"]
    }
  ]
}`;

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1000,
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      const data = await res.json();
      const text = data.content?.map(c => c.text || '').join('') || '';

      // Parse JSON
      let plan;
      try {
        const clean = text.replace(/```json|```/g, '').trim();
        plan = JSON.parse(clean);
      } catch {
        throw new Error('Could not parse plan JSON');
      }

      if (!plan.days || !Array.isArray(plan.days)) throw new Error('Invalid plan structure');

      State.set('plan', plan);
      renderPlan(plan);
      Toast.show('Study plan generated!', 'success');

    } catch (err) {
      console.error('Plan generation error:', err);
      // Fallback to smart local plan
      const plan = generateLocalPlan(subjects, weak, exams);
      State.set('plan', plan);
      renderPlan(plan);
      Toast.show('Plan generated (offline mode)', 'info');
    }

    genBtn.disabled = false;
    genBtn.textContent = 'Generate AI Plan';
  }

  function generateLocalPlan(subjects, weak, exams) {
    const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const tasks_bank = [
      (s) => `Review core concepts for ${s} — make summary notes`,
      (s) => `Solve 2 past paper questions on ${s}`,
      (s) => `Active recall: cover notes and recite key points for ${s}`,
      (s) => `Watch a revision video on a difficult ${s} topic`,
      (s) => `Mark past paper answers using mark scheme for ${s}`,
      (s) => `Create flashcards for key terms in ${s}`,
      (s) => `Timed practice: 30-minute ${s} exam simulation`,
    ];

    const days = dayNames.map((name, i) => {
      const subj = subjects[i % subjects.length];
      const weakDay = i < 2 && weak.length > 0 ? weak[i % weak.length] : null;
      const tasks = [
        tasks_bank[i % tasks_bank.length](subj),
        tasks_bank[(i + 2) % tasks_bank.length](subj),
        weakDay ? `Deep dive into weak topic: ${weakDay}` : tasks_bank[(i + 4) % tasks_bank.length](subj),
      ];
      return { title: `Day ${i + 1} — ${name}`, tasks };
    });

    return { days };
  }

  function renderPlan(plan) {
    planOutput.innerHTML = '';
    plan.days.forEach(day => {
      const section = document.createElement('div');
      section.className = 'plan-day';
      section.innerHTML = `<div class="plan-day-title">${escHtml(day.title)}</div>`;
      day.tasks.forEach(task => {
        const t = document.createElement('div');
        t.className = 'plan-task';
        t.textContent = task;
        section.appendChild(t);
      });
      planOutput.appendChild(section);
    });
  }

  function init() {
    renderSubjects();
    renderWeak();

    // Restore plan
    const plan = State.get('plan');
    if (plan) renderPlan(plan);

    document.getElementById('add-subject-btn').addEventListener('click', addSubject);
    document.getElementById('add-weak-btn').addEventListener('click', addWeak);

    subjectInput.addEventListener('keydown', e => { if (e.key === 'Enter') addSubject(); });
    weakInput.addEventListener('keydown', e => { if (e.key === 'Enter') addWeak(); });

    genBtn.addEventListener('click', generatePlan);
  }

  return { init, renderSubjects };
})();

/* ════════════════════════════════════════════
   6. PROGRESS MODULE
════════════════════════════════════════════ */
const Progress = (() => {
  const spList   = document.getElementById('subject-progress-list');
  const paperLog = document.getElementById('paper-log');
  const notesEl  = document.getElementById('revision-notes');

  function renderSubjectProgress() {
    const subjects = State.get('subjects');
    const prog     = State.get('subjectProgress');
    spList.innerHTML = '';

    if (subjects.length === 0) {
      spList.innerHTML = '<p class="empty-msg">Add subjects in the Planner to track progress.</p>';
      updateStatAvg();
      return;
    }

    subjects.forEach(s => {
      const pct = prog[s] || 0;
      const item = document.createElement('div');
      item.className = 'subject-progress-item';
      item.setAttribute('role', 'listitem');
      item.innerHTML = `
        <div class="sp-header">
          <span class="sp-name">${escHtml(s)}</span>
          <span class="sp-pct">${pct}%</span>
        </div>
        <div class="sp-bar-wrap">
          <div class="sp-bar" style="width:${pct}%"></div>
        </div>
        <div class="sp-controls">
          <input type="range" class="sp-slider" min="0" max="100" value="${pct}"
            aria-label="${escHtml(s)} progress" />
          <span class="sp-pct-label">${pct}%</span>
        </div>
      `;

      const slider = item.querySelector('.sp-slider');
      const pctLabel = item.querySelector('.sp-pct-label');
      const bar = item.querySelector('.sp-bar');
      const header = item.querySelector('.sp-pct');

      slider.addEventListener('input', () => {
        const v = parseInt(slider.value);
        bar.style.width = v + '%';
        pctLabel.textContent = v + '%';
        header.textContent = v + '%';
        State.update(d => { d.subjectProgress[s] = v; });
        updateStatAvg();
      });

      spList.appendChild(item);
    });

    updateStatAvg();
  }

  function updateStatAvg() {
    const subjects = State.get('subjects');
    const prog     = State.get('subjectProgress');
    if (subjects.length === 0) {
      setStatValue('stat-avg', '0%', 0, 'stat-bar-avg');
      return;
    }
    const total = subjects.reduce((sum, s) => sum + (prog[s] || 0), 0);
    const avg = Math.round(total / subjects.length);
    setStatValue('stat-avg', `${avg}%`, avg, 'stat-bar-avg');
  }

  function renderPapers() {
    const papers = State.get('papers');
    paperLog.innerHTML = '';
    if (papers.length === 0) {
      paperLog.innerHTML = '<p class="empty-msg" style="padding:10px 0">No papers logged yet.</p>';
    }
    papers.forEach(p => {
      const scoreClass = p.score >= 75 ? 'score-high' : p.score >= 50 ? 'score-medium' : 'score-low';
      const item = document.createElement('div');
      item.className = 'paper-item';
      item.setAttribute('role', 'listitem');
      item.innerHTML = `
        <span class="paper-name">${escHtml(p.name)}</span>
        <span class="paper-score ${scoreClass}">${p.score}%</span>
      `;
      paperLog.appendChild(item);
    });
    updateStatPapers();
  }

  function addPaper() {
    const name  = document.getElementById('paper-name-input').value.trim();
    const score = parseInt(document.getElementById('paper-score-input').value);
    if (!name) { Toast.show('Enter a paper name', 'warning'); return; }
    if (isNaN(score) || score < 0 || score > 100) { Toast.show('Enter a score 0–100', 'warning'); return; }
    State.update(d => d.papers.push({ name, score, date: Date.now() }));
    document.getElementById('paper-name-input').value  = '';
    document.getElementById('paper-score-input').value = '';
    renderPapers();
    Toast.show('Paper logged!', 'success');
  }

  function updateStatPapers() {
    const count = State.get('papers').length;
    setStatValue('stat-papers', count, Math.min(100, count * 10), 'stat-bar-papers');
  }

  function init() {
    renderSubjectProgress();
    renderPapers();

    // Restore notes
    notesEl.value = State.get('notes') || '';

    document.getElementById('add-paper-btn').addEventListener('click', addPaper);
    document.getElementById('paper-name-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') addPaper();
    });

    document.getElementById('save-notes-btn').addEventListener('click', () => {
      State.set('notes', notesEl.value);
      Toast.show('Notes saved', 'success');
    });

    // Auto-save notes on blur
    notesEl.addEventListener('blur', () => State.set('notes', notesEl.value));
  }

  return { init, renderSubjectProgress, updateStatAvg };
})();

/* ════════════════════════════════════════════
   7. TASKS MODULE
════════════════════════════════════════════ */
const Tasks = (() => {
  const taskList   = document.getElementById('task-list');
  const taskInput  = document.getElementById('task-input');
  const taskEmpty  = document.getElementById('task-empty');
  const dateLabel  = document.getElementById('task-date');

  const TODAY = todayKey();

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
  }

  function getTasksForToday() {
    return State.get('tasks').filter(t => t.date === TODAY);
  }

  function render() {
    const todayTasks = getTasksForToday();
    taskList.innerHTML = '';

    if (todayTasks.length === 0) {
      taskList.appendChild(taskEmpty);
      taskEmpty.style.display = '';
    } else {
      taskEmpty.style.display = 'none';
    }

    todayTasks.forEach(task => {
      taskList.appendChild(buildTaskEl(task));
    });

    updateStatTasks(todayTasks);
    renderAgendaPreview(todayTasks);
  }

  function buildTaskEl(task) {
    const el = document.createElement('div');
    el.className = `task-item${task.done ? ' done' : ''}`;
    el.setAttribute('role', 'listitem');
    el.dataset.id = task.id;

    el.innerHTML = `
      <div class="task-checkbox" role="checkbox" aria-checked="${task.done}" tabindex="0"
           aria-label="Mark ${escHtml(task.text)} as ${task.done ? 'incomplete' : 'complete'}">
        ${task.done ? '✓' : ''}
      </div>
      <span class="task-text">${escHtml(task.text)}</span>
      <span class="task-priority-dot priority-${task.priority}" title="${task.priority} priority"></span>
      <button class="task-delete" aria-label="Delete task">✕</button>
    `;

    const checkbox = el.querySelector('.task-checkbox');
    checkbox.addEventListener('click', () => toggleTask(task.id));
    checkbox.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') toggleTask(task.id); });

    el.querySelector('.task-delete').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteTask(task.id);
    });

    return el;
  }

  function addTask() {
    const text = taskInput.value.trim();
    if (!text) return;
    const priority = document.getElementById('task-priority').value;
    const task = {
      id: nanoid(),
      text,
      priority,
      done: false,
      date: TODAY,
      createdAt: Date.now(),
    };
    State.update(d => d.tasks.push(task));
    taskInput.value = '';
    render();
    Motivation.updateStreak();
  }

  function toggleTask(id) {
    State.update(d => {
      const t = d.tasks.find(t => t.id === id);
      if (t) t.done = !t.done;
    });
    render();
    Motivation.updateStreak();
  }

  function deleteTask(id) {
    State.update(d => { d.tasks = d.tasks.filter(t => t.id !== id); });
    render();
  }

  function clearDone() {
    State.update(d => { d.tasks = d.tasks.filter(t => !(t.date === TODAY && t.done)); });
    render();
    Toast.show('Completed tasks cleared', 'info');
  }

  function renderAgendaPreview(todayTasks) {
    const preview = document.getElementById('agenda-preview');
    if (!preview) return;
    preview.innerHTML = '';

    if (todayTasks.length === 0) {
      preview.innerHTML = '<p class="empty-msg">No tasks for today. Go to <em>Daily Tasks</em> to add some.</p>';
      return;
    }

    todayTasks.slice(0, 5).forEach(task => {
      const el = document.createElement('div');
      el.className = 'agenda-item';
      el.innerHTML = `
        <div class="agenda-check ${task.done ? 'done' : ''}" aria-hidden="true">${task.done ? '✓' : ''}</div>
        <span style="${task.done ? 'text-decoration:line-through;opacity:0.5' : ''}">${escHtml(task.text)}</span>
        <span class="task-priority-dot priority-${task.priority}" style="margin-left:auto"></span>
      `;
      preview.appendChild(el);
    });

    if (todayTasks.length > 5) {
      const more = document.createElement('div');
      more.className = 'agenda-item';
      more.style.justifyContent = 'center';
      more.style.color = 'var(--text-3)';
      more.style.fontSize = '12px';
      more.textContent = `+${todayTasks.length - 5} more tasks`;
      preview.appendChild(more);
    }
  }

  function init() {
    if (dateLabel) {
      dateLabel.textContent = new Date().toLocaleDateString('en-GB', {
        weekday: 'long', day: 'numeric', month: 'long',
      });
    }

    render();

    document.getElementById('add-task-btn').addEventListener('click', addTask);
    taskInput.addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });
    document.getElementById('clear-done-btn').addEventListener('click', clearDone);
  }

  return { init, render, getTasksForToday };
})();

/* ════════════════════════════════════════════
   8. FOCUS MODULE
════════════════════════════════════════════ */
const Focus = (() => {
  const CIRCUMFERENCE = 2 * Math.PI * 88;
  const display   = document.getElementById('timer-display');
  const modeLabel = document.getElementById('timer-mode');
  const startBtn  = document.getElementById('timer-start');
  const resetBtn  = document.getElementById('timer-reset');
  const ring      = document.getElementById('ring-progress');
  const chips     = document.querySelectorAll('.session-chip');

  let totalSeconds = 25 * 60;
  let remaining    = totalSeconds;
  let running      = false;
  let interval     = null;
  let selectedMins = 25;
  let sessionMode  = 'Focus';

  const MODES = { 25: 'Focus', 5: 'Short Break', 15: 'Long Break', 50: 'Deep Focus' };
  const FOCUS_TIPS = [
    '"Lock in. Every minute of deep work compounds."',
    '"The secret of getting ahead is getting started." — Twain',
    '"Done is better than perfect. Start now."',
    '"Focus is a muscle. Train it daily."',
    '"One session at a time. You\'ve got this."',
    '"Eliminate distractions. This hour is yours."',
    '"Success is the sum of small efforts repeated."',
    '"Work while they sleep. Revise while they rest."',
  ];

  function formatTime(s) {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  function updateRing() {
    const offset = CIRCUMFERENCE * (1 - remaining / totalSeconds);
    ring.style.strokeDashoffset = offset;
  }

  function updateDisplay() {
    display.textContent = formatTime(remaining);
    updateRing();
  }

  function start() {
    if (running) {
      // Pause
      running = false;
      clearInterval(interval);
      startBtn.textContent = '▶ Resume';
      return;
    }
    running = true;
    startBtn.textContent = '⏸ Pause';
    interval = setInterval(tick, 1000);
  }

  function tick() {
    remaining--;
    updateDisplay();
    if (remaining <= 0) {
      complete();
    }
  }

  function complete() {
    clearInterval(interval);
    running = false;
    startBtn.textContent = '▶ Start';

    if (sessionMode === 'Focus' || sessionMode === 'Deep Focus') {
      const mins = selectedMins;
      State.update(d => {
        const today = new Date().toDateString();
        if (d.lastFocusDate !== today) {
          d.sessionsToday = 0;
          d.totalFocusMinutes = 0;
        }
        d.sessionsToday = (d.sessionsToday || 0) + 1;
        d.totalFocusMinutes = (d.totalFocusMinutes || 0) + mins;
        d.lastFocusDate = today;
      });

      Toast.show(`Session complete! +${mins} mins focused 🎯`, 'success');
      updateSessionStats();
    } else {
      Toast.show('Break over! Ready to focus? 💪', 'info');
    }

    // Auto-reset
    remaining = totalSeconds;
    updateDisplay();
  }

  function reset() {
    clearInterval(interval);
    running = false;
    remaining = totalSeconds;
    startBtn.textContent = '▶ Start';
    updateDisplay();
  }

  function selectChip(chip) {
    chips.forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    selectedMins = parseInt(chip.dataset.mins);
    totalSeconds = selectedMins * 60;
    remaining = totalSeconds;
    sessionMode = MODES[selectedMins] || 'Focus';
    modeLabel.textContent = sessionMode;
    clearInterval(interval);
    running = false;
    startBtn.textContent = '▶ Start';
    updateDisplay();
  }

  function updateSessionStats() {
    const today = new Date().toDateString();
    const lastDate = State.get('lastFocusDate');
    if (lastDate !== today) return;

    const sessions = State.get('sessionsToday') || 0;
    const mins     = State.get('totalFocusMinutes') || 0;
    const streak   = State.get('streak') || 0;

    const el = document.getElementById('sessions-today');
    const elMin = document.getElementById('total-focus');
    const elStreak = document.getElementById('focus-streak');

    if (el) el.textContent = sessions;
    if (elMin) elMin.textContent = mins >= 60 ? `${Math.floor(mins/60)}h ${mins%60}m` : `${mins}m`;
    if (elStreak) elStreak.textContent = `${streak} day${streak === 1 ? '' : 's'}`;
    setStatValue('stat-hours', mins >= 60 ? `${Math.floor(mins/60)}h ${mins%60}m` : `${mins}m`,
      Math.min(100, (mins / 180) * 100), 'stat-bar-hours');
  }

  function randomTip() {
    const el = document.getElementById('focus-tip');
    if (el) el.textContent = FOCUS_TIPS[Math.floor(Math.random() * FOCUS_TIPS.length)];
  }

  function init() {
    updateDisplay();
    updateSessionStats();
    randomTip();

    startBtn.addEventListener('click', start);
    resetBtn.addEventListener('click', reset);
    chips.forEach(chip => {
      chip.addEventListener('click', () => selectChip(chip));
    });
  }

  return { init, updateSessionStats };
})();

/* ════════════════════════════════════════════
   9. MOTIVATION MODULE
════════════════════════════════════════════ */
const Motivation = (() => {
  const TIPS = [
    "Revise past papers under timed conditions ✦",
    "Start with your weakest subject today ◈",
    "Active recall beats rereading every time ◎",
    "Rest is part of the revision plan ◰",
    "One concept mastered is progress ⊡",
    "Teach what you've learned — it sticks ◧",
    "Consistent effort > last-minute cramming ◆",
    "Mark your own papers with the mark scheme ✦",
    "Small daily wins build exam confidence ◈",
    "Plan tomorrow's revision before you sleep ◎",
    "Deep focus for 25 min beats hours of distraction ◰",
  ];

  let tipIdx = 0;
  let tipInterval;

  function rotateTip() {
    const el = document.getElementById('motivation-text');
    if (!el) return;
    tipIdx = (tipIdx + Math.floor(Math.random() * TIPS.length - 1) + 1) % TIPS.length;
    el.style.opacity = '0';
    setTimeout(() => {
      el.textContent = TIPS[tipIdx];
      el.style.transition = 'opacity 0.4s ease';
      el.style.opacity = '1';
    }, 300);
  }

  function updateStreak() {
    const today = new Date().toDateString();
    const last  = State.get('lastStreakDate');
    let streak  = State.get('streak') || 0;

    if (last !== today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      if (last === yesterday.toDateString()) {
        streak++;
      } else if (!last) {
        streak = 1;
      } else {
        streak = 1; // reset
      }
      State.update(d => {
        d.streak = streak;
        d.lastStreakDate = today;
      });
    }

    const badge = document.getElementById('streak-count');
    if (badge) badge.textContent = streak;
    Focus.updateSessionStats?.();
  }

  function init() {
    rotateTip();
    tipInterval = setInterval(rotateTip, 12000);
    updateStreak();
  }

  return { init, updateStreak };
})();

/* ════════════════════════════════════════════
   10. MODAL MODULE
════════════════════════════════════════════ */
const Modal = (() => {
  const overlay    = document.getElementById('modal-overlay');
  const addExamBtn = document.getElementById('add-exam-btn');
  const closeBtn   = document.getElementById('modal-close');
  const cancelBtn  = document.getElementById('modal-cancel');
  const saveBtn    = document.getElementById('modal-save');
  const colorPicker = document.getElementById('color-picker');

  let selectedColor = 'teal';

  function open() {
    overlay.hidden = false;
    document.getElementById('exam-name').focus();
    // Set min date to today
    const minDate = new Date().toISOString().split('T')[0];
    document.getElementById('exam-date').min = minDate;
    document.body.style.overflow = 'hidden';
  }

  function close() {
    overlay.hidden = true;
    clearForm();
    document.body.style.overflow = '';
  }

  function clearForm() {
    document.getElementById('exam-name').value  = '';
    document.getElementById('exam-date').value  = '';
    document.getElementById('exam-board').value = '';
    selectedColor = 'teal';
    colorPicker.querySelectorAll('.color-swatch').forEach(s => {
      s.classList.toggle('active', s.dataset.color === 'teal');
    });
  }

  function save() {
    const name  = document.getElementById('exam-name').value.trim();
    const date  = document.getElementById('exam-date').value;
    const board = document.getElementById('exam-board').value.trim();

    if (!name) { Toast.show('Enter an exam name', 'warning'); return; }
    if (!date)  { Toast.show('Pick an exam date', 'warning'); return; }

    const exam = {
      id: nanoid(),
      name,
      date,
      board,
      color: selectedColor,
      createdAt: Date.now(),
    };

    Countdown.addExam(exam);
    Toast.show(`Added: ${name}`, 'success');
    close();
  }

  function init() {
    addExamBtn?.addEventListener('click', open);
    closeBtn?.addEventListener('click', close);
    cancelBtn?.addEventListener('click', close);
    saveBtn?.addEventListener('click', save);

    // Close on overlay click
    overlay?.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });

    // Keyboard close
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !overlay.hidden) close();
    });

    // Color picker
    colorPicker?.querySelectorAll('.color-swatch').forEach(swatch => {
      swatch.addEventListener('click', () => {
        colorPicker.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
        swatch.classList.add('active');
        selectedColor = swatch.dataset.color;
      });
    });

    // Enter key to save
    document.getElementById('exam-board')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') save();
    });
  }

  return { init, open, close };
})();

/* ════════════════════════════════════════════
   11. TOAST MODULE
════════════════════════════════════════════ */
const Toast = (() => {
  const container = document.getElementById('toast-container');

  function show(msg, type = 'info', duration = 3000) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.setAttribute('role', 'status');
    toast.textContent = msg;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-out');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  return { show };
})();

/* ════════════════════════════════════════════
   UTILITIES
════════════════════════════════════════════ */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function nanoid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function setStatValue(statId, displayVal, pct, barId) {
  const el = document.getElementById(statId);
  if (el) el.textContent = displayVal;
  const bar = document.getElementById(barId);
  if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
}

function updateStatTasks(todayTasks) {
  const total = todayTasks.length;
  const done  = todayTasks.filter(t => t.done).length;
  const pct   = total > 0 ? (done / total) * 100 : 0;
  setStatValue('stat-tasks', `${done}/${total}`, pct, 'stat-bar-tasks');
}

/* ════════════════════════════════════════════
   12. INIT — Bootstrap
════════════════════════════════════════════ */
function init() {
  State.load();

  // Mobile sidebar toggle
  const sidebar   = document.getElementById('sidebar');
  const mobileBtn = document.getElementById('mobile-menu-btn');
  mobileBtn?.addEventListener('click', () => {
    const isOpen = sidebar.classList.toggle('open');
    mobileBtn.setAttribute('aria-expanded', isOpen);
  });

  // Initialize all modules
  Theme.init();
  Router.init();
  Countdown.init();
  Planner.init();
  Progress.init();
  Tasks.init();
  Focus.init();
  Motivation.init();
  Modal.init();

  // Expose Tasks.render update stat helper
  window._updateStatTasks = updateStatTasks;
}

// DOMContentLoaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
