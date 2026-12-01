/* Gym Plan — plain JS, no build step. Data: data/plan.json. Storage: localStorage (this device only). */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const KEY = 'gymplan.v1';
  const ROTATION = ['a', 'b', 'c', 'd'];
  let plan = null;

  // ---------- storage ----------
  const blank = () => ({ history: [], last: {}, settings: { sound: true, vibe: true }, active: null });
  let store = blank();
  try { store = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* private mode etc. */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage full or blocked */ } };

  // ---------- helpers ----------
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dayById = (id) => plan.days.find((d) => d.id === id);
  const fmtTime = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const firstNum = (t) => { const m = String(t).match(/\d+/); return m ? Number(m[0]) : ''; };
  const groupOf = (day, i) => {
    const g = day.items[i].group;
    if (!g) return [i];
    return day.items.map((it, j) => (it.group === g ? j : -1)).filter((j) => j >= 0);
  };
  const groupName = (g) => (!g ? '' : g.startsWith('TS') ? 'Tri-set ' + g.slice(2) : 'Superset');
  const lastSession = (dayId) => store.history.find((h) => h.day === dayId);
  const nextDayId = () => {
    const h = store.history.find((s) => ROTATION.includes(s.day));
    return h ? ROTATION[(ROTATION.indexOf(h.day) + 1) % 4] : 'a';
  };

  // ---------- language (form cues + every-session blocks) ----------
  const lang = () => (store.settings.lang === 'ua' ? 'ua' : 'en');
  const T = {
    en: { cues: 'Form cues', avoid: 'Avoid:', guide: 'Step-by-step guide', every: 'Every session',
      warm: 'Warm-up · 8 min', warmL: ['3–4 min SkiErg or assault bike', "World's greatest stretch, cat-cow, band dislocates, glute bridges", '2–3 ramp-up sets on the first exercise'],
      cool: 'Cool-down · 5 min', coolL: ['Stretch the muscles you worked, 20–30 s each', 'A few minutes of slow nasal breathing'],
      rules: 'Maintenance rules', rulesL: ['Keep weights steady; add load only when a set is clearly too easy.', 'Day B is about pace, not load.', 'Day D: tempo 3-1-1 on #1–4 (3 s down, 1 s pause, 1 s up).', 'Feeling flat? Drop to 2 working sets.', 'Avoid jogging the morning before Day A or Day C.'] },
    ua: { cues: 'Техніка виконання', avoid: 'Уникай:', guide: 'Покрокова інструкція (англ.)', every: 'Щоразу',
      warm: 'Розминка · 8 хв', warmL: ['3–4 хв на лижному тренажері або аеробайку', '«Найкраща розтяжка у світі», «кішка-корова», прокрутка гумки через плечі, сідничний місток', '2–3 розминкові підходи в першій вправі'],
      cool: 'Заминка · 5 хв', coolL: ['Розтягни опрацьовані м’язи, по 20–30 с', 'Кілька хвилин спокійного дихання носом'],
      rules: 'Правила підтримки форми', rulesL: ['Ваги стабільні; додавай, лише коли підхід явно легкий.', 'День B — про темп, а не про вагу.', 'День D: темп 3-1-1 у вправах 1–4 (3 с вниз, 1 с пауза, 1 с угору).', 'Почуваєшся млявим? Зменш до 2 робочих підходів.', 'Не бігай зранку перед днем A або днем C.'] },
  };
  const t = (k) => T[lang()][k];
  const langSwitch = () => `<div class="lang" role="group" aria-label="Language of cues"><button type="button" data-lang="en" aria-pressed="${lang() === 'en'}">EN</button><button type="button" data-lang="ua" aria-pressed="${lang() === 'ua'}">UA</button></div>`;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]'); if (!b) return;
    if (store.settings.lang === b.dataset.lang) return;
    store.settings.lang = b.dataset.lang; save();
    const y = window.scrollY; route(true); window.scrollTo(0, y);
  });

  // ---------- dialog (no native confirm in some webviews) ----------
  function ask(text, yesLabel = 'Yes') {
    return new Promise((resolve) => {
      const d = $('#dialog');
      $('#dialog-text').textContent = text;
      $('#dialog-yes').textContent = yesLabel;
      d.hidden = false;
      const done = (v) => { d.hidden = true; $('#dialog-yes').onclick = $('#dialog-no').onclick = null; resolve(v); };
      $('#dialog-yes').onclick = () => done(true);
      $('#dialog-no').onclick = () => done(false);
    });
  }

  // ---------- sound / vibration / wake lock ----------
  let audio = null;
  const unlockAudio = () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; } };
  function beep() {
    if (store.settings.vibe && navigator.vibrate) navigator.vibrate([250, 120, 250]);
    if (!store.settings.sound || !audio) return;
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = i === 2 ? 1175 : 880; o.connect(g); g.connect(audio.destination);
      const s = audio.currentTime + t; g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.3, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.18);
      o.start(s); o.stop(s + 0.2);
    });
  }
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
      if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && store.active && location.hash.startsWith('#/workout')) keepAwake(true); });

  // ---------- rest timer ----------
  // Rest timer: a compact bar pinned to the top. It never blocks the app — browse the next exercise, the list, anything.
  // It doesn't navigate when it ends either: it beeps/vibrates and says "Go", so you stay wherever you are.
  const rest = { end: 0, total: 0, tick: null, next: '', pos: null, doneT: 0 };
  const restBar = $('#rest');
  function startRest(seconds, nextText, nextPos) {
    if (!seconds) return;
    rest.total = seconds; rest.end = Date.now() + seconds * 1000; rest.next = nextText || ''; rest.pos = nextPos ?? null;
    if (store.active) { store.active.rest = { end: rest.end, total: rest.total, next: rest.next, pos: rest.pos }; save(); }
    showRest();
  }
  function showRest() {
    clearTimeout(rest.doneT);
    $('#rest-next').textContent = rest.next;
    restBar.classList.remove('done'); $('#rest-title').textContent = 'Rest';
    restBar.hidden = false; document.body.classList.add('resting');
    clearInterval(rest.tick); rest.tick = setInterval(updateRest, 250); updateRest();
  }
  function updateRest() {
    const left = (rest.end - Date.now()) / 1000;
    $('#rest-time').textContent = fmtTime(Math.max(0, Math.ceil(left)));
    $('#rest-arc').style.transform = `scaleX(${Math.max(0, Math.min(1, left / rest.total))})`;
    if (left <= 0) restDone();
  }
  function clearRestState() { clearInterval(rest.tick); rest.tick = null; if (store.active && store.active.rest) { delete store.active.rest; save(); } }
  function restDone() {
    clearRestState(); beep();
    restBar.classList.add('done'); $('#rest-title').textContent = 'Go!'; $('#rest-time').textContent = '0:00';
    rest.doneT = setTimeout(hideRest, 6000);
  }
  function hideRest() { clearTimeout(rest.doneT); clearRestState(); restBar.hidden = true; restBar.classList.remove('done'); document.body.classList.remove('resting'); }
  function stopRest() { hideRest(); }
  restBar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rest]'); if (!b) return;
    const v = b.dataset.rest;
    if (v === 'skip' || restBar.classList.contains('done')) return hideRest();
    rest.end = Math.max(Date.now() + 1000, rest.end + Number(v) * 1000); rest.total = Math.max(rest.total + Number(v), 1);
    if (store.active && store.active.rest) { store.active.rest.end = rest.end; store.active.rest.total = rest.total; save(); }
    updateRest();
  });
  // tapping "Next: …" jumps back to the exercise you're resting for, wherever you browsed meanwhile
  $('#rest-next').addEventListener('click', (e) => {
    e.preventDefault(); if (!store.active) return;
    if (rest.pos != null) { store.active.pos = rest.pos; save(); }
    if (location.hash === '#/workout') { viewWorkout(); window.scrollTo(0, 0); } else go('#/workout');
  });
  // resume a running rest after a reload / reopening the app
  function resumeRest() {
    const r = store.active && store.active.rest;
    if (r && r.end > Date.now()) { Object.assign(rest, { end: r.end, total: r.total, next: r.next, pos: r.pos ?? null }); showRest(); }
    else if (r) { delete store.active.rest; save(); }
  }

  // ---------- views ----------
  const openSecs = new Set();
  function viewHome() {
    keepAwake(false);
    const nid = nextDayId(), nd = dayById(nid), act = store.active;
    const resume = act ? `<div class="next"><p>Workout in progress</p><h2>${esc(dayById(act.day).title)}</h2><p>${esc(dayById(act.day).style)} · started ${esc(fmtTime((Date.now() - act.started) / 1000))} ago</p><a class="btn" href="#/workout">Resume workout</a></div>` : '';
    const next = act ? '' : `<div class="next"><p>Next up</p><h2>${esc(nd.title)}</h2><p>${esc(nd.style)} · ${nd.items.length} exercises · ~${nd.minutes} min</p><a class="btn" href="#/day/${nid}">Open ${esc(nd.title)}</a></div>`;
    const cards = plan.days.map((d) => {
      const last = lastSession(d.id);
      return `<a class="day-card" href="#/day/${d.id}"><img src="${esc(d.items[0].frames[0].src)}" alt="" loading="lazy"><div><h3>${esc(d.title)}</h3><p>${esc(d.style)}</p><p><span class="badge${d.id === nid ? ' acc' : ''}">${esc(d.week)}</span> ${d.items.length} exercise${d.items.length === 1 ? '' : 's'}${last ? ' · last ' + esc(fmtDate(last.end)) : ''}</p></div></a>`;
    }).join('');
    app.innerHTML = `<div class="wrap">
      <div class="top"><h1>Gym Plan</h1><a class="icon-btn" href="#/history" aria-label="History">⏱</a><a class="icon-btn" href="#/settings" aria-label="Settings">⚙</a></div>
      <p class="sub">2 full-body sessions a week · RPE 7–8, stop with 1–2 reps left.</p>
      ${resume}${next}
      <div class="days">${cards}</div>
      <div class="h-row"><h2 class="section-h">${esc(t('every'))}</h2>${langSwitch()}</div>
      ${[['warm', 'warmL'], ['cool', 'coolL'], ['rules', 'rulesL']].map(([h, l]) => `<details class="card" data-sec="${h}"${openSecs.has(h) ? ' open' : ''}><summary>${esc(t(h))}</summary><ul>${t(l).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('')}
      <p class="foot">Workout history is stored only in this browser on this device.</p>
    </div>`;
    app.querySelectorAll('details[data-sec]').forEach((d) => d.addEventListener('toggle', () => { d.open ? openSecs.add(d.dataset.sec) : openSecs.delete(d.dataset.sec); }));
  }

  function viewDay(id) {
    keepAwake(false);
    const d = dayById(id); if (!d) return go('#/');
    const rows = []; let i = 0;
    while (i < d.items.length) {
      const g = groupOf(d, i);
      const html = g.map((j) => { const it = d.items[j]; return `<a class="ex-row" href="#/day/${d.id}/${j}"><img src="${esc(it.frames[0].src)}" alt="" loading="lazy"><div><b>${esc(it.num)} · ${esc(it.en)}</b><span>${esc(it.sets)} × ${esc(it.target)}${it.rest && !it.group ? ' · rest ' + it.rest + ' s' : ''}</span></div></a>`; }).join('');
      rows.push(g.length > 1 ? `<p class="grp-label">${esc(groupName(d.items[i].group))}${d.id === 'b' ? ' · 3 rounds, rest 90 s after each round' : ' · back-to-back, then rest ' + d.items[g[g.length - 1]].rest + ' s'}</p><div class="grp">${html}</div>` : html);
      i = g[g.length - 1] + 1;
    }
    const busy = store.active && store.active.day !== id;
    app.innerHTML = `<div class="wrap">
      <div class="top"><a class="icon-btn" href="#/" aria-label="Back">←</a><h1>${esc(d.title)}</h1></div>
      <p class="sub">${esc(d.style)} · ${esc(d.week)} · ~${d.minutes} min<br>${esc(d.note)}</p>
      <div class="ex-list">${rows.join('')}</div>
      <div class="sticky-cta"><button class="btn big" id="start">${store.active && store.active.day === id ? 'Resume workout' : 'Start workout'}</button></div>
    </div>`;
    $('#start').onclick = async () => {
      unlockAudio();
      if (busy && !(await ask(`You have an unfinished ${dayById(store.active.day).title} workout. Discard it and start ${d.title}?`, 'Start new'))) return;
      if (!store.active || store.active.day !== id) { store.active = { day: id, started: Date.now(), pos: 0, done: {} }; save(); }
      go('#/workout');
    };
  }

  // Exercise detail (preview, not tracking)
  function viewExercise(id, idx) {
    const d = dayById(id); const it = d && d.items[idx]; if (!it) return go('#/');
    app.innerHTML = `<div class="wrap has-bar">
      <div class="top"><a class="icon-btn" href="#/day/${d.id}" aria-label="Back">←</a><h1>${esc(d.title)}</h1></div>
      ${slider(it)}
      <div class="ex-head"><p class="num">${esc(it.num)}${it.group ? ' · ' + esc(groupName(it.group)) : ''}</p><h2>${esc(it.en)}</h2><p class="ua" lang="uk">${esc(it.ua)}</p></div>
      <div class="target"><strong>${esc(it.sets)} × ${esc(it.target)}</strong><span>${it.rest ? 'rest ' + it.rest + ' s' : ''}</span></div>
      ${cuesBlock(it)}
    </div>
    <nav class="bottom-bar" aria-label="Exercise navigation"><div class="wk-nav">${idx > 0 ? `<a class="btn ghost" href="#/day/${d.id}/${idx - 1}">← Previous</a>` : `<a class="btn ghost" href="#/day/${d.id}">← ${esc(d.title)}</a>`}${idx < d.items.length - 1 ? `<a class="btn" href="#/day/${d.id}/${idx + 1}">Next →</a>` : `<a class="btn" href="#/day/${d.id}">Done ✓</a>`}</div></nav>`;
    wireSlider();
  }

  function cuesBlock(it) {
    const ua = lang() === 'ua' && it.cues_ua;
    return `<div class="cues"><div class="h-row"><h3>${esc(t('cues'))}</h3>${langSwitch()}</div><ol${ua ? ' lang="uk"' : ''}>${(ua ? it.cues_ua : it.cues).map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
      <p class="avoid"${ua ? ' lang="uk"' : ''}><b>${esc(t('avoid'))}</b> ${esc(ua ? it.avoid_ua : it.avoid)}</p>
      <a href="${esc(it.guide)}" target="_blank" rel="noopener">${esc(t('guide'))} — ${esc(it.guideSrc)} ↗</a></div>`;
  }

  function slider(it) {
    const slides = [], dots = [];
    it.frames.forEach((f) => { slides.push(`<div class="slide"><img src="${esc(f.src)}" alt="${esc(it.en)} — ${esc(f.label)} position"><span class="cap">${esc(f.label)}</span></div>`); dots.push(f.label); });
    it.photos.forEach((p) => {
      const src = `https://images.pexels.com/photos/${encodeURIComponent(p.id)}/pexels-photo-${encodeURIComponent(p.id)}.jpeg?auto=compress&cs=tinysrgb&w=900`;
      slides.push(`<div class="slide photo"><img src="${src}" alt="${esc(p.caption)}" loading="lazy" referrerpolicy="no-referrer" data-photo><span class="cap">${esc(p.caption)} · <a href="${esc(p.page)}" target="_blank" rel="noopener">Pexels</a></span></div>`);
      dots.push('Photo');
    });
    const v = it.video;
    slides.push(`<div class="slide video" data-vid="${esc(v.id)}"><button type="button" aria-label="Play demo video by ${esc(v.channel)}"><img src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg" alt="" loading="lazy"><span class="play"></span></button><span class="cap">Video · ${esc(v.channel)}</span></div>`);
    dots.push('Video');
    return `<div class="slider"><div class="slides" tabindex="0" aria-label="Images and video for ${esc(it.en)}">${slides.join('')}</div>
      <button class="sl-arrow l" aria-label="Previous image">‹</button><button class="sl-arrow r" aria-label="Next image">›</button></div>
      <div class="nav-dots">${dots.map((t, i) => `<button data-go="${i}" aria-current="${i === 0}">${esc(t)}</button>`).join('')}</div>`;
  }

  function wireSlider() {
    const track = $('.slides'); if (!track) return;
    const dots = () => [...document.querySelectorAll('.nav-dots button')];
    const slides = () => [...track.children];
    let want = null, wantT = 0;
    const cur = () => (want ? slides().indexOf(want) : Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
    const mark = (c) => dots().forEach((d, i) => { const v = String(i === c); if (d.getAttribute('aria-current') !== v) d.setAttribute('aria-current', v); });
    const settle = () => { clearTimeout(wantT); if (want && Math.abs(track.scrollLeft - want.offsetLeft) > 4) track.scrollLeft = want.offsetLeft; want = null; mark(Math.round(track.scrollLeft / Math.max(1, track.clientWidth))); };
    // while a tapped tab/arrow animates the track, keep the highlight on the target (no flicker through the slides in between)
    track.addEventListener('scroll', () => { if (!want) mark(Math.round(track.scrollLeft / Math.max(1, track.clientWidth))); }, { passive: true });
    track.addEventListener('scrollend', () => { if (want && Math.abs(track.scrollLeft - want.offsetLeft) <= 4) settle(); });
    track.addEventListener('touchstart', () => { if (want) { clearTimeout(wantT); want = null; } }, { passive: true });
    const goTo = (i) => {
      const s = slides()[Math.max(0, Math.min(i, slides().length - 1))]; if (!s) return;
      want = s; mark(slides().indexOf(s));
      track.scrollTo({ left: s.offsetLeft, behavior: 'smooth' });
      clearTimeout(wantT); // a smooth scroll can be cancelled by snap/layout (e.g. an image finishing loading): land it
      wantT = setTimeout(settle, 900);
    };
    $('.sl-arrow.l').onclick = () => goTo(cur() - 1);
    $('.sl-arrow.r').onclick = () => goTo(cur() + 1);
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') goTo(cur() - 1); if (e.key === 'ArrowRight') goTo(cur() + 1); });
    document.querySelector('.nav-dots').onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) goTo(Number(b.dataset.go)); };
    track.querySelectorAll('img[data-photo]').forEach((img) => img.addEventListener('error', () => {
      const slide = img.closest('.slide'); const i = slides().indexOf(slide);
      slide.remove(); const d = dots()[i]; d && d.remove(); dots().forEach((b, j) => { b.dataset.go = j; });
    }));
    const vs = track.querySelector('.slide.video');
    vs.querySelector('button').onclick = () => {
      if (!navigator.onLine) { vs.innerHTML = '<p class="offline">You are offline — the video needs internet. Drawings and photos still work.</p>'; return; }
      vs.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(vs.dataset.vid)}?autoplay=1&rel=0&playsinline=1&modestbranding=1" title="Exercise demo video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    };
  }

  // ---------- workout mode ----------
  function viewWorkout() {
    const a = store.active; if (!a) return go('#/');
    const d = dayById(a.day); const it = d.items[a.pos];
    keepAwake(true);
    const done = a.done[it.key] || [];
    const setNo = Math.min(done.length + 1, it.sets);
    const finished = done.length >= it.sets;
    const totalSets = d.items.reduce((n, x) => n + x.sets, 0);
    const doneSets = d.items.reduce((n, x) => n + Math.min((a.done[x.key] || []).length, x.sets), 0);
    const prev = done[done.length - 1] || store.last[it.key] || {};
    const w = prev.w ?? '', r = prev.r ?? firstNum(it.target);
    const lastTxt = store.last[it.key] ? `Last time: ${store.last[it.key].w ? esc(store.last[it.key].w) + ' kg × ' : ''}${esc(store.last[it.key].r || '—')}${store.last[it.key].w ? '' : ' (no weight)'}` : 'First time logging this one — pick a weight that feels like RPE 7–8.';
    const g = groupOf(d, a.pos);
    const flow = g.length > 1 ? `${groupName(it.group)}: ${g.map((j) => d.items[j].en).join(' → ')}` : '';
    app.innerHTML = `<div class="wrap has-bar">
      <div class="wk-top"><button class="icon-btn" id="end" aria-label="End workout">✕</button>
        <div class="meta"><b>${esc(d.title)} · ${a.pos + 1}/${d.items.length}</b><span id="elapsed">${fmtTime((Date.now() - a.started) / 1000)}</span> elapsed</div>
        <a class="icon-btn" href="#/workout/list" aria-label="All exercises">☰</a></div>
      <div class="progress"><i style="width:${Math.round((doneSets / totalSets) * 100)}%"></i></div>
      ${slider(it)}
      <div class="ex-head"><p class="num">${esc(it.num)}${it.group ? ' · ' + esc(groupName(it.group)) : ''}</p><h2>${esc(it.en)}</h2><p class="ua" lang="uk">${esc(it.ua)}</p></div>
      <div class="target"><strong>${finished ? 'All sets done' : (it.group && d.id === 'b' ? 'Round ' : 'Set ') + setNo + ' of ' + it.sets}</strong><span>target ${esc(it.target)}</span></div>
      <div class="sets">${Array.from({ length: it.sets }, (_, i) => { const s = done[i]; return `<span class="set-chip ${s ? 'done' : i === done.length ? 'cur' : ''}">${s ? esc((s.w || '—') + ' × ' + (s.r || '—')) : (it.group && d.id === 'b' ? 'Round ' : 'Set ') + (i + 1)}</span>`; }).join('')}</div>
      <div class="log">
        <div class="field"><label for="w">Weight, kg</label><div class="stepper"><button data-step="w:-2.5" aria-label="Less weight">−</button><input id="w" inputmode="decimal" value="${esc(w)}" placeholder="—"><button data-step="w:2.5" aria-label="More weight">+</button></div></div>
        <div class="field"><label for="r">Reps / time</label><div class="stepper"><button data-step="r:-1" aria-label="Fewer reps">−</button><input id="r" inputmode="numeric" value="${esc(r)}" placeholder="—"><button data-step="r:1" aria-label="More reps">+</button></div></div>
      </div>
      <p class="last">${lastTxt}</p>
      <button class="btn big ${finished ? 'ghost' : 'ok'}" id="setdone">${finished ? 'Next exercise →' : '✓ Set done'}</button>
      ${flow ? `<p class="flow">${esc(flow)}</p>` : ''}
      ${cuesBlock(it)}
    </div>
    <nav class="bottom-bar" aria-label="Exercise navigation"><div class="wk-nav"><button class="btn ghost" id="prev" ${a.pos === 0 ? 'disabled' : ''}>← Previous</button><button class="btn ghost" id="next">${a.pos === d.items.length - 1 ? 'Finish workout' : 'Next →'}</button></div></nav>`;
    wireSlider();
    clearInterval(viewWorkout.t); viewWorkout.t = setInterval(() => { const el = $('#elapsed'); if (el && store.active) el.textContent = fmtTime((Date.now() - store.active.started) / 1000); else clearInterval(viewWorkout.t); }, 1000);
    app.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => {
      const [f, s] = b.dataset.step.split(':'); const inp = $('#' + f);
      const v = parseFloat(String(inp.value).replace(',', '.')) || 0; inp.value = String(Math.max(0, Math.round((v + Number(s)) * 10) / 10));
    });
    $('#setdone').onclick = () => { unlockAudio(); finished ? advance(a.pos + 1) : logSet(); };
    $('#prev').onclick = () => { a.pos = Math.max(0, a.pos - 1); save(); viewWorkout(); window.scrollTo(0, 0); };
    $('#next').onclick = () => advance(a.pos + 1);
    $('#end').onclick = endWorkout;
  }

  function logSet() {
    hideRest(); // logging a set means the rest is over (even if cut short)
    const a = store.active, d = dayById(a.day), it = d.items[a.pos];
    const w = $('#w').value.trim().replace(',', '.'), r = $('#r').value.trim();
    (a.done[it.key] = a.done[it.key] || []).push({ w, r, t: Date.now() });
    store.last[it.key] = { w, r };
    save();
    const g = groupOf(d, a.pos), gi = g.indexOf(a.pos), doneCount = a.done[it.key].length;
    if (g.length > 1 && gi < g.length - 1) { a.pos = g[gi + 1]; save(); viewWorkout(); window.scrollTo(0, 0); return; } // superset: straight to partner
    const lastIdx = g[g.length - 1], roundDone = doneCount >= it.sets;
    const nextPos = roundDone ? lastIdx + 1 : g[0];
    if (roundDone && nextPos >= d.items.length) { viewWorkout(); return finishWorkout(); }
    const nx = d.items[nextPos];
    const nextSet = Math.min((a.done[nx.key] || []).length + 1, nx.sets);
    a.pos = nextPos; save();
    startRest(it.rest, `Next: ${nx.en} — set ${nextSet} of ${nx.sets}`, nextPos);
    viewWorkout(); window.scrollTo(0, 0);
  }

  function advance(pos) {
    const a = store.active, d = dayById(a.day);
    if (pos >= d.items.length) return finishWorkout();
    a.pos = pos; save(); viewWorkout(); window.scrollTo(0, 0);
  }

  async function endWorkout() {
    const a = store.active; const n = Object.values(a.done).reduce((x, s) => x + s.length, 0);
    if (!n) { if (await ask('End this workout? Nothing has been logged yet.', 'End')) { store.active = null; save(); go('#/'); } return; }
    if (await ask(`End the workout and save the ${n} sets you logged?`, 'Save & end')) finishWorkout();
  }

  function finishWorkout() {
    const a = store.active; if (!a) return go('#/');
    const d = dayById(a.day);
    const sets = d.items.filter((x) => a.done[x.key] && a.done[x.key].length).map((x) => ({ key: x.key, en: x.en, sets: a.done[x.key].map((s) => ({ w: s.w, r: s.r })) }));
    const session = { day: a.day, title: d.title, start: a.started, end: Date.now(), exercises: sets };
    if (sets.length) store.history.unshift(session);
    store.history = store.history.slice(0, 200);
    store.active = null; save(); keepAwake(false);
    hideRest();
    go('#/done');
  }

  function stats(s) {
    let sets = 0, vol = 0;
    s.exercises.forEach((e) => e.sets.forEach((x) => { sets++; const w = parseFloat(x.w), r = parseFloat(x.r); if (w > 0 && r > 0) vol += w * r; }));
    return { sets, vol: Math.round(vol), mins: Math.round((s.end - s.start) / 60000) };
  }

  function viewDone() {
    const s = store.history[0];
    if (!s) return go('#/');
    const st = stats(s);
    app.innerHTML = `<div class="wrap"><div class="top"><h1>Nice work 💪</h1></div>
      <p class="sub">${esc(s.title)} · ${esc(fmtDate(s.end))}. Next up: ${esc(dayById(nextDayId()).title)}.</p>
      <div class="stat-row"><div class="stat"><b>${st.mins}</b><span>minutes</span></div><div class="stat"><b>${st.sets}</b><span>sets</span></div><div class="stat"><b>${st.vol.toLocaleString()}</b><span>kg volume</span></div></div>
      <p class="sub">Now the 5-minute cool-down: stretch what you worked, then slow breathing.</p>
      <a class="btn big" href="#/">Done</a> <p></p><a class="btn ghost big" href="#/history">See history</a></div>`;
  }

  function viewHistory() {
    keepAwake(false);
    const items = store.history.map((s) => {
      const st = stats(s);
      const rows = s.exercises.map((e) => `<tr><td>${esc(e.en)}</td><td>${e.sets.map((x) => esc((x.w || '—') + '×' + (x.r || '—'))).join(', ')}</td></tr>`).join('');
      return `<details class="card hist-item"><summary><span>${esc(s.title)} · ${esc(fmtDate(s.end))}</span><span class="badge">${st.sets} sets · ${st.mins} min</span></summary><table>${rows}</table></details>`;
    }).join('');
    app.innerHTML = `<div class="wrap"><div class="top"><a class="icon-btn" href="#/" aria-label="Back">←</a><h1>History</h1></div>
      ${items || '<p class="empty">No workouts yet. Your finished sessions show up here.</p>'}
      <p class="foot">Stored in this browser only. Clearing site data erases it.</p></div>`;
  }

  function viewSettings() {
    const s = store.settings;
    app.innerHTML = `<div class="wrap"><div class="top"><a class="icon-btn" href="#/" aria-label="Back">←</a><h1>Settings</h1></div>
      <div class="cues"><label class="toggle-row">Beep when rest ends <input type="checkbox" id="snd" ${s.sound ? 'checked' : ''}></label>
      <label class="toggle-row">Vibrate when rest ends <input type="checkbox" id="vib" ${s.vibe ? 'checked' : ''}></label></div>
      <h2 class="section-h">Install on your phone</h2>
      <p class="sub">iPhone: Safari → Share → Add to Home Screen. Android: Chrome menu → Install app. It then opens full-screen and works offline (videos need internet).</p>
      <h2 class="section-h">Data</h2>
      <button class="btn danger" id="wipe">Erase all history on this device</button>
      <p class="foot">Photos: Pexels (free licence). Videos: embedded from YouTube; credit to each channel. Drawings made for this plan.</p></div>`;
    $('#snd').onchange = (e) => { s.sound = e.target.checked; save(); if (s.sound) { unlockAudio(); beep(); } };
    $('#vib').onchange = (e) => { s.vibe = e.target.checked; save(); };
    $('#wipe').onclick = async () => { if (await ask('Erase all workout history and saved weights on this device?', 'Erase')) { const keep = store.settings; store = blank(); store.settings = keep; save(); go('#/'); } };
  }

  function viewWorkoutList() {
    const a = store.active; if (!a) return go('#/');
    const d = dayById(a.day);
    app.innerHTML = `<div class="wrap"><div class="top"><a class="icon-btn" href="#/workout" aria-label="Back">←</a><h1>${esc(d.title)}</h1></div>
      <div class="ex-list">${d.items.map((it, j) => { const n = (a.done[it.key] || []).length; return `<button class="ex-row" data-j="${j}"><img src="${esc(it.frames[0].src)}" alt=""><div><b>${esc(it.num)} · ${esc(it.en)}</b><span>${n}/${it.sets} sets done${j === a.pos ? ' · current' : ''}</span></div></button>`; }).join('')}</div></div>`;
    app.querySelectorAll('[data-j]').forEach((b) => b.onclick = () => { a.pos = Number(b.dataset.j); save(); go('#/workout'); });
  }

  // ---------- router ----------
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  let lastHash = '';
  function route(keepScroll) {
    const h = location.hash || '#/';
    const p = h.replace(/^#\/?/, '').split('/');
    if (p[0] !== 'workout') clearInterval(viewWorkout.t);
    if (p[0] === 'day' && p[2] !== undefined) viewExercise(p[1], Number(p[2]));
    else if (p[0] === 'day') viewDay(p[1]);
    else if (p[0] === 'workout' && p[1] === 'list') viewWorkoutList();
    else if (p[0] === 'workout') viewWorkout();
    else if (p[0] === 'done') viewDone();
    else if (p[0] === 'history') viewHistory();
    else if (p[0] === 'settings') viewSettings();
    else viewHome();
    // a new screen starts at the top; re-rendering the same screen keeps its position
    if (!keepScroll && h !== lastHash) window.scrollTo(0, 0);
    lastHash = h;
  }
  window.addEventListener('hashchange', () => route());

  fetch('data/plan.json').then((r) => r.json()).then((d) => { plan = d; route(); resumeRest(); })
    .catch(() => { app.innerHTML = '<div class="wrap"><p class="empty">Could not load the plan. Check your connection and reload.</p></div>'; });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
