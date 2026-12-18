'use strict';
/* Sereno — gestor de tareas personal. Todo el estado vive en localStorage
   (y, dentro de la app iOS, también en un archivo nativo como respaldo). */
(() => {
  // ================= Utilidades =================
  const STORE_KEY = 'sereno.v1';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.sereno;
  const post = msg => { try { if (native) native.postMessage(msg); } catch (e) { /* sin puente nativo */ } };
  const mq = window.matchMedia('(max-width: 760px)');
  const isMobile = () => mq.matches;

  // ---- Fechas (claves locales 'AAAA-MM-DD') ----
  const pad = n => String(n).padStart(2, '0');
  const toKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayKey = () => toKey(new Date());
  const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return toKey(d); };
  const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5);
  const DOW = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const MON = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function fmtDate(k) {
    const d = daysBetween(todayKey(), k);
    if (d === 0) return 'Hoy';
    if (d === 1) return 'Mañana';
    if (d === -1) return 'Ayer';
    const dt = fromKey(k);
    if (d > 1 && d < 7) return cap(DOW[dt.getDay()]);
    const s = `${dt.getDate()} ${MON[dt.getMonth()].slice(0, 3)}`;
    return dt.getFullYear() !== new Date().getFullYear() ? `${s} ${dt.getFullYear()}` : s;
  }
  function fmtLong(k) {
    const d = daysBetween(todayKey(), k);
    const dt = fromKey(k);
    const base = `${DOW[dt.getDay()]}, ${dt.getDate()} de ${MON[dt.getMonth()]}` + (dt.getFullYear() !== new Date().getFullYear() ? ` de ${dt.getFullYear()}` : '');
    if (d === 0) return 'Hoy';
    if (d === 1) return 'Mañana, ' + base;
    if (d === -1) return 'Ayer, ' + base;
    return cap(base);
  }

  const REPEATS = [['', 'No se repite'], ['day', 'Cada día'], ['weekday', 'Días laborables'], ['week', 'Cada semana'], ['2week', 'Cada 2 semanas'], ['month', 'Cada mes'], ['year', 'Cada año']];
  function nextDate(k, rep) {
    const d = fromKey(k);
    switch (rep) {
      case 'day': d.setDate(d.getDate() + 1); break;
      case 'weekday': do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6); break;
      case 'week': d.setDate(d.getDate() + 7); break;
      case '2week': d.setDate(d.getDate() + 14); break;
      case 'month': {
        const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1);
        d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); break;
      }
      case 'year': d.setFullYear(d.getFullYear() + 1); break;
      default: d.setDate(d.getDate() + 1);
    }
    return toKey(d);
  }

  // ================= Iconos (SVG propios) =================
  const I = {
    inbox: '<path d="M4 13h4l1.5 2.5h5L16 13h4"/><path d="M6.5 5h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5z"/>',
    today: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
    upcoming: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    anytime: '<path d="M12 4 3 8.5l9 4.5 9-4.5z"/><path d="m3 12.5 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5" opacity=".55"/>',
    someday: '<path d="M4 9h16v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M3 4.5h18V9H3zM10 13h4"/>',
    moon: '<path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5z"/>',
    logbook: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5"/>',
    area: '<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="m4 7 8 4 8-4M12 11v10"/>',
    tag: '<path d="M3.5 12.5v-8a1 1 0 0 1 1-1h8l8 8-9 9z"/><circle cx="8" cy="8" r="1.4"/>',
    flag: '<path d="M5.5 21V4M5.5 4h11l-2 4 2 4h-11"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h12m0 0-3-3m3 3-3 3M20 13v2a3 3 0 0 1-3 3H5m0 0 3 3m-3-3 3-3"/>',
    note: '<path d="M6 4h9l4 4v12H6z"/><path d="M9 12h7M9 16h5"/>',
    list: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    more: '<circle cx="6" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    back: '<path d="m15 5-7 7 7 7"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    project: '<circle cx="12" cy="12" r="8"/>',
    heading: '<path d="M5 6h14M5 12h9M5 18h11"/>',
    move: '<path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/>',
    check: '<path d="m5.5 12.5 4 4L18.5 7.5"/>',
    dup: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    select: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><path d="m14.5 17 1.8 1.8 3.2-3.6"/>',
    restore: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    req: '<path d="M12 3.5 20.5 12 12 20.5 3.5 12z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    map: '<circle cx="12" cy="12" r="2.6"/><circle cx="4.5" cy="6" r="1.9"/><circle cx="19.5" cy="6" r="1.9"/><circle cx="4.5" cy="18" r="1.9"/><circle cx="19.5" cy="18" r="1.9"/><path d="M9.9 10.7 6.1 7.3M14.1 10.7l3.8-3.4M9.9 13.3l-3.8 3.4M14.1 13.3l3.8 3.4"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.4"/><circle cx="12" cy="16.8" r=".7" fill="currentColor"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.2-1.6-1.2-2.8 0-1 .8-1.7 1.8-1.7h2.2a3.9 3.9 0 0 0 3.9-3.9C20.5 6.5 16.7 3.5 12 3.5z"/><circle cx="7.8" cy="11" r="1" fill="currentColor"/><circle cx="10" cy="7.4" r="1" fill="currentColor"/><circle cx="14.5" cy="7.4" r="1" fill="currentColor"/>',
    minus: '<path d="M5 12h14"/>',
    fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    list2: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/>',
    share: '<path d="M12 15V3.5M8 7.5l4-4 4 4"/><path d="M7 10.5H6a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1"/>',
    users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.8c1.8.6 3.1 2.2 3.5 4.7"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.6 1.6 3.7 3.7 0 0 1-.5 7.4z"/>',
    user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>',
  };
  const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;

  function pie(p, cls = '') {
    const { done, total } = projectProgress(p);
    return pieSVG(p.status === 'done' ? 1 : total ? done / total : 0, cls, projColor(p));
  }
  function pieSVG(frac, cls = '', color = '') {
    return `<svg class="pie ${cls}" ${color ? `style="color:${color}"` : ''} viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="9" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="6" stroke-dasharray="${(frac * 18.85).toFixed(2)} 18.85" transform="rotate(-90 9 9)"/></svg>`;
  }

  // ================= Datos =================
  function blank() {
    return { version: 1, tasks: [], projects: [], areas: [], headings: [], tags: [], shared: [], settings: { theme: 'auto', evening: true, badge: true } };
  }
  function newTaskObj() {
    return { id: uid(), title: '', notes: '', start: 'inbox', when: null, evening: false, deadline: null, reminder: null, reminded: false, repeat: null, tags: [], checklist: [], projectId: null, areaId: null, headingId: null, status: 'open', completedAt: null, createdAt: Date.now(), order: Date.now(), trashed: false, spawnedId: null, kind: 'task', requires: [] };
  }
  function newProjectObj(extra) {
    return Object.assign({ id: uid(), title: '', notes: '', color: '', emoji: '', areaId: null, start: 'anytime', when: null, evening: false, deadline: null, tags: [], status: 'open', completedAt: null, createdAt: Date.now(), order: Date.now(), trashed: false }, extra);
  }
  function normalize(t) {
    if (!Array.isArray(t.tags)) t.tags = [];
    if (!Array.isArray(t.checklist)) t.checklist = [];
    if (!['task', 'goal', 'req'].includes(t.kind)) t.kind = 'task';
    if (!Array.isArray(t.requires)) t.requires = [];
    t.checklist.forEach(c => { if (!c.id) c.id = uid(); c.done = !!c.done; c.title = c.title || ''; });
    if (t.projectId) t.areaId = null;
    if (!t.projectId) t.headingId = null;
    if (t.start === 'inbox' && (t.projectId || t.areaId || t.when)) t.start = 'anytime';
    if (t.start === 'someday' && t.when) t.start = 'anytime';
    if (!t.when) t.evening = false;
  }

  function seed() {
    const d = blank(); const tk = todayKey(); let o = Date.now();
    const tag = title => { const g = { id: uid(), title }; d.tags.push(g); return g.id; };
    const tErr = tag('Recados'), tImp = tag('Importante'), tCasa = tag('Casa');
    const personal = { id: uid(), title: 'Personal', order: o++, tags: [], color: 'verde' };
    const trabajo = { id: uid(), title: 'Trabajo', order: o++, tags: [], color: 'violeta' };
    d.areas.push(personal, trabajo);
    const guia = newProjectObj({ title: 'Conoce Sereno', emoji: '👋', color: 'indigo', notes: 'Un recorrido rápido por todo lo que puedes hacer. Completa estas tareas a medida que las pruebes.', areaId: personal.id, order: o++ });
    const web = newProjectObj({ title: 'Lanzamiento de la web', emoji: '🚀', color: 'azul', areaId: trabajo.id, deadline: addDays(tk, 12), order: o++ });
    const viaje = newProjectObj({ title: 'Viaje a Lisboa', emoji: '✈️', color: 'naranja', areaId: personal.id, start: 'someday', order: o++ });
    d.projects.push(guia, web, viaje);
    const h1 = { id: uid(), projectId: guia.id, title: 'Lo básico', order: o++ };
    const h2 = { id: uid(), projectId: guia.id, title: 'Organízate', order: o++ };
    d.headings.push(h1, h2);
    const task = (title, extra = {}) => { const t = Object.assign(newTaskObj(), { title, order: o++ }, extra); normalize(t); d.tasks.push(t); return t; };
    task('Toca el círculo para completar una tarea', { projectId: guia.id, headingId: h1.id });
    task('Toca una tarea para abrirla', {
      projectId: guia.id, headingId: h1.id,
      notes: 'Dentro de cada tarea puedes escribir notas, añadir una lista de comprobación, etiquetas, una fecha límite, un recordatorio o hacer que se repita.',
      checklist: [{ title: 'Escribe una nota', done: true }, { title: 'Añade un elemento a la lista', done: false }, { title: 'Ponle una fecha límite', done: false }],
    });
    task('Mantén pulsada una tarea y arrástrala para reordenarla', { projectId: guia.id, headingId: h1.id });
    task('Pulsa el botón + para crear tareas nuevas', { projectId: guia.id, headingId: h1.id });
    task('Planifica con Hoy, Próximo y Algún día', {
      projectId: guia.id, headingId: h2.id,
      notes: 'Hoy muestra lo que toca hoy (y lo que dejas para esta noche). Próximo es tu calendario. Cuando sea reúne todo lo que puedes hacer en cualquier momento, y Algún día guarda las ideas para más adelante.',
    });
    task('Agrupa tus proyectos en áreas como Personal o Trabajo', { projectId: guia.id, headingId: h2.id });
    task('Usa la lupa para encontrar cualquier cosa', { projectId: guia.id, headingId: h2.id });
    task('Selecciona varias tareas a la vez desde el menú ···', { projectId: guia.id, headingId: h2.id });
    task('Llamar al dentista');
    task('Idea: aprender a hacer pan de masa madre');
    task('Comprar fruta y café', { when: tk, tags: [tErr] });
    task('Revisar el correo pendiente', { when: tk, areaId: trabajo.id });
    task('Leer 20 páginas', { when: tk, evening: true, repeat: 'day', areaId: personal.id });
    task('Pagar el alquiler', { when: addDays(tk, 3), tags: [tImp], areaId: personal.id, repeat: 'month', reminder: '09:00' });
    task('Abre el mapa mental de un proyecto', { projectId: guia.id, headingId: h2.id, notes: 'Pulsa «Mapa» arriba a la derecha del proyecto para ver sus objetivos, requisitos y tareas como un mapa.' });
    task('Tener la web publicada antes de fin de mes', { projectId: web.id, kind: 'goal' });
    task('Conseguir 100 suscriptores en el primer mes', { projectId: web.id, kind: 'goal' });
    const dominio = task('Dominio comprado', { projectId: web.id, kind: 'req', status: 'done', completedAt: Date.now() - 2 * 864e5 });
    const textosOk = task('Textos aprobados por el equipo', { projectId: web.id, kind: 'req' });
    task('Revisión de diseño con el equipo', { when: addDays(tk, 1), projectId: web.id, reminder: '10:30' });
    const textos = task('Preparar los textos de la portada', { projectId: web.id, deadline: addDays(tk, 5) });
    task('Elegir proveedor de hosting', { projectId: web.id, status: 'done', completedAt: Date.now() - 864e5 });
    task('Publicar la web', { projectId: web.id, requires: [textos.id, textosOk.id, dominio.id] });
    task('Conocer Lisboa en 5 días', { projectId: viaje.id, kind: 'goal' });
    task('Pasaporte en vigor', { projectId: viaje.id, kind: 'req' });
    task('Presupuesto de 800 €', { projectId: viaje.id, kind: 'req' });
    task('Regar las plantas', { areaId: personal.id, tags: [tCasa], repeat: 'week', when: addDays(tk, 2) });
    task('Buscar vuelos', { projectId: viaje.id });
    task('Reservar alojamiento', { projectId: viaje.id });
    task('Aprender a tocar el ukelele', { start: 'someday', areaId: personal.id });
    return d;
  }

  function sanitize(data) {
    const b = blank();
    for (const k of Object.keys(b)) if (!Array.isArray(data[k]) && k !== 'settings' && k !== 'version') data[k] = [];
    data.settings = Object.assign(b.settings, data.settings || {});
    data.tasks.forEach(t => { Object.assign(t, Object.assign(newTaskObj(), t)); normalize(t); });
    data.projects.forEach(p => { if (!Array.isArray(p.tags)) p.tags = []; p.color = p.color || ''; p.emoji = p.emoji || ''; });
    data.areas.forEach(a => { if (!Array.isArray(a.tags)) a.tags = []; a.color = a.color || ''; });
    return data;
  }
  function load() {
    let data = null;
    try { const raw = localStorage.getItem(STORE_KEY); if (raw) data = JSON.parse(raw); } catch (e) { data = null; }
    if ((!data || !Array.isArray(data.tasks)) && window.__SERENO_NATIVE__ && Array.isArray(window.__SERENO_NATIVE__.tasks)) data = window.__SERENO_NATIVE__;
    if (!data || !Array.isArray(data.tasks)) data = seed();
    return sanitize(data);
  }

  let db = load();
  const ui = { tagFilter: null, selected: new Set(), selecting: false, showDone: false, mapToggled: new Set(), mapShowDone: true, qaText: '', qaFocus: false };
  const modals = [];
  let saveTimer;
  function save(clean) {
    if (clean !== true) db.dirty = true;
    const json = JSON.stringify(db);
    try { localStorage.setItem(STORE_KEY, json); } catch (e) { /* almacenamiento lleno o bloqueado */ }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { post({ type: 'save', json }); syncDevice(); if (db.dirty) cloudSoon(); }, 400);
  }

  // ---- Deshacer ----
  const undoStack = [];
  function snapshot() { undoStack.push(JSON.stringify(db)); if (undoStack.length > 50) undoStack.shift(); }
  function undo() {
    const s = undoStack.pop();
    if (!s) { toast('No hay nada que deshacer'); return; }
    while (modals.length) modals[modals.length - 1].close(true);
    db = JSON.parse(s); save(); render(); toast('Deshecho');
  }
  function act(label, fn, undoable = true) {
    snapshot(); fn(); save(); render();
    if (label) toast(label, undoable ? { label: 'Deshacer', fn: undo } : null);
  }

  // ================= Consultas =================
  const T = id => db.tasks.find(x => x.id === id);
  const P = id => db.projects.find(x => x.id === id);
  const A = id => db.areas.find(x => x.id === id);
  const H = id => db.headings.find(x => x.id === id);
  const TAG = id => db.tags.find(x => x.id === id);
  const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
  const byToday = (a, b) => (a.todayOrder ?? a.order ?? 0) - (b.todayOrder ?? b.order ?? 0);
  const projOpen = p => !!p && !p.trashed && p.status === 'open';
  const projDeferred = (p, tk = todayKey()) => !!p && (p.start === 'someday' || (!!p.when && p.when > tk));
  function taskActive(t) {
    if (t.status !== 'open' || t.trashed) return false;
    if (t.projectId) { const p = P(t.projectId); if (!projOpen(p)) return false; }
    return true;
  }
  const activeTasks = () => db.tasks.filter(taskActive);
  const sortedAreas = () => [...db.areas].sort(byOrder);
  const looseProjects = () => db.projects.filter(p => projOpen(p) && (!p.areaId || !A(p.areaId))).sort(byOrder);
  const areaProjects = aid => db.projects.filter(p => projOpen(p) && p.areaId === aid).sort(byOrder);
  function taskArea(t) { const p = t.projectId && P(t.projectId); return A(t.areaId || (p && p.areaId)); }
  function parentLabel(t) {
    const p = t.projectId && P(t.projectId);
    if (p) return p.title || 'Nuevo proyecto';
    const a = t.areaId && A(t.areaId);
    return a ? (a.title || 'Nueva área') : '';
  }
  function effTags(t) {
    const s = new Set(t.tags || []);
    const p = t.projectId && P(t.projectId);
    if (p) (p.tags || []).forEach(x => s.add(x));
    const a = taskArea(t);
    if (a) (a.tags || []).forEach(x => s.add(x));
    return s;
  }
  function projectProgress(p) {
    let done = 0, total = 0;
    db.tasks.forEach(t => { if (t.projectId === p.id && !t.trashed && t.status !== 'canceled') { total++; if (t.status === 'done') done++; } });
    return { done, total };
  }
  const projectOpenCount = p => db.tasks.filter(t => t.projectId === p.id && taskActive(t)).length;
  const qInbox = () => activeTasks().filter(t => t.start === 'inbox' && !t.projectId && !t.areaId).sort(byOrder);
  function isToday(t, tk) {
    if (t.when) return t.when <= tk;
    return !!(t.deadline && t.deadline <= tk);
  }
  const todayItems = () => { const tk = todayKey(); return activeTasks().filter(t => isToday(t, tk)); };
  function whenLabel(o) {
    const tk = todayKey();
    if (o.when) return o.when <= tk ? (o.evening ? 'Esta noche' : 'Hoy') : fmtLong(o.when);
    return o.start === 'someday' ? 'Algún día' : 'Sin fecha';
  }
  const PALETTE = [['indigo', '#5b5bd6'], ['azul', '#0d74ce'], ['turquesa', '#12a594'], ['verde', '#30a46c'], ['lima', '#6a9f1f'], ['ambar', '#d99a00'], ['naranja', '#ef6c00'], ['rojo', '#e5484d'], ['rosa', '#d6409f'], ['violeta', '#8e4ec6'], ['marron', '#a18072'], ['gris', '#8b8d98']];
  const PAL = Object.fromEntries(PALETTE);
  const EMOJIS = ['🎯', '🚀', '💼', '🏠', '📚', '💪', '🧘', '✈️', '🎨', '🎵', '💡', '🛒', '💰', '🌱', '🍳', '🎓', '❤️', '⚽', '🔧', '📝', '🐾', '🎁', '👋', '📈'];
  const KINDS = { task: 'Tarea', goal: 'Objetivo', req: 'Requisito' };
  const KIND_ICON = { task: 'check', goal: 'target', req: 'req' };
  function projColor(p) {
    if (!p) return 'var(--c-project)';
    if (PAL[p.color]) return PAL[p.color];
    const a = p.areaId && A(p.areaId);
    return a && PAL[a.color] ? PAL[a.color] : 'var(--c-project)';
  }
  const areaColor = a => (a && PAL[a.color]) || 'var(--c-area)';
  const ptitle = p => (p.emoji ? p.emoji + ' ' : '') + (p.title || 'Nuevo proyecto');
  const isBlocked = t => t.status === 'open' && (t.requires || []).some(id => { const r = T(id); return !!r && r.status === 'open' && !r.trashed; });

  // ================= Mutaciones =================
  function setWhen(o, w) {
    const tk = todayKey();
    o.reminded = false;
    if (w === 'today') { o.when = tk; o.evening = false; o.start = 'anytime'; }
    else if (w === 'evening') { o.when = tk; o.evening = true; o.start = 'anytime'; }
    else if (w === 'tomorrow') { o.when = addDays(tk, 1); o.evening = false; o.start = 'anytime'; }
    else if (w === 'someday') { o.when = null; o.evening = false; o.start = 'someday'; }
    else if (w === 'clear') { o.when = null; o.evening = false; o.start = 'anytime'; }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(w)) { o.when = w; o.evening = false; o.start = 'anytime'; }
  }
  function moveTask(t, dest) {
    if (dest === 'inbox') Object.assign(t, { projectId: null, areaId: null, headingId: null, start: 'inbox', when: null, evening: false });
    else if (dest === 'none') { Object.assign(t, { projectId: null, areaId: null, headingId: null }); if (t.start === 'inbox') t.start = 'anytime'; }
    else if (dest.startsWith('a:')) Object.assign(t, { projectId: null, headingId: null, areaId: dest.slice(2) });
    else if (dest.startsWith('p:')) { const pid = dest.slice(2); if (t.projectId !== pid) t.headingId = null; t.projectId = pid; t.areaId = null; }
    normalize(t);
  }
  const listValue = t => t.projectId ? 'p:' + t.projectId : t.areaId ? 'a:' + t.areaId : t.start === 'inbox' ? 'inbox' : 'none';
  function completeTask(t, status = 'done') {
    t.status = status; t.completedAt = Date.now();
    if (t.repeat && !t.spawnedId) {
      const tk = todayKey();
      const base = t.when || tk;
      let next = nextDate(base, t.repeat);
      while (next <= tk) next = nextDate(next, t.repeat);
      const c = JSON.parse(JSON.stringify(t));
      Object.assign(c, { id: uid(), status: 'open', completedAt: null, when: next, reminded: false, createdAt: Date.now(), spawnedId: null, trashed: false, start: 'anytime' });
      if (t.deadline) c.deadline = addDays(t.deadline, daysBetween(base, next));
      c.checklist = c.checklist.map(x => ({ id: uid(), title: x.title, done: false }));
      t.spawnedId = c.id;
      db.tasks.push(c);
    }
  }
  function reopenTask(t) {
    t.status = 'open'; t.completedAt = null;
    if (t.spawnedId) {
      const c = T(t.spawnedId);
      if (c && c.status === 'open' && !c.trashed) db.tasks.splice(db.tasks.indexOf(c), 1);
      t.spawnedId = null;
    }
  }
  function fixOrphans(t) {
    if (t.projectId && !projOpen(P(t.projectId))) { t.projectId = null; t.headingId = null; }
    if (t.areaId && !A(t.areaId)) t.areaId = null;
    if (!t.projectId && !t.areaId && !t.when && t.start === 'anytime') t.start = 'anytime';
    normalize(t);
  }
  function dupTask(t) {
    const c = JSON.parse(JSON.stringify(t));
    Object.assign(c, { id: uid(), createdAt: Date.now(), order: (t.order || 0) + 0.001, spawnedId: null, status: 'open', completedAt: null, trashed: false });
    if (t.todayOrder != null) c.todayOrder = t.todayOrder + 0.001;
    c.checklist.forEach(x => { x.id = uid(); });
    db.tasks.push(c);
    return c;
  }
  function contextDefaults() {
    const r = route(); const tk = todayKey();
    switch (r.view) {
      case 'today': return { when: tk, start: 'anytime' };
      case 'upcoming': return { when: addDays(tk, 1), start: 'anytime' };
      case 'anytime': return { start: 'anytime' };
      case 'someday': return { start: 'someday' };
      case 'project': return P(r.id) ? { projectId: r.id, start: 'anytime' } : {};
      case 'area': return A(r.id) ? { areaId: r.id, start: 'anytime' } : {};
      case 'tag': return TAG(r.id) ? { tags: [r.id] } : {};
      case 'map': return P(r.id) ? { projectId: r.id, start: 'anytime' } : {};
      default: return {};
    }
  }
  function createTask(extra = {}) {
    snapshot();
    const t = Object.assign(newTaskObj(), extra);
    normalize(t);
    db.tasks.push(t);
    save(); render();
    openTask(t.id, true);
  }
  function createProject(areaId) {
    snapshot();
    const p = newProjectObj({ areaId: areaId || null });
    db.projects.push(p); save();
    location.hash = '#/project/' + p.id;
    setTimeout(() => { const i = $('#main .vh-title'); if (i) i.focus(); }, 60);
  }
  function createArea() {
    snapshot();
    const a = { id: uid(), title: '', order: Date.now(), tags: [] };
    db.areas.push(a); save();
    location.hash = '#/area/' + a.id;
    setTimeout(() => { const i = $('#main .vh-title'); if (i) i.focus(); }, 60);
  }

  // ================= Ruta =================
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [view, id] = h.split('/');
    if (!view) return { view: isMobile() ? 'home' : 'today', id: null };
    return { view, id: id ? decodeURIComponent(id) : null };
  }

  // ================= Vistas =================
  const LISTS = [
    ['inbox', 'Bandeja de entrada', 'inbox'], ['today', 'Hoy', 'today'], ['upcoming', 'Próximo', 'upcoming'],
    ['anytime', 'Cuando sea', 'anytime'], ['someday', 'Algún día', 'someday'], ['logbook', 'Registro', 'logbook'], ['trash', 'Papelera', 'trash'],
    ['map', 'Mapa mental', 'map'],
  ];
  const TAB_VIEWS = ['inbox', 'today', 'upcoming', 'map'];
  const areaLink = a => `<a class="g-link" href="#/area/${a.id}">${icon('area')}<span>${esc(a.title) || 'Nueva área'}</span></a>`;
  const projLink = p => `<a class="g-link" href="#/project/${p.id}">${pie(p)}<span>${esc(ptitle(p))}</span></a>`;
  const segToggle = (mode, id) => `<div class="seg mini"><a href="#/project/${id}" class="${mode === 'list' ? 'on' : ''}">${icon('list2')}<span>Lista</span></a><a href="#/map/${id}" class="${mode === 'map' ? 'on' : ''}">${icon('map')}<span>Mapa</span></a></div>`;

  function buildView(r) {
    const tk = todayKey();
    switch (r.view) {
      case 'inbox': return {
        title: 'Bandeja de entrada', icon: 'inbox', color: 'inbox', ctx: {},
        groups: [{ key: 'inbox', items: qInbox() }],
        empty: 'Tu bandeja está vacía. Apunta aquí cualquier cosa que se te ocurra y organízala después.',
      };
      case 'today': {
        const all = todayItems().sort(byToday);
        const eveOn = db.settings.evening;
        const projs = db.projects.filter(p => projOpen(p) && p.when && p.when <= tk).sort(byOrder);
        const groups = [{ key: 'day', zone: 'today', okey: 'todayOrder', data: 'data-evening="0"', items: all.filter(t => !(eveOn && t.evening)), projects: projs }];
        if (eveOn) groups.push({ key: 'eve', zone: 'today', okey: 'todayOrder', data: 'data-evening="1"', head: `<span class="c-evening">${icon('moon')}</span>Esta noche`, items: all.filter(t => t.evening), keepEmpty: all.some(t => t.evening) });
        return { title: 'Hoy', icon: 'today', color: 'today', ctx: { showParent: true }, groups, sub: todaySub(), empty: 'Nada para hoy. Escribe arriba lo que quieras hacer o disfruta del día.' };
      }
      case 'upcoming': {
        const map = new Map(); const pmap = new Map();
        const add = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
        activeTasks().forEach(t => {
          if (t.when && t.when > tk) add(map, t.when, t);
          else if (!t.when && t.deadline && t.deadline > tk) add(map, t.deadline, t);
        });
        db.projects.filter(p => projOpen(p) && p.when && p.when > tk).forEach(p => add(pmap, p.when, p));
        const groups = [];
        for (let i = 1; i <= 7; i++) {
          const k = addDays(tk, i); const dt = fromKey(k);
          groups.push({
            key: 'd' + k, zone: 'up', data: `data-date="${k}"`, keepEmpty: true,
            head: `<span class="d-num">${dt.getDate()}</span><span class="d-name">${i === 1 ? 'Mañana' : cap(DOW[dt.getDay()])}</span>`, headCls: 'day',
            items: (map.get(k) || []).sort(byOrder), projects: pmap.get(k) || [],
          });
        }
        const later = new Map();
        [...map.keys(), ...pmap.keys()].filter(k => k > addDays(tk, 7)).sort().forEach(k => {
          const mk = k.slice(0, 7);
          if (!later.has(mk)) later.set(mk, { items: [], projects: [] });
          if (map.has(k) && !later.get(mk).seen?.has(k)) later.get(mk).items.push(...map.get(k));
          if (pmap.has(k) && !later.get(mk).seen?.has(k)) later.get(mk).projects.push(...pmap.get(k));
          (later.get(mk).seen = later.get(mk).seen || new Set()).add(k);
        });
        later.forEach((g, mk) => {
          const [y, m] = mk.split('-').map(Number);
          const sortKey = x => x.when || x.deadline || '';
          groups.push({
            key: 'm' + mk, sortable: false, ctx: { showWhen: true },
            head: `${cap(MON[m - 1])}${y !== new Date().getFullYear() ? ' ' + y : ''}`, headCls: 'month',
            items: g.items.sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || byOrder(a, b)), projects: g.projects,
          });
        });
        return { title: 'Próximo', icon: 'upcoming', color: 'upcoming', ctx: { showParent: true }, groups, empty: null };
      }
      case 'anytime': {
        const items = activeTasks().filter(t => t.start === 'anytime' && (!t.when || t.when <= tk) && !projDeferred(t.projectId && P(t.projectId), tk)).sort(byOrder);
        const groups = [{ key: 'loose', items: items.filter(t => !t.projectId && (!t.areaId || !A(t.areaId))) }];
        const projGroup = p => ({ key: 'p' + p.id, head: projLink(p), items: items.filter(t => t.projectId === p.id) });
        looseProjects().filter(p => !projDeferred(p, tk)).forEach(p => groups.push(projGroup(p)));
        sortedAreas().forEach(a => {
          groups.push({ key: 'a' + a.id, head: areaLink(a), headCls: 'area', items: items.filter(t => !t.projectId && t.areaId === a.id) });
          areaProjects(a.id).filter(p => !projDeferred(p, tk)).forEach(p => groups.push(Object.assign(projGroup(p), { headCls: 'sub' })));
        });
        return { title: 'Cuando sea', icon: 'anytime', color: 'anytime', ctx: { showWhen: true }, groups, empty: 'Aquí aparecerá todo lo que puedes hacer en cualquier momento.' };
      }
      case 'someday': {
        const items = activeTasks().filter(t => t.start === 'someday' && !t.when).sort(byOrder);
        const groups = [{ key: 'loose', items: items.filter(t => !t.projectId), projects: db.projects.filter(p => projOpen(p) && p.start === 'someday').sort(byOrder) }];
        db.projects.filter(p => projOpen(p) && p.start !== 'someday').sort(byOrder).forEach(p => {
          const its = items.filter(t => t.projectId === p.id);
          if (its.length) groups.push({ key: 'p' + p.id, head: projLink(p), items: its });
        });
        return { title: 'Algún día', icon: 'someday', color: 'someday', ctx: { showParent: true }, groups, empty: 'Guarda aquí ideas y planes para más adelante.' };
      }
      case 'logbook': {
        const done = [...db.tasks.filter(t => t.status !== 'open' && !t.trashed && !(t.projectId && P(t.projectId) && P(t.projectId).trashed)), ...db.projects.filter(p => p.status !== 'open' && !p.trashed)];
        done.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
        const byDay = new Map();
        done.forEach(x => { const k = toKey(new Date(x.completedAt || Date.now())); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(x); });
        const groups = [...byDay.entries()].map(([k, xs]) => ({
          key: 'l' + k, sortable: false, head: k === tk ? 'Hoy' : k === addDays(tk, -1) ? 'Ayer' : cap(fmtLong(k)),
          items: xs.filter(x => 'checklist' in x), projects: xs.filter(x => !('checklist' in x)),
        }));
        return { title: 'Registro', icon: 'logbook', color: 'logbook', ctx: { showParent: true }, groups, empty: 'Aquí verás todo lo que vayas completando.' };
      }
      case 'trash': {
        const items = db.tasks.filter(t => t.trashed).sort((a, b) => byOrder(b, a));
        const projs = db.projects.filter(p => p.trashed);
        return {
          title: 'Papelera', icon: 'trash', color: 'trash', ctx: { showParent: true },
          actions: items.length || projs.length ? `<button class="btn sm" data-a="emptytrash">Vaciar papelera</button>` : '',
          groups: [{ key: 'trash', sortable: false, items, projects: projs }], empty: 'La papelera está vacía.',
        };
      }
      case 'project': {
        const p = P(r.id); if (!p) return null;
        const tasks = db.tasks.filter(t => t.projectId === p.id && !t.trashed);
        const open = tasks.filter(t => t.status === 'open').sort(byOrder);
        const heads = db.headings.filter(h => h.projectId === p.id).sort(byOrder);
        const hids = new Set(heads.map(h => h.id));
        const groups = [{ key: 'h-', zone: 'proj', data: 'data-heading=""', items: open.filter(t => !t.headingId || !hids.has(t.headingId)) }];
        heads.forEach(h => groups.push({
          key: 'h' + h.id, zone: 'proj', data: `data-heading="${h.id}"`, keepEmpty: true, headCls: 'heading',
          head: `<input class="h-title" data-edit="heading-title" data-hid="${h.id}" value="${esc(h.title)}" placeholder="Encabezado sin título"><button class="icon-btn sm" data-a="hmenu" data-hid="${h.id}" aria-label="Opciones del encabezado">${icon('more')}</button>`,
          items: open.filter(t => t.headingId === h.id),
        }));
        const closed = tasks.filter(t => t.status !== 'open').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
        let footer = '';
        if (closed.length) {
          footer = `<button class="show-done" data-a="showdone">${ui.showDone ? 'Ocultar' : 'Mostrar'} ${closed.length} ${closed.length === 1 ? 'tarea completada' : 'tareas completadas'}</button>`;
          if (ui.showDone) groups.push({ key: 'closed', sortable: false, items: closed, cls: 'closed' });
        }
        const chips = [];
        if (p.when || p.start === 'someday') chips.push(`<button class="chip" data-a="pwhen">${icon(p.start === 'someday' ? 'someday' : 'today')}${esc(whenLabel(p))}</button>`);
        if (p.deadline) chips.push(`<button class="chip" data-a="pdeadline">${deadlineBadge(p.deadline)}</button>`);
        if (p.tags.length) chips.push(`<button class="chip" data-a="ptags">${icon('tag')}${p.tags.map(id => TAG(id)).filter(Boolean).map(g => esc(g.title)).join(', ')}</button>`);
        const a = p.areaId && A(p.areaId);
        const banner = p.trashed ? `<div class="banner">Este proyecto está en la papelera. <button class="btn sm" data-a="prestore">Restaurar</button></div>`
          : p.status !== 'open' ? `<div class="banner">Proyecto ${p.status === 'done' ? 'completado' : 'cancelado'}. <button class="btn sm" data-a="preopen">Reabrir</button></div>` : '';
        const prog = projectProgress(p);
        const pct = prog.total ? Math.round(prog.done / prog.total * 100) : 0;
        const progHTML = `<div class="proj-prog" style="--c:${projColor(p)}"><div class="pbar"><span style="width:${pct}%"></span></div><span>${prog.total ? `${prog.done} de ${prog.total} completadas` : 'Sin tareas todavía'}</span></div>`;
        return {
          title: p.title, editable: 'project', placeholder: 'Nuevo proyecto', iconHTML: p.emoji ? `<span class="vh-emo">${p.emoji}</span>` : pie(p, 'big'), color: 'project',
          crumb: a ? areaLink(a) : '', actions: segToggle('list', p.id) + `<button class="icon-btn ${p.shared ? 'is-shared' : ''}" data-a="share" aria-label="Compartir" title="Compartir">${icon(p.shared ? 'users' : 'share')}</button>`,
          sub: `${banner}${progHTML}<textarea class="vh-notes" data-edit="project-notes" rows="1" placeholder="Notas">${esc(p.notes)}</textarea>${chips.length ? `<div class="chips">${chips.join('')}</div>` : ''}`,
          ctx: { showWhen: true }, groups, footer,
          empty: heads.length ? null : 'Este proyecto aún no tiene tareas. Pulsa + para añadir la primera.',
        };
      }
      case 'area': {
        const a = A(r.id); if (!a) return null;
        const projs = db.projects.filter(p => projOpen(p) && p.areaId === a.id).sort(byOrder);
        const items = activeTasks().filter(t => !t.projectId && t.areaId === a.id).sort(byOrder);
        const tagChips = a.tags.length ? `<div class="chips"><button class="chip" data-a="atags">${icon('tag')}${a.tags.map(id => TAG(id)).filter(Boolean).map(g => esc(g.title)).join(', ')}</button></div>` : '';
        return {
          title: a.title, editable: 'area', placeholder: 'Nueva área', iconHTML: `<span style="color:${areaColor(a)}">${icon('area')}</span>`, color: 'area', sub: tagChips,
          ctx: { showWhen: true },
          groups: [{ key: 'ap', sortable: false, projects: projs, items: [] }, { key: 'at', items, head: projs.length && items.length ? 'Tareas' : '' }],
          empty: 'Esta área está vacía. Añade proyectos o tareas.',
        };
      }
      case 'tag': {
        const g = TAG(r.id); if (!g) return null;
        const items = activeTasks().filter(t => effTags(t).has(g.id)).sort(byOrder);
        return { title: g.title, icon: 'tag', color: 'tag', ctx: { showParent: true, showWhen: true }, groups: [{ key: 'tag', sortable: false, items }], empty: 'No hay tareas con esta etiqueta.', noTagbar: true };
      }
      default: return null;
    }
  }

  // ================= Render =================
  function deadlineBadge(k) {
    const d = daysBetween(todayKey(), k);
    let txt, cls = 'm-dl';
    if (d < 0) { txt = d === -1 ? 'Venció ayer' : `Venció hace ${-d} días`; cls += ' late'; }
    else if (d === 0) { txt = 'Vence hoy'; cls += ' late'; }
    else if (d === 1) { txt = 'Vence mañana'; cls += ' soon'; }
    else if (d <= 14) { txt = `Quedan ${d} días`; if (d <= 3) cls += ' soon'; }
    else txt = 'Vence el ' + fmtDate(k);
    return `<span class="${cls}">${icon('flag')}${txt}</span>`;
  }
  const statusCls = s => s === 'done' ? 'is-done' : s === 'canceled' ? 'is-canceled' : '';

  function rowHTML(t, ctx) {
    const tk = todayKey(); const m = [];
    const blocked = isBlocked(t);
    if (t.kind === 'goal') m.push(`<span class="m-kind goal">${icon('target')}Objetivo</span>`);
    else if (t.kind === 'req') m.push(`<span class="m-kind req">${icon('req')}Requisito</span>`);
    if (blocked) m.push(`<span class="m-kind lock" title="Depende de otras tareas sin completar">${icon('lock')}Bloqueada</span>`);
    if (ctx.showWhen) {
      if (t.when && t.when <= tk) m.push(`<span class="m-when on">${icon(t.evening ? 'moon' : 'today')}${t.evening ? 'Esta noche' : 'Hoy'}</span>`);
      else if (t.when) m.push(`<span class="m-when">${icon('upcoming')}${fmtDate(t.when)}</span>`);
      else if (t.start === 'someday') m.push(`<span class="m-when">${icon('someday')}Algún día</span>`);
    }
    if (ctx.showParent) { const l = parentLabel(t); if (l) m.push(`<span class="m-par">${esc(l)}</span>`); }
    if (t.repeat) m.push(`<span class="m-i" title="Se repite">${icon('repeat')}</span>`);
    if (t.reminder && t.when && t.status === 'open') m.push(`<span class="m-i">${icon('bell')}${esc(t.reminder)}</span>`);
    t.tags.forEach(id => { const g = TAG(id); if (g) m.push(`<span class="m-tag">${esc(g.title)}</span>`); });
    if (t.checklist.length) m.push(`<span class="m-i">${icon('list')}${t.checklist.filter(c => c.done).length}/${t.checklist.length}</span>`);
    if (t.notes && t.notes.trim()) m.push(`<span class="m-i" title="Tiene notas">${icon('note')}</span>`);
    if (t.deadline && t.status === 'open') m.push(deadlineBadge(t.deadline));
    const st = statusCls(t.status);
    return `<div class="row task ${st} ${blocked ? 'blocked' : ''} ${ui.selected.has(t.id) ? 'sel' : ''}" data-id="${t.id}">
      <button class="cb ${st} k-${t.kind}" data-cb aria-label="${t.status === 'open' ? 'Completar' : 'Reabrir'}">${icon(t.status === 'canceled' ? 'close' : 'check')}</button>
      <div class="r-main"><div class="r-title">${t.title ? esc(t.title) : '<span class="ph">Nueva tarea</span>'}</div>${m.length ? `<div class="r-meta">${m.join('')}</div>` : ''}</div>
    </div>`;
  }
  function projRowHTML(p, ctx = {}) {
    const n = p.status === 'open' && !p.trashed ? projectOpenCount(p) : 0;
    const m = [];
    if (ctx.showParent && p.areaId && A(p.areaId)) m.push(`<span class="m-par">${esc(A(p.areaId).title)}</span>`);
    if (ctx.showWhen && p.start === 'someday') m.push(`<span class="m-when">${icon('someday')}Algún día</span>`);
    if (p.deadline && p.status === 'open') m.push(deadlineBadge(p.deadline));
    return `<div class="row prow ${statusCls(p.status)} ${projDeferred(p) ? 'dim' : ''}" data-pid="${p.id}">
      <span class="p-pie">${pie(p)}</span>
      <div class="r-main"><div class="r-title">${p.title ? esc(ptitle(p)) : `${p.emoji || ''}<span class="ph">Nuevo proyecto</span>`}</div>${m.length ? `<div class="r-meta">${m.join('')}</div>` : ''}</div>
      ${n ? `<span class="r-n">${n}</span>` : ''}
    </div>`;
  }
  const filterTags = items => ui.tagFilter ? items.filter(t => effTags(t).has(ui.tagFilter)) : items;

  function groupHTML(g, baseCtx) {
    const ctx = Object.assign({}, baseCtx, g.ctx || {});
    const items = filterTags(g.items || []);
    const projs = ui.tagFilter ? [] : (g.projects || []);
    if (!items.length && !projs.length && !g.keepEmpty && !(g.head && g.headCls === 'heading')) return '';
    return `<section class="group ${g.cls || ''}">
      ${g.head ? `<div class="g-head ${g.headCls || ''}">${g.head}</div>` : ''}
      ${projs.length ? `<div class="g-projects">${projs.map(p => projRowHTML(p, ctx)).join('')}</div>` : ''}
      <div class="g-list" ${g.sortable === false ? '' : 'data-sortable'} data-okey="${g.okey || 'order'}" data-zone="${g.zone || g.key}" ${g.data || ''}>${items.map(t => rowHTML(t, ctx)).join('')}</div>
    </section>`;
  }

  function navHTML() {
    const r = route(); const cur = r.view + (r.id ? '/' + r.id : '');
    const tk = todayKey();
    const inboxN = qInbox().length;
    const tItems = todayItems();
    const urgent = tItems.filter(t => t.deadline && t.deadline <= tk).length;
    const item = (key, name, ic, n, nCls = '') => `<a class="nav-item ${cur === key ? 'active' : ''}" href="#/${key}" data-drop="${key}"><span class="ni-ic c-${ic}">${icon(ic)}</span><span class="ni-name">${name}</span>${n ? `<span class="ni-n ${nCls}">${n}</span>` : ''}</a>`;
    const pItem = p => {
      const n = projectOpenCount(p);
      return `<a class="nav-item proj ${cur === 'project/' + p.id ? 'active' : ''} ${projDeferred(p, tk) ? 'dim' : ''}" href="#/project/${p.id}" data-drop="project:${p.id}"><span class="ni-ic c-project">${pie(p)}</span><span class="ni-name">${esc(ptitle(p))}</span>${n ? `<span class="ni-n">${n}</span>` : ''}</a>`;
    };
    let h = '<nav class="nav">';
    h += `<div class="nav-sec">${item('inbox', 'Bandeja de entrada', 'inbox', inboxN)}</div>`;
    h += `<div class="nav-sec">${item('today', 'Hoy', 'today', tItems.length, urgent ? 'urgent' : '')}${item('upcoming', 'Próximo', 'upcoming')}${item('anytime', 'Cuando sea', 'anytime')}${item('someday', 'Algún día', 'someday')}</div>`;
    h += `<div class="nav-sec">${item('map', 'Mapa mental', 'map')}</div>`;
    h += `<div class="nav-sec">${item('logbook', 'Registro', 'logbook')}${item('trash', 'Papelera', 'trash')}</div>`;
    if (db.shared.length) h += `<div class="nav-sec area"><div class="nav-item area-item nav-label"><span class="ni-ic c-map">${icon('users')}</span><span class="ni-name">Compartidos conmigo</span></div>${db.shared.map(sp => { const st = sharedStats(sp); return `<a class="nav-item proj ${cur === 'shared/' + sp.id ? 'active' : ''}" href="#/shared/${sp.id}"><span class="ni-ic c-project">${(sp.data && sp.data.emoji) || pieSVG(st.total ? st.done / st.total : 0, '', sharedColor(sp))}</span><span class="ni-name">${esc((sp.data && sp.data.title) || sp.title || 'Proyecto')}</span>${st.total - st.done ? `<span class="ni-n">${st.total - st.done}</span>` : ''}</a>`; }).join('')}</div>`;
    const loose = looseProjects();
    if (loose.length) h += `<div class="nav-sec">${loose.map(pItem).join('')}</div>`;
    sortedAreas().forEach(a => {
      h += `<div class="nav-sec area"><a class="nav-item area-item ${cur === 'area/' + a.id ? 'active' : ''}" href="#/area/${a.id}" data-drop="area:${a.id}"><span class="ni-ic" style="color:${areaColor(a)}">${icon('area')}</span><span class="ni-name">${a.title ? esc(a.title) : 'Nueva área'}</span></a>${areaProjects(a.id).map(pItem).join('')}</div>`;
    });
    return h + '</nav>';
  }

  function renderSidebar() {
    const sb = $('#sidebar'); const st = sb.scrollTop;
    sb.innerHTML = `<button class="side-search" data-a="search">${icon('search')}<span>Búsqueda rápida</span><kbd>/</kbd></button>${navHTML()}
      <div class="side-foot"><button class="side-btn" data-a="newlist">${icon('plus')}<span>Nueva lista</span></button><button class="icon-btn" data-a="settings" title="Ajustes" aria-label="Ajustes">${icon('gear')}</button></div>`;
    sb.scrollTop = st;
  }

  function homeHTML() {
    return `<div class="home-top"><h1 class="app-name">Sereno</h1><div class="vh-acts"><button class="icon-btn" data-a="help" aria-label="Guía rápida">${icon('help')}</button><button class="icon-btn" data-a="settings" aria-label="Ajustes">${icon('gear')}</button></div></div>
      <button class="home-search" data-a="search">${icon('search')}<span>Búsqueda rápida</span></button>
      ${navHTML()}
      <div class="home-new"><button class="btn" data-a="newproject">${icon('plus')}Nuevo proyecto</button><button class="btn" data-a="newarea">${icon('plus')}Nueva área</button></div>`;
  }

  function renderMain() {
    const main = $('#main'); const r = route(); const st = main.scrollTop;
    document.body.dataset.view = r.view;
    if (r.view === 'home') { main.innerHTML = `<div class="view home">${homeHTML()}</div>`; main.scrollTop = st; return; }
    if (r.view === 'map') { renderMap(r); return; }
    if (r.view === 'join') { renderJoin(r); return; }
    if (r.view === 'shared') { renderShared(r); return; }
    const v = buildView(r);
    if (!v) { location.replace(isMobile() ? '#/' : '#/today'); return; }
    // Etiquetas presentes en la vista
    const tagIds = new Set();
    if (!v.noTagbar) v.groups.forEach(g => (g.items || []).forEach(t => effTags(t).forEach(id => tagIds.add(id))));
    const tags = [...tagIds].map(TAG).filter(Boolean).sort((a, b) => a.title.localeCompare(b.title));
    if (ui.tagFilter && !tagIds.has(ui.tagFilter)) ui.tagFilter = null;
    const body = v.groups.map(g => groupHTML(g, v.ctx || {})).join('');
    const hasItems = v.groups.some(g => filterTags(g.items || []).length || (!ui.tagFilter && (g.projects || []).length));
    const titleEl = v.editable
      ? `<input class="vh-title" data-edit="${v.editable}-title" value="${esc(v.title)}" placeholder="${v.placeholder}" enterkeyhint="done">`
      : `<h1 class="vh-title">${esc(v.title)}</h1>`;
    main.innerHTML = `<div class="view v-${r.view}">
      <div class="vh-top">
        ${isMobile() ? (TAB_VIEWS.includes(r.view) ? '<span></span>' : `<button class="back" data-a="back">${icon('back')}<span>Listas</span></button>`) : (v.crumb || '<span></span>')}
        <div class="vh-acts">${v.actions || ''}<button class="icon-btn" data-a="search" aria-label="Buscar">${icon('search')}</button><button class="icon-btn" data-a="menu" aria-label="Más opciones">${icon('more')}</button></div>
      </div>
      <header class="vh"><span class="vh-ic c-${v.color}">${v.iconHTML || icon(v.icon)}</span>${titleEl}</header>
      ${v.sub || ''}
      ${['logbook', 'trash'].includes(r.view) ? '' : quickAddHTML()}
      ${tags.length ?`<div class="tagbar"><button class="chip ${!ui.tagFilter ? 'on' : ''}" data-a="tagf" data-tag="">Todas</button>${tags.map(g => `<button class="chip ${ui.tagFilter === g.id ? 'on' : ''}" data-a="tagf" data-tag="${g.id}">${esc(g.title)}</button>`).join('')}</div>` : ''}
      ${body}
      ${!hasItems && v.empty ? `<div class="empty"><span class="c-${v.color}">${v.iconHTML ? icon('project') : icon(v.icon)}</span><p>${esc(v.empty)}</p></div>` : ''}
      ${v.footer || ''}
    </div>`;
    main.scrollTop = st;
    bindInlineEdits(r);
    bindQuickAdd();
  }

  function bindInlineEdits(r) {
    $$('#main [data-edit]').forEach(inp => {
      const grow = () => { if (inp.tagName === 'TEXTAREA') { inp.style.height = 'auto'; inp.style.height = inp.scrollHeight + 'px'; } };
      grow();
      inp.addEventListener('input', () => {
        const [kind, field] = inp.dataset.edit.split('-');
        const obj = kind === 'project' ? P(r.id) : kind === 'area' ? A(r.id) : kind === 'heading' ? H(inp.dataset.hid) : null;
        if (!obj) return;
        obj[field] = inp.value; grow(); save(); renderSidebarSoon();
      });
      inp.addEventListener('focus', () => snapshot(), { once: true });
      if (inp.tagName === 'INPUT') inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
    });
  }

  function renderSelbar() {
    const sb = $('#selbar');
    const on = ui.selecting || ui.selected.size > 0;
    sb.hidden = !on;
    document.body.classList.toggle('selecting', on);
    if (!on) return;
    const n = ui.selected.size;
    sb.innerHTML = `<span class="sb-n">${n} ${n === 1 ? 'seleccionada' : 'seleccionadas'}</span>
      <button data-sa="done">${icon('check')}<span>Completar</span></button>
      <button data-sa="when">${icon('today')}<span>Cuándo</span></button>
      <button data-sa="move">${icon('move')}<span>Mover</span></button>
      <button data-sa="tags">${icon('tag')}<span>Etiquetas</span></button>
      <button data-sa="del">${icon('trash')}<span>Eliminar</span></button>
      <button data-sa="x" class="sb-x" aria-label="Terminar selección">${icon('close')}</button>`;
  }

  function render() {
    applyTheme();
    renderSidebar();
    renderMain();
    renderSelbar();
    renderTabbar();
    const v = route().view;
    $('#fab').hidden = v === 'logbook' || v === 'trash';
  }
  const renderSoon = debounce(render, 200);
  const renderSidebarSoon = debounce(renderSidebar, 250);

  function applyTheme() {
    document.documentElement.dataset.theme = db.settings.theme || 'auto';
  }

  // ================= Modales =================
  function openModal(html, cls = '', wrapCls = '') {
    const wrap = document.createElement('div');
    wrap.className = 'mw ' + wrapCls;
    wrap.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(wrap);
    const m = {
      wrap, el: wrap.firstElementChild, onClose: null, closed: false,
      close(skipCb) {
        if (m.closed) return; m.closed = true;
        const i = modals.indexOf(m); if (i >= 0) modals.splice(i, 1);
        wrap.classList.remove('in');
        setTimeout(() => wrap.remove(), 200);
        if (m.onClose && !skipCb) m.onClose();
      },
    };
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-x]')) m.close(); });
    modals.push(m);
    requestAnimationFrame(() => wrap.classList.add('in'));
    return m;
  }
  function openMenu(anchor, items) {
    const list = items.filter(Boolean);
    const m = openModal(`<div class="menu">${list.map((it, i) => it === '-' ? '<hr>' : `<button class="mi ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span></button>`).join('')}<button class="mi cancel" data-x>Cancelar</button></div>`, 'pop', 'popw');
    if (!isMobile() && anchor) {
      const r = anchor.getBoundingClientRect();
      m.el.style.top = Math.min(r.bottom + 6, innerHeight - m.el.offsetHeight - 10) + 'px';
      m.el.style.left = Math.max(10, Math.min(r.right - 250, innerWidth - 260)) + 'px';
    }
    m.el.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; m.close(); list[+b.dataset.i].fn(); });
  }
  function ask(title, text, buttons) {
    return new Promise(res => {
      const m = openModal(`<div class="ask"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}<div class="ask-b">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`, 'askm');
      let done = false;
      m.el.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; done = true; m.close(); res(buttons[+b.dataset.i].value); });
      m.onClose = () => { if (!done) res(null); };
    });
  }
  let toastTimer;
  function toast(msg, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('show'));
    const hide = () => { el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 200); };
    if (action) el.querySelector('button').onclick = () => { hide(); action.fn(); };
    clearTimeout(toastTimer); toastTimer = setTimeout(hide, 4500);
  }

  // ---- Calendario ----
  function calendar(container, selected, onPick) {
    let view = (selected || todayKey()).slice(0, 7);
    const draw = () => {
      const [y, mo] = view.split('-').map(Number);
      const lead = (new Date(y, mo - 1, 1).getDay() + 6) % 7;
      const n = new Date(y, mo, 0).getDate();
      const tk = todayKey();
      let cells = '';
      for (let i = 0; i < lead; i++) cells += '<span></span>';
      for (let d = 1; d <= n; d++) {
        const k = `${y}-${pad(mo)}-${pad(d)}`;
        cells += `<button type="button" data-day="${k}" class="${k === tk ? 'is-today' : ''} ${k === selected ? 'is-sel' : ''}" ${k < tk ? 'disabled' : ''}>${d}</button>`;
      }
      container.innerHTML = `<div class="cal-h"><button type="button" class="icon-btn sm" data-cm="-1" aria-label="Mes anterior">${icon('back')}</button><span>${cap(MON[mo - 1])} ${y}</span><button type="button" class="icon-btn sm fwd" data-cm="1" aria-label="Mes siguiente">${icon('back')}</button></div>
        <div class="cal-g">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<b>${x}</b>`).join('')}${cells}</div>`;
    };
    container.addEventListener('click', e => {
      const cm = e.target.closest('[data-cm]');
      if (cm) {
        const [y, mo] = view.split('-').map(Number);
        const d = new Date(y, mo - 1 + Number(cm.dataset.cm), 1);
        view = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; draw(); return;
      }
      const b = e.target.closest('[data-day]');
      if (b) onPick(b.dataset.day);
    });
    draw();
  }

  function pickWhen(o, cb, opts = {}) {
    const tk = todayKey(); const dow = new Date().getDay();
    const weekend = dow === 6 || dow === 0 ? tk : addDays(tk, 6 - dow);
    const nextMon = addDays(tk, ((8 - dow) % 7) || 7);
    const m = openModal(`<div class="pick"><div class="m-head"><h3>¿Cuándo?</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="pick-q">
        <button data-w="today"><span class="c-today">${icon('today')}</span>Hoy</button>
        ${opts.evening !== false && db.settings.evening ? `<button data-w="evening"><span class="c-evening">${icon('moon')}</span>Esta noche</button>` : ''}
        <button data-w="tomorrow"><span class="c-upcoming">${icon('upcoming')}</span>Mañana</button>
        <button data-w="${weekend}"><span class="c-upcoming">${icon('upcoming')}</span>Este fin de semana</button>
        <button data-w="${nextMon}"><span class="c-upcoming">${icon('upcoming')}</span>La próxima semana</button>
        <button data-w="someday"><span class="c-someday">${icon('someday')}</span>Algún día</button>
      </div>
      <div class="cal"></div>
      ${o.when || o.start === 'someday' ? `<button class="btn wide" data-w="clear">Quitar fecha</button>` : ''}
    </div>`, 'pickm');
    calendar($('.cal', m.el), o.when, k => { m.close(); cb(k); });
    m.el.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) { m.close(); cb(b.dataset.w); } });
  }
  function pickDate(title, cur, cb) {
    const tk = todayKey();
    const m = openModal(`<div class="pick"><div class="m-head"><h3>${esc(title)}</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="pick-q row3"><button data-d="${tk}">Hoy</button><button data-d="${addDays(tk, 1)}">Mañana</button><button data-d="${addDays(tk, 7)}">En una semana</button></div>
      <div class="cal"></div>
      ${cur ? `<button class="btn wide" data-d="">Quitar fecha límite</button>` : ''}
    </div>`, 'pickm');
    calendar($('.cal', m.el), cur, k => { m.close(); cb(k); });
    m.el.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { m.close(); cb(b.dataset.d || null); } });
  }
  function pickTags(selected, cb) {
    const sel = new Set(selected);
    const m = openModal(`<div class="pick"><div class="m-head"><h3>Etiquetas</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="tp-list"></div><div class="tp-new"><input placeholder="Nueva etiqueta…" enterkeyhint="done" aria-label="Nueva etiqueta"><button class="btn sm" data-addtag>Añadir</button></div>
      <button class="btn primary wide" data-x>Listo</button></div>`, 'pickm');
    const list = $('.tp-list', m.el), inp = $('input', m.el);
    const draw = () => {
      list.innerHTML = db.tags.slice().sort((a, b) => a.title.localeCompare(b.title)).map(g => `<button class="tp-i ${sel.has(g.id) ? 'on' : ''}" data-tid="${g.id}">${icon('tag')}<span>${esc(g.title)}</span><span class="tp-ck">${icon('check')}</span></button>`).join('') || '<p class="hint">Aún no hay etiquetas. Crea la primera abajo.</p>';
    };
    const addTag = () => {
      const name = inp.value.trim(); if (!name) return;
      let g = db.tags.find(x => norm(x.title) === norm(name));
      if (!g) { g = { id: uid(), title: name }; db.tags.push(g); }
      sel.add(g.id); inp.value = ''; draw(); cb([...sel]); save();
    };
    list.addEventListener('click', e => {
      const b = e.target.closest('[data-tid]'); if (!b) return;
      const id = b.dataset.tid; sel.has(id) ? sel.delete(id) : sel.add(id);
      draw(); cb([...sel]);
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } });
    $('[data-addtag]', m.el).addEventListener('click', addTag);
    draw();
  }
  function destinations() {
    const out = [['inbox', 'Bandeja de entrada', icon('inbox', 'c-inbox'), 0], ['none', 'Sin lista (Cuando sea)', icon('anytime', 'c-anytime'), 0]];
    looseProjects().forEach(p => out.push(['p:' + p.id, p.title || 'Nuevo proyecto', `<span class="c-project">${pie(p)}</span>`, 0]));
    sortedAreas().forEach(a => {
      out.push(['a:' + a.id, a.title || 'Nueva área', icon('area', 'c-area'), 0]);
      areaProjects(a.id).forEach(p => out.push(['p:' + p.id, p.title || 'Nuevo proyecto', `<span class="c-project">${pie(p)}</span>`, 1]));
    });
    return out;
  }
  function pickMove(cb) {
    const ds = destinations();
    const m = openModal(`<div class="pick"><div class="m-head"><h3>Mover a…</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="mv-list">${ds.map(([v, l, ic, ind]) => `<button class="mv-i ${ind ? 'ind' : ''}" data-v="${v}">${ic}<span>${esc(l)}</span></button>`).join('')}</div></div>`, 'pickm');
    m.el.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { m.close(); cb(b.dataset.v); } });
  }
  function listOptions(cur) {
    return destinations().map(([v, l, , ind]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${ind ? '\u00a0\u00a0\u00a0\u00a0' : ''}${esc(l)}</option>`).join('');
  }

  // ================= Editor de tareas =================
  function requestNotif() {
    if (native) { post({ type: 'requestNotifications' }); return; }
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }

  function openTask(id, isNew = false) {
    const t = T(id); if (!t) return;
    if (!isNew) snapshot();
    const m = openModal(`<div class="ed">
        <div class="ed-top"><button class="cb big" data-ecb aria-label="Completar"></button>
          <textarea class="ed-title" rows="1" placeholder="Nueva tarea" enterkeyhint="done" aria-label="Título"></textarea>
          <button class="icon-btn ed-x" data-x aria-label="Cerrar">${icon('close')}</button></div>
        <div class="ed-quick"></div>
        <textarea class="ed-notes" rows="2" placeholder="Notas" aria-label="Notas"></textarea>
        <div class="ed-cl"></div>
        <div class="ed-meta"></div>
        <div class="ed-foot"></div>
      </div>`, 'sheet edm');
    const el = m.el;
    const title = $('.ed-title', el), notes = $('.ed-notes', el), cl = $('.ed-cl', el), meta = $('.ed-meta', el), foot = $('.ed-foot', el), ecb = $('[data-ecb]', el);
    const grow = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    const changed = () => { save(); renderSoon(); };
    title.value = t.title; notes.value = t.notes || '';

    const quick = $('.ed-quick', el);
    const drawQuick = () => {
      const tk = todayKey();
      const cur = t.when ? (t.when <= tk ? (t.evening ? 'evening' : 'today') : t.when === addDays(tk, 1) ? 'tomorrow' : 'date') : t.start === 'someday' ? 'someday' : '';
      const qb = (w, ic, l) => `<button data-qw="${w}" class="${cur === w ? 'on' : ''}">${icon(ic)}${l}</button>`;
      quick.innerHTML = `<div class="seg kind">${Object.keys(KINDS).map(k => `<button data-kind="${k}" class="k-${k} ${t.kind === k ? 'on' : ''}">${icon(KIND_ICON[k])}${KINDS[k]}</button>`).join('')}</div>
        <div class="qw">${qb('today', 'today', 'Hoy')}${db.settings.evening ? qb('evening', 'moon', 'Esta noche') : ''}${qb('tomorrow', 'upcoming', 'Mañana')}${qb('someday', 'someday', 'Algún día')}<button data-qw="pick" class="${cur === 'date' ? 'on' : ''}">${icon('upcoming')}${cur === 'date' ? esc(fmtDate(t.when)) : 'Otra fecha…'}</button></div>`;
    };
    quick.addEventListener('click', e => {
      const k = e.target.closest('[data-kind]');
      if (k) { t.kind = k.dataset.kind; drawCb(); drawMeta(); changed(); return; }
      const w = e.target.closest('[data-qw]'); if (!w) return;
      const v = w.dataset.qw;
      if (v === 'pick') { pickWhen(t, x => { setWhen(t, x); normalize(t); drawMeta(); changed(); }); return; }
      const tk = todayKey();
      const cur = t.when ? (t.when <= tk ? (t.evening ? 'evening' : 'today') : t.when === addDays(tk, 1) ? 'tomorrow' : 'date') : t.start === 'someday' ? 'someday' : '';
      setWhen(t, cur === v ? 'clear' : v); normalize(t); drawMeta(); changed();
    });
    const drawCb = () => { ecb.className = 'cb big ' + statusCls(t.status) + ' k-' + t.kind; ecb.innerHTML = icon(t.status === 'canceled' ? 'close' : 'check'); };
    const drawCL = focusId => {
      cl.innerHTML = t.checklist.map(c => `<div class="cl-i ${c.done ? 'is-done' : ''}" data-cid="${c.id}"><button class="cb sm ${c.done ? 'is-done' : ''}" data-clcb aria-label="Marcar">${icon('check')}</button><input class="cl-in" value="${esc(c.title)}" placeholder="Elemento" enterkeyhint="next"><button class="icon-btn sm" data-cldel aria-label="Quitar">${icon('close')}</button></div>`).join('')
        + `<button class="ed-addcl" data-claddbtn>${icon('list')}<span>${t.checklist.length ? 'Añadir elemento' : 'Añadir lista de comprobación'}</span></button>`;
      if (focusId) { const inp = $(`[data-cid="${focusId}"] .cl-in`, cl); if (inp) { inp.focus(); const n = inp.value.length; inp.setSelectionRange(n, n); } }
    };
    const addCL = afterId => {
      const c = { id: uid(), title: '', done: false };
      const i = afterId ? t.checklist.findIndex(x => x.id === afterId) + 1 : t.checklist.length;
      t.checklist.splice(i, 0, c); drawCL(c.id); changed();
    };
    const drawMeta = () => {
      const tagNames = t.tags.map(TAG).filter(Boolean);
      const proj = t.projectId && P(t.projectId);
      const hs = proj ? db.headings.filter(h => h.projectId === proj.id).sort(byOrder) : [];
      const deps = t.requires.map(T).filter(x => x && !x.trashed);
      drawQuick();
      meta.innerHTML = `
        <button class="ed-row" data-e="when"><span class="er-ic c-${t.evening ? 'evening' : t.start === 'someday' ? 'someday' : 'today'}">${icon(t.evening ? 'moon' : t.start === 'someday' && !t.when ? 'someday' : 'today')}</span><span class="er-l">Cuándo</span><span class="er-v">${esc(whenLabel(t))}</span></button>
        <button class="ed-row" data-e="deadline"><span class="er-ic c-danger">${icon('flag')}</span><span class="er-l">Fecha límite</span><span class="er-v">${t.deadline ? deadlineBadge(t.deadline) : 'Ninguna'}</span></button>
        <div class="ed-row ${t.when ? '' : 'off'}"><span class="er-ic">${icon('bell')}</span><span class="er-l">Recordatorio</span><span class="er-v">${t.when ? `<input type="time" data-e="reminder" value="${t.reminder || ''}" aria-label="Hora del recordatorio">${t.reminder ? `<button class="icon-btn sm" data-e="noreminder" aria-label="Quitar recordatorio">${icon('close')}</button>` : ''}` : 'Elige antes un «Cuándo»'}</span></div>
        <div class="ed-row"><span class="er-ic">${icon('repeat')}</span><span class="er-l">Repetir</span><span class="er-v"><select data-e="repeat" aria-label="Repetir">${REPEATS.map(([v, l]) => `<option value="${v}" ${(t.repeat || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span></div>
        <button class="ed-row" data-e="tags"><span class="er-ic">${icon('tag')}</span><span class="er-l">Etiquetas</span><span class="er-v">${tagNames.length ? tagNames.map(x => `<span class="m-tag">${esc(x.title)}</span>`).join('') : 'Ninguna'}</span></button>
        <button class="ed-row" data-e="deps"><span class="er-ic">${icon('lock')}</span><span class="er-l">Depende de</span><span class="er-v">${deps.length ? deps.map(d => `<span class="m-dep ${d.status !== 'open' ? 'ok' : ''}">${esc(d.title || 'Tarea')}</span>`).join('') : 'Nada'}</span></button>
        <div class="ed-row"><span class="er-ic">${icon('move')}</span><span class="er-l">Lista</span><span class="er-v"><select data-e="list" aria-label="Lista">${listOptions(listValue(t))}</select></span></div>
        ${hs.length ? `<div class="ed-row"><span class="er-ic">${icon('heading')}</span><span class="er-l">Encabezado</span><span class="er-v"><select data-e="heading" aria-label="Encabezado"><option value="">Ninguno</option>${hs.map(h => `<option value="${h.id}" ${t.headingId === h.id ? 'selected' : ''}>${esc(h.title || 'Sin título')}</option>`).join('')}</select></span></div>` : ''}`;
    };
    const drawFoot = () => {
      foot.innerHTML = t.trashed
        ? `<button class="btn" data-f="restore">${icon('restore')}Restaurar</button><button class="btn danger" data-f="purge">Eliminar definitivamente</button><span class="sp"></span><button class="btn primary" data-x>Listo</button>`
        : `<button class="btn ghost" data-f="dup">${icon('dup')}<span>Duplicar</span></button><button class="btn ghost" data-f="cancel">${icon(t.status === 'canceled' ? 'restore' : 'close')}<span>${t.status === 'canceled' ? 'Reabrir' : 'Cancelar'}</span></button><button class="btn ghost danger" data-f="del">${icon('trash')}<span>Eliminar</span></button><span class="sp"></span><button class="btn primary" data-x>Listo</button>`;
    };

    title.addEventListener('input', () => { t.title = title.value.replace(/\s*\n\s*/g, ' '); grow(title); changed(); });
    title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); m.close(); } });
    notes.addEventListener('input', () => { t.notes = notes.value; grow(notes); changed(); });
    ecb.addEventListener('click', () => {
      if (t.status === 'open') { completeTask(t); post({ type: 'haptic' }); } else reopenTask(t);
      drawCb(); drawFoot(); changed();
    });
    cl.addEventListener('input', e => {
      const it = e.target.closest('[data-cid]'); if (!it) return;
      const c = t.checklist.find(x => x.id === it.dataset.cid); if (c) { c.title = e.target.value; changed(); }
    });
    cl.addEventListener('keydown', e => {
      if (!e.target.classList.contains('cl-in')) return;
      const cid = e.target.closest('[data-cid]').dataset.cid;
      if (e.key === 'Enter') { e.preventDefault(); addCL(cid); }
      else if (e.key === 'Backspace' && !e.target.value) {
        e.preventDefault();
        const i = t.checklist.findIndex(x => x.id === cid);
        t.checklist.splice(i, 1);
        drawCL(t.checklist[Math.max(0, i - 1)] && t.checklist[Math.max(0, i - 1)].id); changed();
      }
    });
    cl.addEventListener('click', e => {
      if (e.target.closest('[data-claddbtn]')) { addCL(); return; }
      const it = e.target.closest('[data-cid]'); if (!it) return;
      const i = t.checklist.findIndex(x => x.id === it.dataset.cid);
      if (e.target.closest('[data-clcb]')) { t.checklist[i].done = !t.checklist[i].done; drawCL(); changed(); }
      else if (e.target.closest('[data-cldel]')) { t.checklist.splice(i, 1); drawCL(); changed(); }
    });
    meta.addEventListener('click', e => {
      const b = e.target.closest('[data-e]'); if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
      const k = b.dataset.e;
      if (k === 'when') pickWhen(t, w => { setWhen(t, w); normalize(t); drawMeta(); changed(); });
      else if (k === 'deadline') pickDate('Fecha límite', t.deadline, d => { t.deadline = d; drawMeta(); changed(); });
      else if (k === 'tags') pickTags(t.tags, ids => { t.tags = ids; drawMeta(); changed(); });
      else if (k === 'noreminder') { t.reminder = null; drawMeta(); changed(); }
      else if (k === 'deps') pickDeps(t, ids => { t.requires = ids; drawMeta(); changed(); });
    });
    meta.addEventListener('change', e => {
      const k = e.target.dataset.e;
      if (k === 'reminder') { t.reminder = e.target.value || null; t.reminded = false; if (t.reminder) requestNotif(); drawMeta(); changed(); }
      else if (k === 'repeat') { t.repeat = e.target.value || null; changed(); }
      else if (k === 'list') { moveTask(t, e.target.value); drawMeta(); changed(); }
      else if (k === 'heading') { t.headingId = e.target.value || null; changed(); }
    });
    foot.addEventListener('click', e => {
      const b = e.target.closest('[data-f]'); if (!b) return;
      const k = b.dataset.f;
      if (k === 'dup') { const c = dupTask(t); m.close(); toast('Tarea duplicada'); openTask(c.id); }
      else if (k === 'cancel') { if (t.status === 'canceled') reopenTask(t); else completeTask(t, 'canceled'); drawCb(); drawFoot(); changed(); }
      else if (k === 'del') { t.trashed = true; m.close(); toast('Tarea movida a la papelera', { label: 'Deshacer', fn: undo }); }
      else if (k === 'restore') { t.trashed = false; fixOrphans(t); m.close(); toast('Tarea restaurada'); }
      else if (k === 'purge') { db.tasks.splice(db.tasks.indexOf(t), 1); m.close(); toast('Tarea eliminada'); }
    });
    m.onClose = () => {
      t.checklist = t.checklist.filter(c => c.title.trim() || c.done);
      if (isNew && !t.title.trim() && !t.notes.trim() && !t.checklist.length) {
        const i = db.tasks.indexOf(t); if (i >= 0) db.tasks.splice(i, 1);
        undoStack.pop();
      }
      save(); render();
    };

    drawCb(); drawCL(); drawMeta(); drawFoot();
    grow(notes);
    if (isNew) title.focus();
    requestAnimationFrame(() => { grow(title); grow(notes); });
  }

  // ================= Proyectos, áreas, encabezados =================
  async function completeProject(p) {
    const open = db.tasks.filter(t => t.projectId === p.id && t.status === 'open' && !t.trashed);
    let mode = 'done';
    if (open.length) {
      mode = await ask('Completar proyecto', `Aún quedan ${open.length} ${open.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}.`, [
        { label: 'Marcarlas como completadas', value: 'done', cls: 'primary' }, { label: 'Cancelarlas', value: 'canceled' }, { label: 'Volver', value: null },
      ]);
      if (!mode) return;
    }
    act('Proyecto completado', () => {
      open.forEach(t => { t.status = mode; t.completedAt = Date.now(); });
      p.status = 'done'; p.completedAt = Date.now();
    });
    post({ type: 'haptic' });
  }
  function dupProject(p) {
    snapshot();
    const np = Object.assign(JSON.parse(JSON.stringify(p)), { id: uid(), title: (p.title || 'Proyecto') + ' (copia)', order: p.order + 0.001, createdAt: Date.now(), status: 'open', completedAt: null, trashed: false });
    delete np.shared;
    db.projects.push(np);
    const hmap = {};
    db.headings.filter(h => h.projectId === p.id).forEach(h => { const nh = Object.assign({}, h, { id: uid(), projectId: np.id }); hmap[h.id] = nh.id; db.headings.push(nh); });
    db.tasks.filter(t => t.projectId === p.id && !t.trashed && t.status === 'open').forEach(t => {
      const c = JSON.parse(JSON.stringify(t));
      Object.assign(c, { id: uid(), projectId: np.id, headingId: hmap[t.headingId] || null, spawnedId: null });
      c.checklist.forEach(x => { x.id = uid(); });
      db.tasks.push(c);
    });
    save(); location.hash = '#/project/' + np.id; toast('Proyecto duplicado');
  }
  function addHeading(p) {
    snapshot();
    const h = { id: uid(), projectId: p.id, title: '', order: Date.now() };
    db.headings.push(h); save(); render();
    const inp = $(`#main [data-hid="${h.id}"].h-title`); if (inp) inp.focus();
  }
  function headingMenu(anchor, hid) {
    const h = H(hid); if (!h) return;
    openMenu(anchor, [
      { label: 'Añadir tarea aquí', icon: 'plus', fn: () => createTask({ projectId: h.projectId, headingId: h.id, start: 'anytime' }) },
      { label: 'Convertir en proyecto', icon: 'project', fn: () => {
        const src = P(h.projectId);
        act('Encabezado convertido en proyecto', () => {
          const np = newProjectObj({ title: h.title || 'Nuevo proyecto', areaId: src ? src.areaId : null });
          db.projects.push(np);
          db.tasks.forEach(t => { if (t.headingId === h.id) { t.projectId = np.id; t.headingId = null; } });
          db.headings.splice(db.headings.indexOf(h), 1);
        });
      } },
      '-',
      { label: 'Eliminar encabezado', icon: 'trash', danger: true, fn: () => act('Encabezado eliminado', () => {
        db.tasks.forEach(t => { if (t.headingId === h.id) t.headingId = null; });
        db.headings.splice(db.headings.indexOf(h), 1);
      }) },
    ]);
  }
  function pickArea(cb) {
    const m = openModal(`<div class="pick"><div class="m-head"><h3>Mover a área</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="mv-list"><button class="mv-i" data-v="">${icon('close')}<span>Sin área</span></button>${sortedAreas().map(a => `<button class="mv-i" data-v="${a.id}">${icon('area', 'c-area')}<span>${esc(a.title || 'Nueva área')}</span></button>`).join('')}</div></div>`, 'pickm');
    m.el.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { m.close(); cb(b.dataset.v || null); } });
  }
  async function deleteArea(a) {
    const ok = await ask(`¿Eliminar «${a.title || 'Nueva área'}»?`, 'Sus proyectos y tareas pendientes irán a la papelera.', [{ label: 'Eliminar área', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }]);
    if (!ok) return;
    location.hash = isMobile() ? '#/' : '#/today';
    act('Área eliminada', () => {
      db.projects.forEach(p => { if (p.areaId === a.id) { if (p.status === 'open') p.trashed = true; p.areaId = null; } });
      db.tasks.forEach(t => { if (t.areaId === a.id) { if (t.status === 'open') t.trashed = true; t.areaId = null; } });
      db.areas.splice(db.areas.indexOf(a), 1);
    });
  }
  async function emptyTrash() {
    const deadP = new Set(db.projects.filter(p => p.trashed).map(p => p.id));
    const n = db.tasks.filter(t => t.trashed).length + deadP.size;
    if (!n) { toast('La papelera ya está vacía'); return; }
    const ok = await ask('¿Vaciar la papelera?', `Se eliminarán definitivamente ${n} ${n === 1 ? 'elemento' : 'elementos'}. Esta acción no se puede deshacer.`, [{ label: 'Vaciar papelera', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }]);
    if (!ok) return;
    db.tasks = db.tasks.filter(t => !t.trashed && !deadP.has(t.projectId));
    db.projects = db.projects.filter(p => !p.trashed);
    db.headings = db.headings.filter(h => !deadP.has(h.projectId));
    save(); render(); toast('Papelera vaciada');
  }
  function restoreProject(p) {
    act('Proyecto restaurado', () => { p.trashed = false; if (p.areaId && !A(p.areaId)) p.areaId = null; });
  }

  function viewMenu(anchor) {
    const r = route(); const items = [];
    if (r.view === 'project' && P(r.id)) {
      const p = P(r.id);
      if (!p.trashed) {
        items.push(p.status === 'open'
          ? { label: 'Completar proyecto', icon: 'logbook', fn: () => completeProject(p) }
          : { label: 'Reabrir proyecto', icon: 'restore', fn: () => act('Proyecto reabierto', () => { p.status = 'open'; p.completedAt = null; }) });
        items.push(
          { label: p.shared ? 'Compartido: enlace y participantes…' : 'Compartir con un enlace…', icon: 'share', fn: () => shareProject(p) },
          { label: 'Ver como mapa mental', icon: 'map', fn: () => { location.hash = '#/map/' + p.id; } },
          { label: 'Color e icono…', icon: 'palette', fn: () => { snapshot(); pickStyle(p, true, () => { save(); render(); }); } },
          { label: 'Cuándo…', icon: 'today', fn: () => pickWhen(p, w => act(null, () => setWhen(p, w)), { evening: false }) },
          { label: 'Fecha límite…', icon: 'flag', fn: () => pickDate('Fecha límite', p.deadline, d => act(null, () => { p.deadline = d; })) },
          { label: 'Etiquetas…', icon: 'tag', fn: () => { snapshot(); pickTags(p.tags, ids => { p.tags = ids; save(); render(); }); } },
          { label: 'Añadir encabezado', icon: 'heading', fn: () => addHeading(p) },
          { label: 'Mover a área…', icon: 'area', fn: () => pickArea(aid => act('Proyecto movido', () => { p.areaId = aid; })) },
          { label: 'Duplicar proyecto', icon: 'dup', fn: () => dupProject(p) },
          '-',
          { label: 'Eliminar proyecto', icon: 'trash', danger: true, fn: () => { location.hash = p.areaId ? '#/area/' + p.areaId : (isMobile() ? '#/' : '#/anytime'); act('Proyecto movido a la papelera', () => { p.trashed = true; }); } },
          '-',
        );
      }
    } else if (r.view === 'area' && A(r.id)) {
      const a = A(r.id);
      items.push(
        { label: 'Nuevo proyecto en esta área', icon: 'project', fn: () => createProject(a.id) },
        { label: 'Color del área…', icon: 'palette', fn: () => { snapshot(); pickStyle(a, false, () => { save(); render(); }); } },
        { label: 'Etiquetas del área…', icon: 'tag', fn: () => { snapshot(); pickTags(a.tags, ids => { a.tags = ids; save(); render(); }); } },
        '-',
        { label: 'Eliminar área', icon: 'trash', danger: true, fn: () => deleteArea(a) },
        '-',
      );
    } else if (r.view === 'trash') {
      items.push({ label: 'Vaciar papelera', icon: 'trash', danger: true, fn: emptyTrash }, '-');
    } else if (r.view === 'tag' && TAG(r.id)) {
      const g = TAG(r.id);
      items.push({ label: 'Renombrar etiqueta…', icon: 'tag', fn: () => renameTag(g) }, '-');
    }
    if (!['logbook', 'trash'].includes(r.view)) items.push({ label: 'Seleccionar tareas', icon: 'select', fn: () => { ui.selecting = true; renderSelbar(); } });
    items.push({ label: 'Búsqueda rápida', icon: 'search', fn: openSearch }, { label: 'Guía rápida', icon: 'help', fn: openHelp }, { label: 'Ajustes', icon: 'gear', fn: openSettings });
    openMenu(anchor, items);
  }
  async function renameTag(g) {
    const m = openModal(`<div class="ask"><h3>Renombrar etiqueta</h3><input class="field" value="${esc(g.title)}" aria-label="Nombre"><div class="ask-b"><button class="btn primary" data-ok>Guardar</button><button class="btn" data-x>Cancelar</button></div></div>`, 'askm');
    const inp = $('input', m.el); inp.focus(); inp.select();
    const ok = () => { const v = inp.value.trim(); if (v) act(null, () => { g.title = v; }); m.close(); };
    $('[data-ok]', m.el).addEventListener('click', ok);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  }

  // ================= Selección múltiple =================
  function toggleSelect(id) {
    ui.selecting = true;
    ui.selected.has(id) ? ui.selected.delete(id) : ui.selected.add(id);
    const row = $(`#main .row[data-id="${id}"]`); if (row) row.classList.toggle('sel', ui.selected.has(id));
    renderSelbar();
  }
  function clearSel() {
    ui.selected.clear(); ui.selecting = false;
    $$('#main .row.sel').forEach(r => r.classList.remove('sel'));
    renderSelbar();
  }
  function bulk(k) {
    if (k === 'x') { clearSel(); return; }
    const ts = [...ui.selected].map(T).filter(Boolean);
    if (!ts.length) { toast('Toca las tareas que quieras seleccionar'); return; }
    const done = label => { ui.selected.clear(); ui.selecting = false; save(); render(); if (label) toast(label, { label: 'Deshacer', fn: undo }); };
    if (k === 'done') { snapshot(); ts.forEach(t => { if (t.status === 'open') completeTask(t); }); done(`${ts.length} completadas`); }
    else if (k === 'del') { snapshot(); ts.forEach(t => { t.trashed = true; }); done(`${ts.length} movidas a la papelera`); }
    else if (k === 'when') pickWhen({}, w => { snapshot(); ts.forEach(t => { setWhen(t, w); normalize(t); }); done('Fechas actualizadas'); });
    else if (k === 'move') pickMove(v => { snapshot(); ts.forEach(t => moveTask(t, v)); done('Tareas movidas'); });
    else if (k === 'tags') {
      snapshot();
      const orig = new Map(ts.map(t => [t.id, [...t.tags]]));
      pickTags([], ids => { ts.forEach(t => { t.tags = [...new Set([...orig.get(t.id), ...ids])]; }); save(); render(); });
    }
  }

  // ================= Arrastrar y soltar =================
  let drag = null, suppressClick = false, swipeActive = false;
  function initDrag() {
    $('#main').addEventListener('pointerdown', e => {
      if (e.button !== 0 || modals.length) return;
      const row = e.target.closest('.row.task');
      if (!row || e.target.closest('[data-cb],input,textarea,select,a')) return;
      const touch = e.pointerType !== 'mouse';
      const sortable = !ui.selecting && !!row.closest('.g-list[data-sortable]');
      const canSwipe = touch && !ui.selecting && route().view !== 'trash';
      if (!sortable && !canSwipe) return;
      const sx = e.clientX, sy = e.clientY;
      let started = false, swiping = false, timer = null, last = e, sdx = 0;
      const begin = ev => { started = true; startDrag(row, ev); };
      const end = () => { clearTimeout(timer); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
      const move = ev => {
        last = ev;
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (swiping) {
          sdx = Math.max(-150, Math.min(150, dx));
          row.style.setProperty('--sx', sdx + 'px');
          row.classList.toggle('sw-done', sdx > 40);
          row.classList.toggle('sw-when', sdx < -40);
          return;
        }
        if (!started) {
          if (Math.hypot(dx, dy) > 8) {
            if (canSwipe && Math.abs(dx) > Math.abs(dy) * 1.3) { swiping = true; swipeActive = true; clearTimeout(timer); row.classList.add('swiping'); return; }
            if (touch || !sortable) end(); else begin(ev);
          }
          return;
        }
        dragMove(ev);
      };
      const finishSwipe = commit => {
        swipeActive = false;
        row.classList.remove('swiping', 'sw-done', 'sw-when');
        row.style.removeProperty('--sx');
        suppressClick = true; setTimeout(() => { suppressClick = false; }, 80);
        if (!commit) return;
        const id = row.dataset.id;
        if (sdx > 90) toggleComplete(id);
        else if (sdx < -90) { const t = T(id); if (t) pickWhen(t, w => act('Fecha actualizada', () => { setWhen(t, w); normalize(t); })); }
      };
      const up = ev => { const was = started; end(); if (swiping) finishSwipe(true); else if (was) dragEnd(ev); };
      const cancel = () => { const was = started; end(); if (swiping) finishSwipe(false); else if (was) dragAbort(); };
      if (touch && sortable) timer = setTimeout(() => begin(last), 380);
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
    });
    addEventListener('touchmove', e => { if (drag || swipeActive) e.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', e => { if (drag || (e.target.closest && e.target.closest('#main .row'))) e.preventDefault(); });
  }
  function startDrag(row, ev) {
    const r = row.getBoundingClientRect();
    const ghost = row.cloneNode(true);
    ghost.classList.add('ghost'); ghost.style.width = r.width + 'px';
    document.body.appendChild(ghost);
    drag = { row, ghost, ids: [row.dataset.id], dx: ev.clientX - r.left, dy: ev.clientY - r.top, zone: row.closest('.g-list').dataset.zone, target: null, origParent: row.parentNode, origNext: row.nextSibling };
    row.classList.add('dragging'); document.body.classList.add('is-dragging');
    post({ type: 'haptic' });
    dragMove(ev);
  }
  function dragMove(ev) {
    drag.ghost.style.transform = `translate(${ev.clientX - drag.dx}px, ${ev.clientY - drag.dy}px)`;
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    $$('.drop-hot').forEach(x => x.classList.remove('drop-hot'));
    drag.target = null;
    const nav = el && el.closest('[data-drop]');
    if (nav) { nav.classList.add('drop-hot'); drag.target = nav.dataset.drop; }
    else {
      const list = el && el.closest('.g-list[data-sortable]');
      if (list && list.dataset.zone === drag.zone) {
        const rows = $$('.row.task', list).filter(x => x !== drag.row);
        const before = rows.find(x => { const b = x.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
        if (before) { if (drag.row.nextSibling !== before) list.insertBefore(drag.row, before); }
        else if (list.lastElementChild !== drag.row) list.appendChild(drag.row);
      }
    }
    const main = $('#main'), mr = main.getBoundingClientRect();
    if (ev.clientY < mr.top + 60) main.scrollTop -= 14; else if (ev.clientY > mr.bottom - 60) main.scrollTop += 14;
  }
  function dragCleanup() {
    const d = drag; drag = null;
    d.ghost.remove(); d.row.classList.remove('dragging');
    document.body.classList.remove('is-dragging');
    $$('.drop-hot').forEach(x => x.classList.remove('drop-hot'));
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 80);
    return d;
  }
  function dragAbort() { dragCleanup(); renderMain(); }
  function dragEnd() {
    const d = dragCleanup();
    const t = T(d.ids[0]); if (!t) return;
    snapshot();
    if (d.target) { dropOnList(t, d.target); save(); render(); return; }
    const list = d.row.closest('.g-list');
    if (!list) { render(); return; }
    const okey = list.dataset.okey || 'order';
    const val = x => { const o = T(x.dataset.id); return o ? (o[okey] ?? o.order) : 0; };
    const prev = d.row.previousElementSibling, next = d.row.nextElementSibling;
    if (prev && next) t[okey] = (val(prev) + val(next)) / 2;
    else if (prev) t[okey] = val(prev) + 1;
    else if (next) t[okey] = val(next) - 1;
    if ('heading' in list.dataset) t.headingId = list.dataset.heading || null;
    if ('evening' in list.dataset) t.evening = list.dataset.evening === '1';
    if (list.dataset.date && t.when !== list.dataset.date) { t.when = list.dataset.date; t.start = 'anytime'; t.reminded = false; }
    save(); render();
  }
  function dropOnList(t, target) {
    const tk = todayKey(); let msg = '';
    if (target === 'inbox') { moveTask(t, 'inbox'); msg = 'Movida a la bandeja de entrada'; }
    else if (target === 'today') { setWhen(t, 'today'); msg = 'Programada para hoy'; }
    else if (target === 'upcoming') { setWhen(t, addDays(tk, 1)); msg = 'Programada para mañana'; }
    else if (target === 'anytime') { setWhen(t, 'clear'); msg = 'Movida a Cuando sea'; }
    else if (target === 'someday') { setWhen(t, 'someday'); msg = 'Movida a Algún día'; }
    else if (target === 'logbook') { if (t.status === 'open') completeTask(t); msg = 'Completada'; }
    else if (target === 'trash') { t.trashed = true; msg = 'Movida a la papelera'; }
    else if (target.startsWith('project:')) { moveTask(t, 'p:' + target.slice(8)); msg = 'Movida al proyecto'; }
    else if (target.startsWith('area:')) { moveTask(t, 'a:' + target.slice(5)); msg = 'Movida al área'; }
    normalize(t);
    if (msg) setTimeout(() => toast(msg, { label: 'Deshacer', fn: undo }), 0);
  }

  // ================= Búsqueda =================
  function openSearch() {
    const m = openModal(`<div class="search"><div class="s-bar">${icon('search')}<input type="search" placeholder="Búsqueda rápida" enterkeyhint="go" aria-label="Buscar"><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div><div class="s-res"></div></div>`, 'searchm', 'top');
    const inp = $('input', m.el), res = $('.s-res', m.el);
    let results = [], active = 0;
    const draw = () => {
      const q = norm(inp.value.trim()); results = [];
      const push = (sec, html, go) => results.push({ sec, html, go });
      LISTS.forEach(([k, n, ic]) => { if (!q || norm(n).includes(q)) push('Listas', `<span class="c-${ic}">${icon(ic)}</span><span>${n}</span>`, () => { location.hash = '#/' + k; }); });
      if (q) {
        db.areas.filter(a => norm(a.title).includes(q)).forEach(a => push('Áreas', `<span class="c-area">${icon('area')}</span><span>${esc(a.title)}</span>`, () => { location.hash = '#/area/' + a.id; }));
        db.projects.filter(p => !p.trashed && norm(p.title).includes(q)).forEach(p => push('Proyectos', `<span class="c-project">${pie(p)}</span><span>${esc(p.title)}</span>${p.status !== 'open' ? '<em>Completado</em>' : ''}`, () => { location.hash = '#/project/' + p.id; }));
        db.tags.filter(g => norm(g.title).includes(q)).forEach(g => push('Etiquetas', `<span class="c-tag">${icon('tag')}</span><span>${esc(g.title)}</span>`, () => { location.hash = '#/tag/' + g.id; }));
        db.tasks.filter(t => !t.trashed && (norm(t.title).includes(q) || norm(t.notes).includes(q) || t.checklist.some(c => norm(c.title).includes(q))))
          .sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1)).slice(0, 60)
          .forEach(t => push('Tareas', `<span class="cb sm ${statusCls(t.status)}">${icon(t.status === 'canceled' ? 'close' : 'check')}</span><span>${esc(t.title) || 'Nueva tarea'}</span><em>${esc(parentLabel(t))}</em>`, () => openTask(t.id)));
      }
      active = Math.min(active, Math.max(0, results.length - 1));
      let sec = '';
      res.innerHTML = results.map((r, i) => { const h = r.sec !== sec ? `<div class="s-sec">${r.sec}</div>` : ''; sec = r.sec; return `${h}<button class="s-i ${i === active ? 'active' : ''}" data-r="${i}">${r.html}</button>`; }).join('')
        || `<p class="hint s-none">Sin resultados para «${esc(inp.value.trim())}».</p>`;
    };
    const pick = i => { const r = results[i]; if (!r) return; m.close(); r.go(); };
    inp.addEventListener('input', () => { active = 0; draw(); });
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(results.length - 1, active + 1); draw(); $('.s-i.active', res)?.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); draw(); $('.s-i.active', res)?.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(active); }
    });
    res.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) pick(+b.dataset.r); });
    draw(); inp.focus();
  }

  // ================= Ajustes =================
  function openSettings() {
    const s = db.settings;
    const m = openModal(`<div class="settings">
      <div class="m-head"><h2>Ajustes</h2><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <section><h3>Cuenta y nube</h3><div class="acct"></div></section>
      <section><h3>Apariencia</h3><div class="seg">${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([v, l]) => `<button data-theme="${v}" class="${s.theme === v ? 'on' : ''}">${l}</button>`).join('')}</div></section>
      <section><h3>General</h3>
        <label class="sw-row"><span>Mostrar «Esta noche» en Hoy</span><input type="checkbox" class="sw" data-set="evening" ${s.evening ? 'checked' : ''}></label>
        <label class="sw-row"><span>Número de tareas de hoy en el icono</span><input type="checkbox" class="sw" data-set="badge" ${s.badge ? 'checked' : ''}></label>
        <button class="row-btn" data-s="notif">${icon('bell')}<span>Permitir notificaciones de recordatorios</span></button>
        <button class="row-btn" data-s="help">${icon('help')}<span>Ver la guía rápida</span></button>
      </section>
      <section><h3>Etiquetas</h3><div class="tag-admin"></div>
        <div class="tp-new"><input placeholder="Nueva etiqueta…" aria-label="Nueva etiqueta"><button class="btn sm" data-s="addtag">Añadir</button></div></section>
      <section><h3>Datos</h3><p class="hint">${me() ? 'Tus tareas se guardan en este dispositivo y se sincronizan con tu cuenta.' : 'Tus tareas se guardan solo en este dispositivo.'} Exporta una copia de seguridad para guardarla o pasarla a otro dispositivo.</p>
        <div class="btns"><button class="btn" data-s="export">Exportar copia</button><label class="btn">Importar copia<input type="file" accept=".json,application/json" hidden></label><button class="btn danger" data-s="reset">Borrar todo</button></div></section>
      <section class="desk-only"><h3>Atajos de teclado</h3><dl class="keys">
        <dt>N</dt><dd>Nueva tarea en la lista actual</dd><dt>I</dt><dd>Nueva tarea en la bandeja</dd>
        <dt>/ o Ctrl K</dt><dd>Búsqueda rápida</dd><dt>Alt 1…7</dt><dd>Ir a Bandeja, Hoy, Próximo…</dd>
        <dt>Ctrl clic</dt><dd>Seleccionar varias tareas</dd><dt>Supr</dt><dd>Eliminar las seleccionadas</dd>
        <dt>Ctrl Z</dt><dd>Deshacer</dd><dt>Esc</dt><dd>Cerrar / quitar selección</dd></dl></section>
      <p class="about">Sereno 1.1 · ${me() ? 'Sincronizado con tu cuenta.' : 'Tus datos no salen de este dispositivo.'}</p>
    </div>`, 'sheet settingsm');
    const el = m.el;
    const drawTags = () => {
      $('.tag-admin', el).innerHTML = db.tags.slice().sort((a, b) => a.title.localeCompare(b.title)).map(g => `<div class="ta-i" data-tid="${g.id}">${icon('tag')}<input value="${esc(g.title)}" aria-label="Nombre de la etiqueta"><button class="icon-btn sm" data-deltag aria-label="Eliminar etiqueta">${icon('trash')}</button></div>`).join('') || '<p class="hint">No hay etiquetas.</p>';
    };
    drawTags();
    const drawAcct = () => { $('.acct', el).innerHTML = acctHTML(); };
    drawAcct();
    el.addEventListener('click', async e => {
      const th = e.target.closest('button[data-theme]');
      if (th) { s.theme = th.dataset.theme; $$('[data-theme]', el).forEach(b => b.classList.toggle('on', b === th)); save(); applyTheme(); return; }
      const del = e.target.closest('[data-deltag]');
      if (del) {
        const id = del.closest('[data-tid]').dataset.tid;
        act('Etiqueta eliminada', () => {
          db.tags = db.tags.filter(g => g.id !== id);
          [...db.tasks, ...db.projects, ...db.areas].forEach(o => { if (o.tags) o.tags = o.tags.filter(x => x !== id); });
        });
        drawTags(); return;
      }
      const b = e.target.closest('[data-s]'); if (!b) return;
      const k = b.dataset.s;
      if (k === 'notif') {
        if (native) { post({ type: 'requestNotifications' }); toast('Revisa el aviso de permisos de iOS'); }
        else if (!('Notification' in window)) toast('Este navegador no permite notificaciones. En iPhone, añade Sereno a la pantalla de inicio.');
        else { const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Notificaciones activadas' : 'Notificaciones no permitidas'); }
      } else if (k === 'addtag') {
        const inp = $('.tp-new input', el); const v = inp.value.trim();
        if (v && !db.tags.some(g => norm(g.title) === norm(v))) { db.tags.push({ id: uid(), title: v }); save(); render(); }
        inp.value = ''; drawTags();
      } else if (k === 'help') { m.close(); openHelp(); }
      else if (k === 'login') { m.close(); openLogin(); }
      else if (k === 'logout') { await logout(); drawAcct(); }
      else if (k === 'syncnow') { b.disabled = true; await cloudSync({ manual: true }); await refreshShared(); b.disabled = false; drawAcct(); toast('Sincronizado'); }
      else if (k === 'rename') { const v = $('.acct input', el).value.trim(); if (v) { await setName(v); drawAcct(); toast('Nombre guardado'); } }
      else if (k === 'export') exportData();
      else if (k === 'reset') {
        const ok = await ask('¿Borrar todos los datos?', 'Se eliminarán todas las tareas, proyectos, áreas y etiquetas de este dispositivo.', [{ label: 'Borrar todo', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }]);
        if (ok) { snapshot(); db = blank(); save(); m.close(); location.hash = isMobile() ? '#/' : '#/inbox'; render(); toast('Datos borrados', { label: 'Deshacer', fn: undo }); }
      }
    });
    el.addEventListener('change', async e => {
      if (e.target.dataset.set) { s[e.target.dataset.set] = e.target.checked; save(); render(); return; }
      if (e.target.closest('.ta-i')) {
        const g = TAG(e.target.closest('[data-tid]').dataset.tid); const v = e.target.value.trim();
        if (g && v) { g.title = v; save(); render(); }
        return;
      }
      if (e.target.type === 'file' && e.target.files[0]) {
        try {
          const data = JSON.parse(await e.target.files[0].text());
          if (!data || !Array.isArray(data.tasks)) throw new Error('formato');
          const ok = await ask('¿Importar esta copia?', `Contiene ${data.tasks.length} tareas. Reemplazará los datos actuales de este dispositivo.`, [{ label: 'Importar', value: true, cls: 'primary' }, { label: 'Cancelar', value: false }]);
          if (ok) { snapshot(); db = sanitize(data); save(); m.close(); render(); toast('Copia importada', { label: 'Deshacer', fn: undo }); }
        } catch (err) { toast('El archivo no es una copia válida de Sereno'); }
        e.target.value = '';
      }
    });
    m.onClose = () => render();
  }
  function exportData() {
    const json = JSON.stringify(db, null, 2);
    const name = `sereno-copia-${todayKey()}.json`;
    if (native) { post({ type: 'export', name, json }); return; }
    const file = new File([json], name, { type: 'application/json' });
    if (isMobile() && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: 'Copia de Sereno' }).catch(() => {}); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }

  // ================= Recordatorios e integración con el dispositivo =================
  function checkReminders() {
    const now = new Date(); const tk = toKey(now); const hm = pad(now.getHours()) + ':' + pad(now.getMinutes());
    let changed = false;
    db.tasks.forEach(t => {
      if (taskActive(t) && t.reminder && t.when && !t.reminded && (t.when < tk || (t.when === tk && t.reminder <= hm))) {
        t.reminded = true; changed = true;
        toast('Recordatorio: ' + (t.title || 'Tarea'));
        if (!native && 'Notification' in window && Notification.permission === 'granted') {
          const opts = { body: parentLabel(t) || 'Sereno', tag: t.id, icon: 'icons/icon-512.png' };
          if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r => r.showNotification(t.title || 'Tarea', opts)).catch(() => {});
          else { try { new Notification(t.title || 'Tarea', opts); } catch (e) { /* no disponible */ } }
        }
      }
    });
    if (changed) { save(); render(); }
  }
  function syncDevice() {
    const count = db.settings.badge ? todayItems().length : 0;
    if (native) {
      const items = activeTasks().filter(t => t.when && t.reminder && !t.reminded)
        .map(t => ({ id: t.id, title: t.title || 'Tarea', body: parentLabel(t) || 'Recordatorio de Sereno', date: `${t.when}T${t.reminder}` }));
      post({ type: 'reminders', items });
      post({ type: 'badge', count });
    } else if ('setAppBadge' in navigator) {
      (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
    }
  }

  // ================= Añadir rápido (lenguaje natural) =================
  const WD = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
  function parseQuick(text) {
    const tk = todayKey(); const out = { tags: [], newTags: [] };
    let s = ' ' + text.trim() + ' ';
    const take = (re, fn) => { const m = s.match(re); if (!m) return false; if (fn(m) === false) return false; s = s.replace(m[0], ' '); return true; };
    if (!take(/^\s*(objetivo|meta)\s*:\s*/i, () => { out.kind = 'goal'; })) take(/^\s*(requisito|req|necesito)\s*:\s*/i, () => { out.kind = 'req'; });
    const rules = [
      [/\s(pasado\s+ma[nñ]ana)(?=\s)/i, () => addDays(tk, 2)],
      [/\s(esta\s+noche|esta\s+tarde)(?=\s)/i, () => 'evening'],
      [/\s(hoy)(?=\s)/i, () => 'today'],
      [/\s(ma[nñ]ana)(?=\s)/i, () => addDays(tk, 1)],
      [/\s(alg[uú]n\s+d[ií]a)(?=\s)/i, () => 'someday'],
      [/\s(?:el\s+|este\s+|pr[oó]ximo\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)(?=\s)/i, m => { const d = WD[norm(m[1])]; return addDays(tk, ((d - new Date().getDay() + 7) % 7) || 7); }],
      [/\sen\s+(\d{1,3})\s+d[ií]as?(?=\s)/i, m => addDays(tk, +m[1])],
      [/\sen\s+(\d{1,2})\s+semanas?(?=\s)/i, m => addDays(tk, 7 * m[1])],
      [/\s(?:el\s+)?(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?=\s)/, m => {
        const d = +m[1], mo = +m[2]; if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
        const y0 = new Date().getFullYear(); const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : y0;
        let k = `${y}-${pad(mo)}-${pad(d)}`; if (!m[3] && k < tk) k = `${y0 + 1}-${pad(mo)}-${pad(d)}`; return k;
      }],
      [/\s(?:el\s+)?(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?=\s)/i, m => {
        const mo = MON.indexOf(norm(m[2])) + 1; const d = +m[1]; if (d < 1 || d > 31) return null;
        const y0 = new Date().getFullYear(); let k = `${y0}-${pad(mo)}-${pad(d)}`; if (k < tk) k = `${y0 + 1}-${pad(mo)}-${pad(d)}`; return k;
      }],
    ];
    for (const [re, fn] of rules) { const m = s.match(re); if (m) { const v = fn(m); if (v) { out.when = v; s = s.replace(m[0], ' '); break; } } }
    take(/\s(?:a\s+las?\s+)?(\d{1,2}):(\d{2})(?=\s)/i, m => { if (+m[1] > 23 || +m[2] > 59) return false; out.reminder = `${pad(+m[1])}:${m[2]}`; });
    if (!out.reminder) take(/\sa\s+las?\s+(\d{1,2})(?:\s*(?:h|horas))?(?=\s)/i, m => { if (+m[1] > 23) return false; out.reminder = `${pad(+m[1])}:00`; });
    s = s.replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_, sp, name) => {
      const g = db.tags.find(x => norm(x.title) === norm(name));
      if (g) { if (!out.tags.includes(g.id)) out.tags.push(g.id); } else if (!out.newTags.includes(name)) out.newTags.push(name);
      return ' ';
    });
    if (out.reminder && !out.when) out.when = 'today';
    out.title = s.replace(/\s+/g, ' ').trim();
    return out;
  }
  const whenText = w => w === 'today' ? 'Hoy' : w === 'evening' ? 'Esta noche' : w === 'someday' ? 'Algún día' : fmtLong(w);
  function quickChips(p) {
    const c = [];
    if (p.kind) c.push(`<span class="qc k-${p.kind}">${icon(KIND_ICON[p.kind])}${KINDS[p.kind]}</span>`);
    if (p.when) c.push(`<span class="qc">${icon(p.when === 'evening' ? 'moon' : p.when === 'someday' ? 'someday' : 'today')}${esc(whenText(p.when))}</span>`);
    if (p.reminder) c.push(`<span class="qc">${icon('bell')}${p.reminder}</span>`);
    p.tags.forEach(id => c.push(`<span class="qc">${icon('tag')}${esc(TAG(id).title)}</span>`));
    p.newTags.forEach(n => c.push(`<span class="qc">${icon('tag')}${esc(n)} · nueva</span>`));
    return c.join('') + `<span class="qc-hint">${c.length ? 'Pulsa Intro para añadir' : 'Pulsa Intro para añadir · prueba «mañana», «viernes 18:00», «#casa» u «objetivo: …»'}</span>`;
  }
  function quickAddHTML() {
    return `<div class="qa"><span class="qa-ic">${icon('plus')}</span><input class="qa-in" placeholder="Añadir tarea…  (ej.: llamar a Ana mañana 10:00 #trabajo)" enterkeyhint="done" aria-label="Añadir tarea" value="${esc(ui.qaText)}"><div class="qa-prev"></div></div>`;
  }
  function bindQuickAdd() {
    const inp = $('#main .qa-in'); if (!inp) return;
    const box = inp.closest('.qa'), prev = $('.qa-prev', box);
    const show = () => { ui.qaText = inp.value; const has = !!inp.value.trim(); box.classList.toggle('has', has); prev.innerHTML = has ? quickChips(parseQuick(inp.value)) : ''; };
    inp.addEventListener('input', show);
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); if (inp.value.trim()) quickCreate(inp.value); }
      else if (e.key === 'Escape') { e.stopPropagation(); inp.value = ''; show(); inp.blur(); }
    });
    show();
    if (ui.qaFocus) { ui.qaFocus = false; inp.focus(); }
  }
  function placeLabel(t) {
    const tk = todayKey();
    if (t.when) return t.when <= tk ? (t.evening ? 'Esta noche' : 'Hoy') : fmtLong(t.when);
    if (t.start === 'someday') return 'Algún día';
    if (t.projectId && P(t.projectId)) return ptitle(P(t.projectId));
    if (t.areaId && A(t.areaId)) return A(t.areaId).title;
    return t.start === 'inbox' ? 'Bandeja de entrada' : 'Cuando sea';
  }
  function quickCreate(text) {
    const p = parseQuick(text);
    if (!p.title) { toast('Escribe también qué tienes que hacer'); return; }
    snapshot();
    const t = Object.assign(newTaskObj(), contextDefaults());
    t.title = p.title;
    if (p.kind) t.kind = p.kind;
    p.newTags.forEach(n => { const g = { id: uid(), title: n }; db.tags.push(g); p.tags.push(g.id); });
    t.tags = [...new Set([...(t.tags || []), ...p.tags])];
    if (p.when) setWhen(t, p.when);
    if (p.reminder) { t.reminder = p.reminder; requestNotif(); }
    normalize(t);
    db.tasks.push(t);
    ui.qaText = ''; ui.qaFocus = true;
    save(); render();
    toast('Añadida en ' + placeLabel(t), { label: 'Deshacer', fn: undo });
  }

  // ================= Tarjeta de Hoy, celebración, pestañas =================
  function todaySub() {
    const tk = todayKey(); const left = todayItems().length;
    const done = db.tasks.filter(t => t.status === 'done' && !t.trashed && t.completedAt && toKey(new Date(t.completedAt)) === tk).length;
    const total = left + done; const pct = total ? Math.round(done / total * 100) : 0;
    const d = new Date(); const h = d.getHours();
    const hi = h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
    const msg = !total ? 'No tienes nada programado para hoy.' : left === 0 ? '¡Todo listo por hoy! 🎉' : `${done} de ${total} hechas · ${left === 1 ? 'te queda 1' : `te quedan ${left}`}`;
    return `<div class="today-card"><div class="tc-top"><span class="tc-hi">${hi}</span><span class="tc-date">${cap(DOW[d.getDay()])}, ${d.getDate()} de ${MON[d.getMonth()]}</span></div>${total ? `<div class="pbar"><span style="width:${pct}%"></span></div>` : ''}<div class="tc-msg">${msg}</div></div>`;
  }
  function celebrate() {
    const box = document.createElement('div'); box.className = 'confetti';
    const cols = ['#5b5bd6', '#f08c00', '#30a46c', '#d6409f', '#12a594', '#d99a00'];
    for (let i = 0; i < 44; i++) {
      const s = document.createElement('i');
      s.style.left = (Math.random() * 100) + '%'; s.style.background = cols[i % cols.length];
      s.style.animationDelay = (Math.random() * 0.35) + 's';
      s.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px'); s.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      box.appendChild(s);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 2600);
    post({ type: 'haptic' });
  }
  const TABS = [['inbox', 'Bandeja', 'inbox'], ['today', 'Hoy', 'today'], ['upcoming', 'Próximo', 'upcoming'], ['map', 'Mapa', 'map'], ['home', 'Listas', 'list2']];
  function renderTabbar() {
    const tb = $('#tabbar'); if (!tb) return;
    const v = route().view; const inN = qInbox().length, tN = todayItems().length;
    tb.innerHTML = TABS.map(([k, l, ic]) => {
      const on = v === k || (k === 'home' && !TABS.some(x => x[0] === v));
      const n = k === 'inbox' ? inN : k === 'today' ? tN : 0;
      return `<a href="#/${k === 'home' ? '' : k}" class="tb ${on ? 'on' : ''}">${icon(ic)}<span>${l}</span>${n ? `<b>${n}</b>` : ''}</a>`;
    }).join('');
  }

  // ================= Selectores: estilo, dependencias, guía =================
  function pickStyle(o, withEmoji, cb) {
    const m = openModal(`<div class="pick"><div class="m-head"><h3>${withEmoji ? 'Color e icono' : 'Color'}</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="swatches">${PALETTE.map(([k, c]) => `<button class="sw-c ${o.color === k ? 'on' : ''}" data-col="${k}" style="background:${c}" aria-label="${k}"></button>`).join('')}<button class="sw-c none ${!o.color ? 'on' : ''}" data-col="" aria-label="Sin color">${icon('close')}</button></div>
      ${withEmoji ? `<div class="emojis">${EMOJIS.map(e => `<button class="emo ${o.emoji === e ? 'on' : ''}" data-emo="${e}">${e}</button>`).join('')}<button class="emo none ${!o.emoji ? 'on' : ''}" data-emo="" aria-label="Sin icono">${icon('close')}</button></div>` : ''}
      <button class="btn primary wide" data-x>Listo</button></div>`, 'pickm');
    m.el.addEventListener('click', e => {
      const c = e.target.closest('[data-col]'), em = e.target.closest('[data-emo]');
      if (c) { o.color = c.dataset.col; $$('[data-col]', m.el).forEach(b => b.classList.toggle('on', b === c)); cb(); }
      if (em) { o.emoji = em.dataset.emo; $$('[data-emo]', m.el).forEach(b => b.classList.toggle('on', b === em)); cb(); }
    });
  }
  function pickDeps(t, cb) {
    const sel = new Set(t.requires);
    const same = x => t.projectId && x.projectId === t.projectId ? 0 : 1;
    const cands = db.tasks.filter(x => x.id !== t.id && !x.trashed && (x.status === 'open' || sel.has(x.id)) && !(x.requires || []).includes(t.id))
      .sort((a, b) => same(a) - same(b) || byOrder(a, b));
    const m = openModal(`<div class="pick"><div class="m-head"><h3>Depende de…</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <p class="hint">Esta tarea quedará bloqueada hasta que completes las que marques aquí.</p>
      <input class="field" placeholder="Buscar tarea…" aria-label="Buscar tarea"><div class="tp-list dep-list"></div><button class="btn primary wide" data-x>Listo</button></div>`, 'pickm');
    const list = $('.dep-list', m.el), inp = $('input', m.el);
    const draw = () => {
      const q = norm(inp.value.trim());
      list.innerHTML = cands.filter(x => !q || norm(x.title).includes(q)).slice(0, 80).map(x => `<button class="tp-i ${sel.has(x.id) ? 'on' : ''}" data-tid="${x.id}">${icon(KIND_ICON[x.kind])}<span>${esc(x.title || 'Nueva tarea')}<small>${esc(parentLabel(x))}</small></span><span class="tp-ck">${icon('check')}</span></button>`).join('') || '<p class="hint">No hay otras tareas pendientes.</p>';
    };
    list.addEventListener('click', e => { const b = e.target.closest('[data-tid]'); if (!b) return; const id = b.dataset.tid; sel.has(id) ? sel.delete(id) : sel.add(id); draw(); cb([...sel]); });
    inp.addEventListener('input', draw); draw();
  }
  function openHelp() {
    const g = (ic, col, title, text) => `<div class="hg"><span class="hg-ic c-${col}">${icon(ic)}</span><div><b>${title}</b><p>${text}</p></div></div>`;
    openModal(`<div class="settings help"><div class="m-head"><h2>Guía rápida</h2><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="help-g">
        ${g('plus', 'inbox', 'Añade en segundos', 'Escribe en la barra «Añadir tarea» y pulsa Intro. Entiende fechas, horas y etiquetas: «llamar a Ana mañana 10:00 #trabajo», «viernes», «en 3 días», «25/12», «objetivo: correr 10 km».')}
        ${g('today', 'today', 'Planifica tu día', 'Hoy reúne lo que toca hoy y lo que dejas para esta noche. Próximo es tu calendario y Algún día guarda las ideas para más adelante.')}
        ${g('map', 'map', 'Mapas mentales', 'Mira cada proyecto como un mapa con sus objetivos, requisitos y tareas. Arrastra para moverte, pellizca o usa + y − para el zoom y toca + en una rama para añadir.')}
        ${g('target', 'goal', 'Objetivos y requisitos', 'Al abrir una tarea elige si es Tarea, Objetivo o Requisito. Con «Depende de» queda bloqueada hasta que completes otras.')}
        ${g('check', 'logbook', 'Gestos en el móvil', 'Desliza una tarea a la derecha para completarla y a la izquierda para cambiar su fecha. Mantén pulsado para arrastrarla.')}
        ${g('palette', 'project', 'Hazlo tuyo', 'Dale a cada proyecto un color y un icono desde su menú ···. Cambia a modo oscuro en Ajustes.')}
      </div><button class="btn primary wide" data-x>¡Entendido!</button></div>`, 'sheet');
  }

  // ================= Mapa mental =================
  const NS = { root: [240, 66], area: [200, 52], project: [216, 56], branch: [180, 44], task: [236, 54], check: [200, 36] };
  const MGAP = 12, HGAP = 54;
  const mapViews = new Map();
  const isCol = n => n.children.length > 0 && n.type !== 'root' && (!!n.defCol !== ui.mapToggled.has(n.id));
  function whenShort(t) {
    if (t.when) return t.when <= todayKey() ? (t.evening ? 'Esta noche' : 'Hoy') : fmtDate(t.when);
    return t.start === 'someday' ? 'Algún día' : '';
  }
  function taskNode(t, color) {
    const done = t.status !== 'open';
    const sub = [done ? '' : whenShort(t), t.deadline && !done ? 'Límite ' + fmtDate(t.deadline) : '', t.checklist.length ? `${t.checklist.filter(c => c.done).length}/${t.checklist.length} pasos` : ''].filter(Boolean).join(' · ');
    return {
      id: 't' + t.id, type: 'task', kind: t.kind, title: t.title || 'Nueva tarea', sub, done, canceled: t.status === 'canceled', blocked: isBlocked(t),
      ref: t.id, color, defCol: true,
      children: t.checklist.map(c => ({ id: 'c' + c.id, type: 'check', kind: 'task', title: c.title || 'Elemento', done: c.done, ref: t.id, cid: c.id, color, children: [] })),
    };
  }
  function projectBranches(p, color) {
    const items = db.tasks.filter(t => t.projectId === p.id && !t.trashed && t.status !== 'canceled' && (ui.mapShowDone || t.status === 'open')).sort(byOrder);
    const prog = xs => xs.length ? `${xs.filter(x => x.status === 'done').length} de ${xs.length} hechos` : '';
    const goals = items.filter(t => t.kind === 'goal'), reqs = items.filter(t => t.kind === 'req'), tasks = items.filter(t => t.kind === 'task');
    const kids = [
      { id: 'g' + p.id, type: 'branch', kind: 'goal', title: 'Objetivos', sub: prog(goals) || 'Toca + para añadir uno', color: 'var(--c-goal)', add: { projectId: p.id, kind: 'goal' }, children: goals.map(t => taskNode(t, 'var(--c-goal)')) },
      { id: 'r' + p.id, type: 'branch', kind: 'req', title: 'Requisitos', sub: prog(reqs) || 'Lo que necesitas', color: 'var(--c-req)', add: { projectId: p.id, kind: 'req' }, children: reqs.map(t => taskNode(t, 'var(--c-req)')) },
    ];
    const heads = db.headings.filter(h => h.projectId === p.id).sort(byOrder);
    const hids = new Set(heads.map(h => h.id));
    const loose = tasks.filter(t => !t.headingId || !hids.has(t.headingId));
    if (loose.length || !heads.length) kids.push({ id: 'k' + p.id, type: 'branch', kind: 'task', title: 'Tareas', sub: prog(loose) || 'Pasos para lograrlo', color, add: { projectId: p.id }, children: loose.map(t => taskNode(t, color)) });
    heads.forEach(h => {
      const hs = tasks.filter(t => t.headingId === h.id);
      kids.push({ id: 'h' + h.id, type: 'branch', kind: 'task', title: h.title || 'Encabezado', sub: prog(hs) || 'Sin tareas', color, add: { projectId: p.id, headingId: h.id }, children: hs.map(t => taskNode(t, color)) });
    });
    return kids;
  }
  function projectNodeOf(p, type) {
    const color = projColor(p); const { done, total } = projectProgress(p);
    return { id: 'p' + p.id, type, title: ptitle(p), sub: total ? `${done} de ${total} completadas` : 'Sin tareas todavía', pct: total ? done / total : 0, color, ref: p.id, defCol: type === 'project', children: projectBranches(p, color) };
  }
  function buildMapTree(r) {
    if (r.id) { const p = P(r.id); return p ? projectNodeOf(p, 'root') : null; }
    const kids = [];
    const inbox = qInbox();
    if (inbox.length) kids.push({ id: 'inbox', type: 'branch', kind: 'inbox', title: 'Bandeja de entrada', sub: `${inbox.length} sin organizar`, color: 'var(--c-inbox)', defCol: true, add: { start: 'inbox' }, children: inbox.map(t => taskNode(t, 'var(--c-inbox)')) });
    sortedAreas().forEach(a => {
      const col = areaColor(a);
      const projs = areaProjects(a.id);
      const loose = activeTasks().filter(t => !t.projectId && t.areaId === a.id).sort(byOrder);
      const ch = projs.map(p => projectNodeOf(p, 'project'));
      if (loose.length) ch.push({ id: 'al' + a.id, type: 'branch', kind: 'task', title: 'Tareas sueltas', sub: `${loose.length} pendientes`, color: col, defCol: true, add: { areaId: a.id }, children: loose.map(t => taskNode(t, col)) });
      kids.push({ id: 'a' + a.id, type: 'area', title: a.title || 'Nueva área', sub: `${projs.length} ${projs.length === 1 ? 'proyecto' : 'proyectos'}`, color: col, ref: a.id, addProject: a.id, children: ch });
    });
    const lp = looseProjects();
    if (lp.length) kids.push({ id: 'lp', type: 'area', title: 'Otros proyectos', sub: `${lp.length} ${lp.length === 1 ? 'proyecto' : 'proyectos'}`, color: 'var(--c-project)', addProject: '', children: lp.map(p => projectNodeOf(p, 'project')) });
    return { id: 'root', type: 'root', title: 'Mi mapa', sub: `${todayItems().length} para hoy · ${db.projects.filter(projOpen).length} proyectos`, color: 'var(--accent)', children: kids };
  }
  function layoutMap(root, oneSide) {
    const meas = n => {
      const h = NS[n.type][1];
      if (isCol(n) || !n.children.length) return (n._sh = h);
      const c = n.children.reduce((s, k) => s + meas(k), 0) + MGAP * (n.children.length - 1);
      return (n._sh = Math.max(h, c));
    };
    const place = (n, x, top, dir) => {
      const [w, h] = NS[n.type];
      n._w = w; n._h = h; n._dir = dir; n._x = dir === 1 ? x : x - w; n._y = top + (n._sh - h) / 2;
      if (isCol(n) || !n.children.length) return;
      const tot = n.children.reduce((s, k) => s + k._sh, 0) + MGAP * (n.children.length - 1);
      let y = top + (n._sh - tot) / 2;
      const nx = dir === 1 ? x + w + HGAP : x - w - HGAP;
      n.children.forEach(k => { place(k, nx, y, dir); y += k._sh + MGAP; });
    };
    const [rw, rh] = NS.root;
    Object.assign(root, { _w: rw, _h: rh, _x: -rw / 2, _y: -rh / 2, _dir: 0 });
    const kids = root.children; kids.forEach(meas);
    let right = kids, left = [];
    if (!oneSide && kids.length > 1) {
      const total = kids.reduce((s, k) => s + k._sh + MGAP, 0); let acc = 0; right = []; left = [];
      kids.forEach(k => { if (acc < total / 2 || !right.length) { right.push(k); acc += k._sh + MGAP; } else left.push(k); });
    }
    const stack = (arr, dir) => {
      const tot = arr.reduce((s, k) => s + k._sh, 0) + MGAP * Math.max(0, arr.length - 1);
      let y = -tot / 2; const x = dir === 1 ? rw / 2 + HGAP : -rw / 2 - HGAP;
      arr.forEach(k => { place(k, x, y, dir); y += k._sh + MGAP; });
    };
    stack(right, 1); stack(left, -1);
  }
  function renderMap(r) {
    const main = $('#main');
    const tree = buildMapTree(r);
    if (!tree) { location.replace('#/map'); return; }
    const p = r.id ? P(r.id) : null;
    layoutMap(tree, isMobile());
    const nodes = [], links = [];
    const walk = (n, par) => { nodes.push(n); if (par) links.push([par, n]); if (!isCol(n)) n.children.forEach(c => walk(c, n)); };
    walk(tree, null);
    const byId = new Map(nodes.map(n => [n.id, n]));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(n => { minX = Math.min(minX, n._x); minY = Math.min(minY, n._y); maxX = Math.max(maxX, n._x + n._w); maxY = Math.max(maxY, n._y + n._h); });
    const PADM = 70, ox = -minX + PADM, oy = -minY + PADM, W = maxX - minX + PADM * 2, Hh = maxY - minY + PADM * 2;
    const linkSVG = ([a, b]) => {
      const dir = b._dir || 1;
      const x1 = (dir === 1 ? a._x + a._w : a._x) + ox, y1 = a._y + a._h / 2 + oy;
      const x2 = (dir === 1 ? b._x : b._x + b._w) + ox, y2 = b._y + b._h / 2 + oy;
      const mx = (x1 + x2) / 2;
      return `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" stroke="${b.color}" stroke-width="${a.type === 'root' ? 3.5 : a.type === 'task' ? 1.5 : 2.4}" fill="none" stroke-linecap="round" opacity="${b.done ? 0.45 : 0.85}"/>`;
    };
    const deps = [];
    nodes.filter(n => n.type === 'task').forEach(n => {
      (T(n.ref).requires || []).forEach(id => {
        const a = byId.get('t' + id); if (!a) return;
        const ax = a._x + a._w / 2, bx = n._x + n._w / 2;
        let d;
        if (Math.abs(ax - bx) < 30) {
          const x1 = a._x + a._w + ox, y1 = a._y + a._h / 2 + oy, x2 = n._x + n._w + ox, y2 = n._y + n._h / 2 + oy;
          d = `M${x1},${y1} C${x1 + 60},${y1} ${x2 + 60},${y2} ${x2 + 4},${y2}`;
        } else {
          const x1 = (ax < bx ? a._x + a._w : a._x) + ox, y1 = a._y + a._h / 2 + oy, x2 = (ax < bx ? n._x : n._x + n._w) + ox, y2 = n._y + n._h / 2 + oy;
          const mx = (x1 + x2) / 2; d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
        }
        deps.push(`<path class="dep" d="${d}" marker-end="url(#arr)"/>`);
      });
    });
    const nodeHTML = n => {
      const col = isCol(n);
      const cls = ['mn', 'mn-' + n.type, n.kind ? 'k-' + n.kind : '', n.done ? 'done' : '', n.blocked ? 'blocked' : ''].join(' ');
      const tog = n.children.length && n.type !== 'root' ? `<button class="mn-tog ${n._dir === -1 ? 'l' : 'r'}" data-mtog aria-label="${col ? 'Expandir' : 'Contraer'}">${col ? n.children.length : icon('minus')}</button>` : '';
      const check = n.type === 'task' || n.type === 'check' ? `<button class="mcb k-${n.kind || 'task'} ${n.done ? 'on' : ''}" data-mcb aria-label="Completar">${icon(n.canceled ? 'close' : 'check')}</button>` : '';
      let ic = '';
      if (n.type === 'branch') ic = icon(n.kind === 'goal' ? 'target' : n.kind === 'req' ? 'req' : n.kind === 'inbox' ? 'inbox' : 'heading');
      else if (n.type === 'area') ic = icon('area');
      else if (n.pct != null) ic = pieSVG(n.pct, '', n.type === 'root' ? '#fff' : n.color);
      else if (n.type === 'root') ic = icon('map');
      const add = n.add || n.addProject != null ? `<button class="mn-add" data-madd aria-label="Añadir">${icon('plus')}</button>` : '';
      return `<div class="${cls}" data-nid="${n.id}" style="left:${n._x + ox}px;top:${n._y + oy}px;width:${n._w}px;height:${n._h}px;--c:${n.color || 'var(--accent)'}" title="${esc(n.title)}">${check}${ic ? `<span class="mn-ic">${ic}</span>` : ''}<div class="mn-body"><div class="mn-t">${esc(n.title)}</div>${n.sub ? `<div class="mn-s">${esc(n.sub)}</div>` : ''}</div>${n.blocked ? `<span class="mn-lock" title="Bloqueada">${icon('lock')}</span>` : ''}${add}${tog}</div>`;
    };
    const empty = !p && !db.projects.some(projOpen) && !db.areas.length;
    main.innerHTML = `<div class="map-view">
      <div class="map-top">
        ${isMobile() && p ? `<button class="back" data-a="mapback">${icon('back')}<span>Mapa</span></button>` : ''}
        <div class="map-title"><span class="vh-ic">${p ? (p.emoji ? `<span class="vh-emo">${p.emoji}</span>` : pie(p, 'big')) : `<span class="c-map">${icon('map')}</span>`}</span><h1>${p ? esc(p.title || 'Nuevo proyecto') : 'Mapa mental'}</h1></div>
        <div class="vh-acts">${p ? segToggle('map', p.id) : ''}<button class="icon-btn" data-a="mapmenu" aria-label="Opciones del mapa">${icon('more')}</button></div>
      </div>
      <div class="map-legend"><span class="lg k-goal">${icon('target')}Objetivo</span><span class="lg k-req">${icon('req')}Requisito</span><span class="lg k-task">${icon('check')}Tarea</span><span class="lg lock">${icon('lock')}Bloqueada</span><span class="lg dep-l"><i></i>Depende de</span><span class="lg-hint">${p ? 'Toca una tarea para abrirla · + para añadir' : 'Toca un proyecto para ver su mapa'}</span></div>
      <div class="map-canvas">
        <div class="map-stage" style="width:${W}px;height:${Hh}px">
          <svg class="map-links" width="${W}" height="${Hh}" aria-hidden="true"><defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="var(--muted)"/></marker></defs>${links.map(linkSVG).join('')}${deps.join('')}</svg>
          ${nodes.map(nodeHTML).join('')}
        </div>
        ${empty ? `<div class="map-empty">${icon('map')}<p>Crea un proyecto o un área y aparecerá aquí como un mapa.</p><button class="btn primary" data-a="newproject">${icon('plus')}Nuevo proyecto</button></div>` : ''}
      </div>
      <div class="map-zoom"><button class="icon-btn" data-z="out" aria-label="Alejar">${icon('minus')}</button><span class="mz-v"></span><button class="icon-btn" data-z="in" aria-label="Acercar">${icon('plus')}</button><button class="icon-btn" data-z="fit" aria-label="Ajustar a la pantalla">${icon('fit')}</button></div>
    </div>`;

    const canvas = $('.map-canvas', main), stage = $('.map-stage', main), zv = $('.mz-v', main);
    const key = (location.hash || '#/map') + (isMobile() ? '|m' : '|d');
    let vs = mapViews.get(key);
    const apply = () => { stage.style.transform = `translate(${vs.rx - ox * vs.s}px, ${vs.ry - oy * vs.s}px) scale(${vs.s})`; zv.textContent = Math.round(vs.s * 100) + '%'; };
    const fit = () => {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      const s = Math.max(isMobile() ? 0.6 : 0.72, Math.min(1, Math.min(cw / W, ch / Hh)));
      const rcx = tree._x + ox + tree._w / 2, rcy = tree._y + oy + tree._h / 2;
      const tx = W * s <= cw ? (cw - W * s) / 2 : (isMobile() ? 12 - (tree._x + ox - PADM) * s : cw / 2 - rcx * s);
      const ty = Hh * s <= ch ? (ch - Hh * s) / 2 : ch / 2 - rcy * s;
      vs = { s, rx: tx + ox * s, ry: ty + oy * s }; mapViews.set(key, vs); apply();
    };
    if (vs) apply(); else fit();
    const zoomAt = (f, cx, cy) => {
      const ns = Math.min(2.5, Math.max(0.25, vs.s * f)); const k = ns / vs.s;
      vs.rx = cx - (cx - vs.rx) * k; vs.ry = cy - (cy - vs.ry) * k; vs.s = ns; apply();
    };
    $('.map-zoom', main).addEventListener('click', e => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      const cx = canvas.clientWidth / 2, cy = canvas.clientHeight / 2;
      if (b.dataset.z === 'in') zoomAt(1.25, cx, cy); else if (b.dataset.z === 'out') zoomAt(0.8, cx, cy); else fit();
    });
    const toggleNode = n => { ui.mapToggled.has(n.id) ? ui.mapToggled.delete(n.id) : ui.mapToggled.add(n.id); renderMain(); };
    const nodeClick = target => {
      const el = target.closest('.mn'); if (!el) return;
      const n = byId.get(el.dataset.nid); if (!n) return;
      if (target.closest('[data-mtog]')) { toggleNode(n); return; }
      if (target.closest('[data-madd]')) {
        if (n.addProject != null) createProject(n.addProject || null);
        else { if (isCol(n)) ui.mapToggled.has(n.id) ? ui.mapToggled.delete(n.id) : ui.mapToggled.add(n.id); createTask(Object.assign({ start: 'anytime' }, n.add)); }
        return;
      }
      if (target.closest('[data-mcb]')) {
        const t = T(n.ref); if (!t) return;
        snapshot();
        if (n.type === 'check') { const c = t.checklist.find(x => x.id === n.cid); if (c) c.done = !c.done; }
        else if (t.status === 'open') { completeTask(t); post({ type: 'haptic' }); } else reopenTask(t);
        save(); render(); return;
      }
      if (n.type === 'task' || n.type === 'check') openTask(n.ref);
      else if (n.type === 'project') location.hash = '#/map/' + n.ref;
      else if (n.type === 'root' && p) location.hash = '#/project/' + p.id;
      else if (n.children.length) toggleNode(n);
      else if (n.add) createTask(Object.assign({ start: 'anytime' }, n.add));
      else if (n.type === 'area' && n.ref) location.hash = '#/area/' + n.ref;
    };
    const pts = new Map(); let pan = null, pinch = null, moved = false, downTarget = null;
    canvas.addEventListener('pointerdown', e => {
      if (e.target.closest('.map-empty')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* sin captura */ }
      if (pts.size === 1) { pan = { x: e.clientX, y: e.clientY, rx: vs.rx, ry: vs.ry }; moved = false; downTarget = e.target; }
      else if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: vs.s }; moved = true; }
    });
    canvas.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()]; const rect = canvas.getBoundingClientRect();
        zoomAt((pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d) / vs.s, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
        return;
      }
      if (!pan) return;
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (!moved && Math.hypot(dx, dy) > 6) { moved = true; canvas.classList.add('panning'); }
      if (moved) { vs.rx = pan.rx + dx; vs.ry = pan.ry + dy; apply(); }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 1) { const [a] = [...pts.values()]; pan = { x: a.x, y: a.y, rx: vs.rx, ry: vs.ry }; return; }
      canvas.classList.remove('panning');
      const tgt = downTarget; pan = null; downTarget = null;
      if (!moved && e.type === 'pointerup' && tgt) nodeClick(tgt);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
      else { vs.rx -= e.deltaX; vs.ry -= e.deltaY; apply(); }
    }, { passive: false });
  }
  function mapMenu(anchor) {
    const r = route(); const p = r.id && P(r.id);
    const full = buildMapTree(r); const all = [];
    const walk = n => { all.push(n); n.children.forEach(walk); };
    if (full) walk(full);
    const items = [
      { label: 'Expandir todo', icon: 'plus', fn: () => { ui.mapToggled = new Set(all.filter(n => n.defCol && n.children.length && n.type !== 'check').map(n => n.id)); renderMain(); } },
      { label: 'Contraer todo', icon: 'minus', fn: () => { ui.mapToggled = new Set(all.filter(n => !n.defCol && n.children.length && n.type !== 'root').map(n => n.id)); renderMain(); } },
      { label: ui.mapShowDone ? 'Ocultar completadas' : 'Mostrar completadas', icon: 'logbook', fn: () => { ui.mapShowDone = !ui.mapShowDone; renderMain(); } },
      { label: 'Centrar el mapa', icon: 'fit', fn: () => { mapViews.delete((location.hash || '#/map') + (isMobile() ? '|m' : '|d')); renderMain(); } },
    ];
    if (p) items.push('-',
      { label: 'Ver como lista', icon: 'list2', fn: () => { location.hash = '#/project/' + p.id; } },
      { label: 'Color e icono…', icon: 'palette', fn: () => { snapshot(); pickStyle(p, true, () => { save(); render(); }); } },
      { label: 'Añadir encabezado', icon: 'heading', fn: () => { snapshot(); db.headings.push({ id: uid(), projectId: p.id, title: 'Nueva fase', order: Date.now() }); save(); render(); toast('Encabezado añadido: cámbiale el nombre desde la vista de lista'); } });
    items.push('-', { label: 'Guía rápida', icon: 'help', fn: openHelp });
    openMenu(anchor, items);
  }

  // ================= Nube: cuentas, sincronización y proyectos compartidos =================
  const CFG = window.SERENO_CLOUD || {};
  const cloudOn = () => !!(CFG.url && CFG.key);
  const AUTH_KEY = 'sereno.auth';
  let auth = null;
  try { auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { auth = null; }
  function setAuth(a) {
    auth = a;
    try { if (a) localStorage.setItem(AUTH_KEY, JSON.stringify(a)); else localStorage.removeItem(AUTH_KEY); } catch (e) { /* sin almacenamiento */ }
  }
  const me = () => (cloudOn() && auth && auth.user) || null;
  const hashStr = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h.toString(36); };
  const newCode = () => { const a = new Uint8Array(14); crypto.getRandomValues(a); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); };
  const shareBase = () => (native || !/^https?:$/.test(location.protocol)) ? (CFG.site || '') : location.origin + location.pathname;
  const shareLink = code => shareBase() + '#/join/' + code;
  const sessionOf = (s, prev) => ({
    access_token: s.access_token, refresh_token: s.refresh_token,
    expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
    user: { id: s.user.id, email: s.user.email, name: (prev && prev.user && prev.user.name) || '' },
  });

  async function sb(path, opt = {}) {
    if (!cloudOn()) throw new Error('La nube no está configurada');
    const h = { apikey: CFG.key, 'Content-Type': 'application/json' };
    if (opt.prefer) h.Prefer = opt.prefer;
    if (opt.auth !== false && auth) { await freshAuth(); if (auth) h.Authorization = 'Bearer ' + auth.access_token; }
    let res;
    try { res = await fetch(CFG.url.replace(/\/+$/, '') + path, { method: opt.method || 'GET', headers: h, body: opt.body === undefined ? undefined : JSON.stringify(opt.body) }); }
    catch (e) { throw new Error('Sin conexión'); }
    const txt = await res.text(); let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
    if (!res.ok) {
      if (res.status === 401 && opt.auth !== false && auth && !opt.retried) { auth.expires_at = 0; return sb(path, Object.assign({}, opt, { retried: true })); }
      const err = new Error(cloudErr(data, res.status)); err.status = res.status; throw err;
    }
    return data;
  }
  function cloudErr(d, status) {
    const raw = (d && (d.msg || d.message || d.error_description || d.error)) || '';
    if (/invalid login credentials/i.test(raw)) return 'Correo o contraseña incorrectos';
    if (/already registered|already exists/i.test(raw)) return 'Ese correo ya tiene cuenta: pulsa «Ya tengo cuenta»';
    if (/password.*(at least|short|weak)|weak.*password/i.test(raw)) return 'Elige una contraseña más segura (mínimo 6 caracteres)';
    if (/signups? not allowed|signups.*disabled/i.test(raw)) return 'Ahora mismo no se pueden crear cuentas nuevas';
    if (/rate limit|security purposes|too many/i.test(raw)) return 'Demasiados intentos: espera un minuto';
    if (/invalid.*email|email.*invalid/i.test(raw)) return 'Ese correo no parece válido';
    return raw || ('Error ' + status);
  }
  let refreshing = null;
  function freshAuth() {
    if (!auth || auth.expires_at * 1000 - Date.now() > 60000) return Promise.resolve();
    if (!refreshing) {
      refreshing = sb('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: auth.refresh_token } })
        .then(s => setAuth(sessionOf(s, auth)))
        .catch(e => { if (e.status && e.status < 500) { setAuth(null); db.shared = []; save(true); render(); toast('Tu sesión ha caducado. Vuelve a iniciar sesión.'); } })
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  }
  async function setName(name) {
    if (!me()) return;
    const rows = await sb('/rest/v1/profiles?on_conflict=id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { id: me().id, email: me().email, name } });
    auth.user.name = (rows && rows[0] && rows[0].name) || name; setAuth(auth);
  }
  async function logout() {
    try { await sb('/auth/v1/logout', { method: 'POST' }); } catch (e) { /* da igual */ }
    setAuth(null); db.shared = []; db.syncedAt = null; save(true); render();
    toast('Sesión cerrada. Tus tareas siguen en este dispositivo.');
  }
  function acctHTML() {
    if (!cloudOn()) return `<p class="hint">${icon('cloud')} La nube todavía no está conectada. Cuando lo esté podrás iniciar sesión, sincronizar tus dispositivos y compartir proyectos con un enlace.</p>`;
    const u = me();
    if (!u) return `<p class="hint">Crea una cuenta o entra con tu correo para sincronizar el iPhone y la web, y para compartir proyectos con un enlace.</p><button class="btn primary wide" data-s="login">${icon('user')}Crear cuenta o entrar</button>`;
    return `<div class="acct-me"><span class="avatar">${esc((u.name || u.email).charAt(0).toUpperCase())}</span><div><b>${esc(u.name || 'Sin nombre')}</b><small>${esc(u.email)}</small></div></div>
      <div class="tp-new"><input value="${esc(u.name)}" placeholder="Tu nombre visible" aria-label="Tu nombre"><button class="btn sm" data-s="rename">Guardar</button></div>
      <p class="hint">${db.syncedAt ? 'Última sincronización: ' + new Date(db.syncedAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : 'Aún no se ha sincronizado.'}</p>
      <div class="btns"><button class="btn" data-s="syncnow">${icon('restore')}Sincronizar ahora</button><button class="btn" data-s="logout">Cerrar sesión</button></div>`;
  }

  // ---- Inicio de sesión con correo y contraseña ----
  function openLogin(after, mode = 'signup') {
    if (!cloudOn()) { toast('La nube todavía no está conectada'); return; }
    const m = openModal(`<div class="login"><div class="m-head"><h3>Tu cuenta de Sereno</h3><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <div class="seg lg-tabs"><button type="button" data-mode="signup">Crear cuenta</button><button type="button" data-mode="signin">Ya tengo cuenta</button></div>
      <form class="lg-f" novalidate>
        <input class="field" name="name" placeholder="Tu nombre (lo verán quienes compartan contigo)" autocomplete="name" enterkeyhint="next">
        <input class="field" name="email" type="email" placeholder="tu@correo.com" autocomplete="email" inputmode="email" enterkeyhint="next" autocapitalize="off">
        <input class="field" name="password" type="password" placeholder="Contraseña (mínimo 6 caracteres)" autocomplete="new-password" enterkeyhint="go">
        <button class="btn primary wide" type="submit"></button>
        <p class="hint lg-note"></p>
      </form>
      <p class="lg-err" hidden></p></div>`, 'askm loginm');
    const el = m.el, f = $('.lg-f', el), err = $('.lg-err', el), btn = $('[type=submit]', f);
    const fail = msg => { err.textContent = msg; err.hidden = !msg; };
    const setMode = md => {
      mode = md; fail('');
      $$('[data-mode]', el).forEach(b => b.classList.toggle('on', b.dataset.mode === md));
      f.name.hidden = md !== 'signup';
      f.password.autocomplete = md === 'signup' ? 'new-password' : 'current-password';
      f.password.placeholder = md === 'signup' ? 'Elige una contraseña (mínimo 6 caracteres)' : 'Contraseña';
      btn.textContent = md === 'signup' ? 'Crear cuenta' : 'Entrar';
      $('.lg-note', el).textContent = md === 'signup' ? 'Con la misma cuenta entras desde el iPhone y desde la web.' : '¿Es tu primera vez? Pulsa «Crear cuenta».';
    };
    setMode(mode);
    $('.lg-tabs', el).addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });
    setTimeout(() => (mode === 'signup' ? f.name : f.email).focus(), 250);
    f.addEventListener('submit', async e => {
      e.preventDefault(); fail('');
      const email = f.email.value.trim().toLowerCase(), password = f.password.value, name = f.name.value.trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) { fail('Escribe un correo válido'); return; }
      if (password.length < 6) { fail('La contraseña debe tener al menos 6 caracteres'); return; }
      btn.disabled = true; btn.classList.add('busy');
      try {
        const s = mode === 'signup'
          ? await sb('/auth/v1/signup', { method: 'POST', auth: false, body: { email, password, data: name ? { name } : {} } })
          : await sb('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } });
        if (!s || !s.access_token) throw new Error('No se pudo iniciar sesión. Inténtalo de nuevo.');
        setAuth(sessionOf(s));
        try {
          const body = { id: s.user.id, email: s.user.email }; if (name) body.name = name;
          const rows = await sb('/rest/v1/profiles?on_conflict=id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body });
          auth.user.name = (rows && rows[0] && rows[0].name) || name || ''; setAuth(auth);
        } catch (ex) { /* el perfil es opcional */ }
        m.close(); toast('¡Hola' + (me().name ? ', ' + me().name : '') + '! Sesión iniciada');
        await cloudSync({ first: true }); await refreshShared(); render();
        if (after) after();
      } catch (ex) { fail(ex.message); btn.disabled = false; btn.classList.remove('busy'); }
    });
  }

  // ---- Sincronización personal (última versión gana; pregunta si hay conflicto) ----
  let syncBusy = false;
  const cloudSoon = debounce(() => { cloudSync(); }, 2500);
  async function cloudSync(opt = {}) {
    if (!me() || syncBusy) return;
    syncBusy = true;
    try {
      const rows = await sb(`/rest/v1/user_data?select=updated_at&user_id=eq.${me().id}`);
      const remoteAt = rows[0] && rows[0].updated_at;
      const remoteChanged = !!remoteAt && remoteAt !== db.syncedAt;
      if (remoteChanged && (!db.syncedAt || db.dirty)) {
        const useCloud = await ask(db.syncedAt ? 'Hay cambios en otro dispositivo' : 'Ya tienes datos en tu cuenta',
          db.syncedAt ? 'Has cambiado cosas aquí y en otro dispositivo a la vez. ¿Qué versión quieres conservar?' : '¿Quieres usar las tareas guardadas en tu cuenta o subir las de este dispositivo?',
          [{ label: 'Usar las de mi cuenta', value: true, cls: 'primary' }, { label: 'Usar las de este dispositivo', value: false }]);
        if (useCloud === true) await pullPersonal(); else if (useCloud === false) await pushPersonal();
      } else if (remoteChanged) await pullPersonal();
      else if (db.dirty || !remoteAt) await pushPersonal();
      await pushShared();
      await flushProgress();
    } catch (e) { if (opt.manual) toast('No se pudo sincronizar: ' + e.message); }
    finally { syncBusy = false; }
  }
  async function pullPersonal() {
    const rows = await sb(`/rest/v1/user_data?select=data,updated_at&user_id=eq.${me().id}`);
    if (!rows[0]) return;
    const keepShared = db.shared;
    db = sanitize(rows[0].data);
    if (!db.shared.length) db.shared = keepShared;
    db.syncedAt = rows[0].updated_at; db.dirty = false;
    save(true); applyTheme(); render();
    toast('Tareas actualizadas desde tu cuenta');
  }
  async function pushPersonal() {
    const at = new Date().toISOString();
    const prevAt = db.syncedAt;
    db.syncedAt = at; db.dirty = false;
    try {
      const rows = await sb('/rest/v1/user_data?on_conflict=user_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { user_id: me().id, data: db, updated_at: at } });
      if (rows && rows[0]) db.syncedAt = rows[0].updated_at;
      save(true);
    } catch (e) { db.syncedAt = prevAt; db.dirty = true; throw e; }
  }

  // ---- Compartir un proyecto (el dueño mantiene la estructura) ----
  function projSnapshot(p) {
    const tasks = db.tasks.filter(t => t.projectId === p.id && !t.trashed && t.status !== 'canceled').sort(byOrder);
    const ids = new Set(tasks.map(t => t.id));
    return {
      title: p.title || 'Proyecto', emoji: p.emoji || '', color: p.color || '', notes: p.notes || '',
      headings: db.headings.filter(h => h.projectId === p.id).sort(byOrder).map(h => ({ id: h.id, title: h.title })),
      tasks: tasks.map(t => ({ id: t.id, title: t.title, notes: t.notes || '', kind: t.kind || 'task', headingId: t.headingId || null, deadline: t.deadline || null, requires: (t.requires || []).filter(x => ids.has(x)), checklist: t.checklist.map(c => ({ id: c.id, title: c.title })) })),
    };
  }
  async function pushShared() {
    if (!me()) return;
    for (const p of db.projects.filter(x => x.shared && x.shared.owner === me().id)) {
      const snap = projSnapshot(p); const h = hashStr(JSON.stringify(snap));
      if (p.shared.hash === h) continue;
      try {
        await sb(`/rest/v1/shared_projects?id=eq.${p.shared.id}`, { method: 'PATCH', prefer: 'return=minimal', body: { title: snap.title, data: snap, updated_at: new Date().toISOString() } });
        p.shared.hash = h; save(true);
      } catch (e) { /* se reintenta en la próxima sincronización */ }
    }
  }
  async function shareProject(p) {
    if (!cloudOn()) { toast('Para compartir hay que conectar la nube primero'); return; }
    if (!me()) { openLogin(() => shareProject(p)); return; }
    if (!p.shared || p.shared.owner !== me().id) {
      try {
        const snap = projSnapshot(p); const code = newCode();
        const rows = await sb('/rest/v1/shared_projects', { method: 'POST', prefer: 'return=representation', body: { code, title: snap.title, data: snap } });
        await sb('/rest/v1/members', { method: 'POST', prefer: 'return=minimal', body: { project_id: rows[0].id, role: 'owner' } });
        p.shared = { id: rows[0].id, code, owner: me().id, hash: hashStr(JSON.stringify(snap)) };
        save(); render();
      } catch (e) { toast('No se pudo compartir: ' + e.message); return; }
    }
    openShareSheet(p);
  }
  function openShareSheet(p) {
    const link = shareLink(p.shared.code);
    const m = openModal(`<div class="settings share"><div class="m-head"><h2>Compartir</h2><button class="icon-btn" data-x aria-label="Cerrar">${icon('close')}</button></div>
      <p class="hint">Quien abra este enlace entra con <b>su propia cuenta</b>: verá los objetivos, requisitos y tareas de «${esc(ptitle(p))}» y marcará <b>su propio avance</b>. Solo tú puedes cambiar el proyecto.</p>
      <div class="share-link"><input class="field" readonly value="${esc(link)}" aria-label="Enlace para compartir"><button class="btn primary" data-sh="copy">Copiar</button></div>
      ${navigator.share ? `<button class="btn wide" data-sh="send">${icon('share')}Enviar el enlace…</button>` : ''}
      <section><h3>Participantes</h3><div class="parts"><p class="hint">Cargando…</p></div></section>
      <button class="btn danger wide" data-sh="stop">Dejar de compartir</button></div>`, 'sheet');
    const el = m.el;
    const draw = async () => {
      const box = $('.parts', el);
      try {
        const sid = p.shared.id;
        const [mem, prog] = await Promise.all([
          sb(`/rest/v1/members?select=user_id,role,joined_at&project_id=eq.${sid}&order=joined_at`),
          sb(`/rest/v1/progress?select=user_id,item&done=eq.true&project_id=eq.${sid}`),
        ]);
        const ids = mem.map(x => x.user_id);
        const profs = ids.length ? await sb(`/rest/v1/profiles?select=id,name,email&id=in.(${ids.join(',')})`) : [];
        const taskIds = new Set(projSnapshot(p).tasks.map(t => t.id)); const total = taskIds.size;
        const mine = db.tasks.filter(t => taskIds.has(t.id) && t.status === 'done').length;
        box.innerHTML = mem.map(x => {
          const pr = profs.find(y => y.id === x.user_id) || {};
          const isMe = x.user_id === me().id;
          const done = isMe ? mine : prog.filter(y => y.user_id === x.user_id && taskIds.has(y.item)).length;
          const pct = total ? Math.round(done / total * 100) : 0;
          const nm = isMe ? 'Tú' : (pr.name || pr.email || 'Participante');
          return `<div class="part"><span class="avatar">${esc((isMe ? (me().name || me().email) : nm).charAt(0).toUpperCase())}</span><div class="part-b"><div class="part-t"><b>${esc(nm)}</b>${x.role === 'owner' ? '<small>dueño</small>' : (pr.name && pr.email ? `<small>${esc(pr.email)}</small>` : '')}</div><div class="pbar"><span style="width:${pct}%"></span></div><small>${done} de ${total} · ${pct}%</small></div>${isMe ? '' : `<button class="icon-btn sm" data-kick="${x.user_id}" aria-label="Quitar a ${esc(nm)}" title="Quitar del proyecto">${icon('close')}</button>`}</div>`;
        }).join('') + (mem.length < 2 ? '<p class="hint">Todavía no se ha unido nadie. Envía el enlace para invitar.</p>' : '');
      } catch (e) { box.innerHTML = `<p class="hint">No se pudieron cargar los participantes (${esc(e.message)}).</p>`; }
    };
    draw();
    el.addEventListener('click', async e => {
      const kick = e.target.closest('[data-kick]');
      if (kick) {
        const ok = await ask('¿Quitar a esta persona?', 'Dejará de ver el proyecto y se borrará su avance.', [{ label: 'Quitar', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }]);
        if (ok) { try { await sb(`/rest/v1/members?project_id=eq.${p.shared.id}&user_id=eq.${kick.dataset.kick}`, { method: 'DELETE' }); draw(); } catch (ex) { toast(ex.message); } }
        return;
      }
      const b = e.target.closest('[data-sh]'); if (!b) return;
      if (b.dataset.sh === 'copy') {
        const inp = $('.share-link input', el);
        try { await navigator.clipboard.writeText(link); } catch (ex) { inp.select(); try { document.execCommand('copy'); } catch (ex2) { /* nada */ } }
        toast('Enlace copiado');
      } else if (b.dataset.sh === 'send') {
        try { await navigator.share({ title: ptitle(p), text: `Únete a «${p.title}» en Sereno`, url: link }); } catch (ex) { /* cancelado */ }
      } else if (b.dataset.sh === 'stop') {
        const ok = await ask('¿Dejar de compartir?', 'El enlace dejará de funcionar y los participantes perderán el acceso y su avance. Tu proyecto no cambia.', [{ label: 'Dejar de compartir', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }]);
        if (!ok) return;
        try { await sb(`/rest/v1/shared_projects?id=eq.${p.shared.id}`, { method: 'DELETE' }); delete p.shared; save(); m.close(); render(); toast('Ya no se comparte'); }
        catch (ex) { toast('No se pudo: ' + ex.message); }
      }
    });
  }

  // ---- Unirse con un enlace y avanzar como participante ----
  async function joinProject(code) {
    if (!code) return;
    try {
      const pid = await sb('/rest/v1/rpc/join_project', { method: 'POST', body: { invite: code } });
      const own = db.projects.find(p => p.shared && p.shared.id === pid);
      if (own) { location.replace('#/project/' + own.id); toast('Este proyecto es tuyo'); return; }
      await refreshShared(pid);
      location.replace('#/shared/' + pid);
      toast('¡Te has unido al proyecto!');
    } catch (e) { toast('No se pudo unir: ' + e.message); }
  }
  async function refreshShared(onlyId) {
    if (!me()) return;
    try {
      const uidq = me().id;
      const mem = await sb(`/rest/v1/members?select=project_id&role=eq.member&user_id=eq.${uidq}` + (onlyId ? `&project_id=eq.${onlyId}` : ''));
      const ids = mem.map(x => x.project_id);
      const gone = db.shared.filter(s => (!onlyId || s.id === onlyId) && !ids.includes(s.id));
      if (gone.length) {
        db.shared = db.shared.filter(s => !gone.includes(s));
        toast(gone.length === 1 ? `«${gone[0].title || 'Un proyecto'}» ya no se comparte contigo` : 'Algunos proyectos ya no se comparten contigo');
      }
      if (ids.length) {
        const inq = `in.(${ids.join(',')})`;
        const [projs, prog] = await Promise.all([
          sb(`/rest/v1/shared_projects?select=id,owner_id,title,data,updated_at&id=${inq}`),
          sb(`/rest/v1/progress?select=project_id,item&done=eq.true&user_id=eq.${uidq}&project_id=${inq}`),
        ]);
        const owners = [...new Set(projs.map(x => x.owner_id))];
        const profs = owners.length ? await sb(`/rest/v1/profiles?select=id,name,email&id=in.(${owners.join(',')})`).catch(() => []) : [];
        projs.forEach(sp => {
          let s = db.shared.find(x => x.id === sp.id);
          if (!s) { s = { id: sp.id, progress: {}, pending: {} }; db.shared.push(s); }
          const o = profs.find(x => x.id === sp.owner_id);
          Object.assign(s, { title: sp.title, data: sp.data, owner: o ? (o.name || o.email) : '', updatedAt: sp.updated_at });
          const pr = {};
          prog.filter(x => x.project_id === sp.id).forEach(x => { pr[x.item] = true; });
          Object.entries(s.pending || {}).forEach(([k, v]) => { if (v) pr[k] = true; else delete pr[k]; });
          s.progress = pr;
        });
      }
      save(true);
      renderWhenIdle();
    } catch (e) { /* sin conexión: se usa la copia guardada */ }
  }
  async function flushProgress() {
    if (!me()) return;
    let changed = false;
    for (const s of db.shared) {
      for (const [item, done] of Object.entries(s.pending || {})) {
        try {
          if (done) await sb('/rest/v1/progress?on_conflict=project_id,user_id,item', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { project_id: s.id, user_id: me().id, item, done: true, updated_at: new Date().toISOString() } });
          else await sb(`/rest/v1/progress?project_id=eq.${s.id}&user_id=eq.${me().id}&item=eq.${encodeURIComponent(item)}`, { method: 'DELETE', prefer: 'return=minimal' });
          if (s.pending[item] === done) delete s.pending[item];
          changed = true;
        } catch (e) {
          if (e.status >= 400 && e.status < 500) { delete s.pending[item]; changed = true; } else { if (changed) save(true); return; }
        }
      }
    }
    if (changed) save(true);
  }
  function renderWhenIdle() {
    if (!modals.length) { render(); return; }
    const m = modals[modals.length - 1];
    if (m.idleHooked) return;
    m.idleHooked = true; const prev = m.onClose;
    m.onClose = () => { if (prev) prev(); render(); };
  }
  const flushSoon = debounce(() => { flushProgress(); }, 600);
  const sharedColor = s => PAL[(s.data && s.data.color) || ''] || 'var(--c-project)';
  function sharedStats(s) {
    const ts = (s.data && s.data.tasks) || [];
    const done = ts.filter(t => s.progress && s.progress[t.id]).length;
    return { done, total: ts.length };
  }
  function setProgress(s, item, done) {
    const before = sharedStats(s);
    if (done) s.progress[item] = true; else delete s.progress[item];
    s.pending = s.pending || {}; s.pending[item] = done;
    save(true); render(); flushSoon();
    const after = sharedStats(s);
    if (done && !item.includes(':')) post({ type: 'haptic' });
    if (after.total && after.done === after.total && before.done < before.total) { celebrate(); toast('¡Has completado todo el proyecto! 🎉'); }
  }
  function renderJoin(r) {
    const main = $('#main');
    main.innerHTML = `<div class="view v-join"><div class="join-card"><span class="join-ic">${icon('users')}</span><h1>Te han invitado a un proyecto</h1>
      <p>Únete con tu cuenta para ver sus objetivos, requisitos y tareas, y llevar <b>tu propio avance</b>.</p><div class="join-act"></div></div></div>`;
    const box = $('.join-act', main);
    if (!cloudOn()) { box.innerHTML = '<p class="hint">Esta copia de Sereno no está conectada a la nube, así que no puede abrir invitaciones.</p>'; return; }
    if (!me()) { box.innerHTML = `<button class="btn primary wide" data-a="login">${icon('user')}Crear cuenta o entrar para unirme</button><p class="hint">Solo necesitas un correo y una contraseña.</p>`; return; }
    box.innerHTML = `<button class="btn primary wide" data-join>Unirme como ${esc(me().name || me().email)}</button><a class="btn wide" href="#/">Ahora no</a>`;
    $('[data-join]', box).onclick = e => { e.currentTarget.disabled = true; joinProject(r.id); };
  }
  function renderShared(r) {
    const main = $('#main');
    const s = db.shared.find(x => x.id === r.id);
    if (!s || !s.data) {
      if (me()) { main.innerHTML = `<div class="view"><p class="hint" style="padding:40px 0;text-align:center">Cargando proyecto…</p></div>`; refreshShared(r.id).then(() => { if (!db.shared.some(x => x.id === r.id) && route().id === r.id) location.replace(isMobile() ? '#/' : '#/today'); }); }
      else location.replace(isMobile() ? '#/' : '#/today');
      return;
    }
    const d = s.data; const ts = d.tasks || [];
    const color = sharedColor(s);
    const isDone = id => !!s.progress[id];
    const blockedBy = t => (t.requires || []).filter(id => ts.some(x => x.id === id) && !isDone(id)).map(id => ts.find(x => x.id === id).title);
    const { done, total } = sharedStats(s); const pct = total ? Math.round(done / total * 100) : 0;
    const row = t => {
      const dn = isDone(t.id), bl = blockedBy(t);
      const cl = t.checklist || [];
      return `<div class="row sh-row ${dn ? 'is-done' : ''} ${bl.length ? 'blocked' : ''}">
        <button class="cb k-${t.kind || 'task'} ${dn ? 'is-done' : ''}" data-sitem="${t.id}" aria-label="${dn ? 'Desmarcar' : 'Completar'}">${icon('check')}</button>
        <div class="r-main"><div class="r-title">${esc(t.title || 'Sin título')}</div>
          ${bl.length || t.deadline || cl.length ? `<div class="r-meta">${bl.length ? `<span class="m-kind lock" title="${esc('Antes: ' + bl.join(', '))}">${icon('lock')}Antes: ${esc(bl.join(', '))}</span>` : ''}${t.deadline ? deadlineBadge(t.deadline) : ''}${cl.length ? `<span class="m-i">${icon('list')}${cl.filter(c => isDone(t.id + ':' + c.id)).length}/${cl.length}</span>` : ''}</div>` : ''}
          ${t.notes ? `<div class="sh-notes">${esc(t.notes)}</div>` : ''}
          ${cl.length ? `<div class="sh-cl">${cl.map(c => { const k = t.id + ':' + c.id; return `<button class="sh-ci ${isDone(k) ? 'on' : ''}" data-sitem="${k}"><span class="sh-ck">${icon('check')}</span><span>${esc(c.title || 'Paso')}</span></button>`; }).join('')}</div>` : ''}
        </div></div>`;
    };
    const sec = (title, ic, cls, items) => items.length ? `<section class="group sh-sec"><h3 class="sh-h ${cls}">${icon(ic)}${esc(title)}<small>${items.filter(t => isDone(t.id)).length}/${items.length}</small></h3>${items.map(row).join('')}</section>` : '';
    const heads = d.headings || [];
    const tasks = ts.filter(t => (t.kind || 'task') === 'task');
    const loose = tasks.filter(t => !t.headingId || !heads.some(h => h.id === t.headingId));
    main.innerHTML = `<div class="view v-shared" style="--c:${color}">
      <div class="vh-top">${isMobile() ? `<button class="back" data-a="back">${icon('back')}<span>Listas</span></button>` : `<span class="crumb">${icon('users')}Compartido conmigo</span>`}
        <div class="vh-acts"><button class="icon-btn" data-a="sharedmenu" aria-label="Opciones">${icon('more')}</button></div></div>
      <header class="vh"><span class="vh-ic">${d.emoji ? `<span class="vh-emo">${d.emoji}</span>` : `<span style="color:${color}">${pieSVG(total ? done / total : 0, 'big', color)}</span>`}</span><h1 class="vh-title">${esc(d.title || 'Proyecto')}</h1></header>
      <div class="today-card sh-card"><div class="tc-top"><span class="tc-hi">${pct === 100 ? '¡Completado! 🎉' : 'Tu avance'}</span><span class="tc-date">${s.owner ? 'Compartido por ' + esc(s.owner) : ''}</span></div>
        <div class="pbar"><span style="width:${pct}%;--c:${color}"></span></div><div class="tc-msg">${done} de ${total} completadas · ${pct}%. Tu avance es solo tuyo: los demás no lo cambian.</div></div>
      ${d.notes ? `<p class="sh-pnotes">${esc(d.notes)}</p>` : ''}
      ${sec('Objetivos', 'target', 'k-goal', ts.filter(t => t.kind === 'goal'))}
      ${sec('Requisitos', 'req', 'k-req', ts.filter(t => t.kind === 'req'))}
      ${sec('Tareas', 'check', 'k-task', loose)}
      ${heads.map(h => sec(h.title || 'Sección', 'heading', 'k-task', tasks.filter(t => t.headingId === h.id))).join('')}
      ${!total ? `<div class="empty"><span>${icon('project')}</span><p>El proyecto todavía no tiene tareas.</p></div>` : ''}
    </div>`;
    $('.v-shared', main).addEventListener('click', e => {
      const b = e.target.closest('[data-sitem]'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const k = b.dataset.sitem; setProgress(s, k, !isDone(k));
    });
  }
  function sharedMenu(anchor) {
    const s = db.shared.find(x => x.id === route().id); if (!s) return;
    openMenu(anchor, [
      { label: 'Actualizar', icon: 'restore', fn: async () => { await flushProgress(); await refreshShared(s.id); toast('Actualizado'); } },
      { label: 'Reiniciar mi avance', icon: 'logbook', fn: async () => {
        const ok = await ask('¿Reiniciar tu avance?', 'Se desmarcarán todas tus tareas de este proyecto.', [{ label: 'Reiniciar', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }]);
        if (ok) { Object.keys(s.progress).forEach(k => { s.pending[k] = false; }); s.progress = {}; save(true); render(); flushProgress(); }
      } },
      '-',
      { label: 'Salir del proyecto', icon: 'close', danger: true, fn: async () => {
        const ok = await ask('¿Salir del proyecto?', 'Dejarás de verlo y se borrará tu avance. Podrás volver a unirte con el enlace.', [{ label: 'Salir', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }]);
        if (!ok) return;
        try { await sb(`/rest/v1/members?project_id=eq.${s.id}&user_id=eq.${me().id}`, { method: 'DELETE' }); } catch (e) { toast('No se pudo: ' + e.message); return; }
        db.shared = db.shared.filter(x => x !== s); save(true); location.hash = isMobile() ? '#/' : '#/today'; toast('Has salido del proyecto');
      } },
    ]);
  }

  // ================= Eventos globales =================
  function newInContext() {
    const r = route();
    if (r.view === 'home') { createTask({}); return; }
    createTask(contextDefaults());
  }
  function toggleComplete(id) {
    const t = T(id); if (!t) return;
    snapshot();
    if (t.status === 'open') { completeTask(t); post({ type: 'haptic' }); } else reopenTask(t);
    save();
    const row = $(`#main .row[data-id="${id}"]`);
    if (row) {
      const st = statusCls(t.status);
      row.classList.remove('is-done', 'is-canceled'); if (st) row.classList.add(st);
      const cb = $('[data-cb]', row); cb.className = 'cb ' + st + ' k-' + t.kind;
    }
    if (t.status === 'done' && route().view === 'today' && todayItems().length === 0) { celebrate(); toast('¡Todo listo por hoy! Buen trabajo.'); }
    renderSidebar(); renderTabbar();
    clearTimeout(toggleComplete.timer);
    toggleComplete.timer = setTimeout(renderMain, 900);
  }

  function handleAction(k, el) {
    const r = route();
    switch (k) {
      case 'search': openSearch(); break;
      case 'settings': openSettings(); break;
      case 'newlist': openMenu(el, [{ label: 'Nuevo proyecto', icon: 'project', fn: () => createProject(null) }, { label: 'Nueva área', icon: 'area', fn: createArea }]); break;
      case 'newproject': createProject(null); break;
      case 'newarea': createArea(); break;
      case 'new': newInContext(); break;
      case 'menu': viewMenu(el); break;
      case 'back': location.hash = '#/'; break;
      case 'emptytrash': emptyTrash(); break;
      case 'showdone': ui.showDone = !ui.showDone; renderMain(); break;
      case 'tagf': ui.tagFilter = el.dataset.tag || null; renderMain(); break;
      case 'hmenu': headingMenu(el, el.dataset.hid); break;
      case 'pwhen': { const p = P(r.id); if (p) pickWhen(p, w => act(null, () => setWhen(p, w)), { evening: false }); break; }
      case 'pdeadline': { const p = P(r.id); if (p) pickDate('Fecha límite', p.deadline, d => act(null, () => { p.deadline = d; })); break; }
      case 'ptags': { const p = P(r.id); if (p) { snapshot(); pickTags(p.tags, ids => { p.tags = ids; save(); render(); }); } break; }
      case 'atags': { const a = A(r.id); if (a) { snapshot(); pickTags(a.tags, ids => { a.tags = ids; save(); render(); }); } break; }
      case 'preopen': { const p = P(r.id); if (p) act('Proyecto reabierto', () => { p.status = 'open'; p.completedAt = null; }); break; }
      case 'prestore': { const p = P(r.id); if (p) restoreProject(p); break; }
      case 'help': openHelp(); break;
      case 'mapmenu': mapMenu(el); break;
      case 'mapback': location.hash = '#/map'; break;
      case 'share': { const p = P(r.id); if (p) shareProject(p); break; }
      case 'login': openLogin(() => { const q = route(); if (q.view === 'join') joinProject(q.id); else render(); }); break;
      case 'sharedmenu': sharedMenu(el); break;
      default: break;
    }
  }

  function bindEvents() {
    document.addEventListener('click', e => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('click', e => {
      if (e.target.closest('.mw')) return;
      const sa = e.target.closest('[data-sa]');
      if (sa) { bulk(sa.dataset.sa); return; }
      const cb = e.target.closest('#main [data-cb]');
      if (cb) { e.preventDefault(); if (ui.selecting) toggleSelect(cb.closest('.row').dataset.id); else toggleComplete(cb.closest('.row').dataset.id); return; }
      const a = e.target.closest('[data-a]');
      if (a) { e.preventDefault(); handleAction(a.dataset.a, a); return; }
      const row = e.target.closest('#main .row.task');
      if (row) {
        if (ui.selecting || e.ctrlKey || e.metaKey || e.shiftKey) toggleSelect(row.dataset.id);
        else openTask(row.dataset.id);
        return;
      }
      const prow = e.target.closest('#main .row.prow');
      if (prow) {
        const p = P(prow.dataset.pid);
        if (p && p.trashed) {
          openMenu(prow, [
            { label: 'Restaurar proyecto', icon: 'restore', fn: () => restoreProject(p) },
            { label: 'Eliminar definitivamente', icon: 'trash', danger: true, fn: () => act('Proyecto eliminado', () => {
              db.tasks = db.tasks.filter(t => t.projectId !== p.id);
              db.headings = db.headings.filter(h => h.projectId !== p.id);
              db.projects.splice(db.projects.indexOf(p), 1);
            }) },
          ]);
        } else if (p) location.hash = '#/project/' + p.id;
      }
    });
    document.addEventListener('keydown', e => {
      const typing = e.target.closest && e.target.closest('input,textarea,select,[contenteditable]');
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        if (modals.length) { e.preventDefault(); modals[modals.length - 1].close(); }
        else if (ui.selecting || ui.selected.size) clearSel();
        else if (typing) e.target.blur();
        return;
      }
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!modals.length) openSearch(); return; }
      if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
      if (typing || modals.length || mod) return;
      if (e.altKey && /^Digit[1-8]$/.test(e.code)) { e.preventDefault(); location.hash = '#/' + LISTS[+e.code.slice(5) - 1][0]; return; }
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); newInContext(); }
      else if (e.key === 'i' || e.key === 'I') { e.preventDefault(); createTask({}); }
      else if (e.key === '/') { e.preventDefault(); openSearch(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && ui.selected.size) { e.preventDefault(); bulk('del'); }
    });
    addEventListener('hashchange', () => {
      ui.tagFilter = null; ui.showDone = false;
      ui.selected.clear(); ui.selecting = false;
      while (modals.length) modals[modals.length - 1].close();
      $('#main').scrollTop = 0;
      render();
    });
    mq.addEventListener('change', render);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    let lastDay = todayKey();
    const tick = () => {
      checkReminders();
      if (todayKey() !== lastDay) { lastDay = todayKey(); render(); syncDevice(); }
    };
    setInterval(tick, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); if (!modals.length) render(); if (me()) cloudSync().then(() => refreshShared()); } });
    addEventListener('storage', e => { if (e.key === STORE_KEY && e.newValue) { db = sanitize(JSON.parse(e.newValue)); if (!modals.length) render(); } });
  }

  // ================= Inicio =================
  function init() {
    if (native) document.documentElement.classList.add('native');
    if (window.navigator.standalone || matchMedia('(display-mode: standalone)').matches) document.documentElement.classList.add('standalone');
    $('#fab').innerHTML = icon('plus');
    $('#fab').dataset.a = 'new';
    bindEvents(); initDrag(); render(); checkReminders();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch (e) { /* nada */ }
    post({ type: 'save', json: JSON.stringify(db) });
    syncDevice();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !native) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (!db.settings.seenHelp && route().view !== 'join') { db.settings.seenHelp = true; save(); setTimeout(openHelp, 600); }
    if (me()) setTimeout(() => { cloudSync().then(() => refreshShared()); }, 700);
  }
  init();
})();
