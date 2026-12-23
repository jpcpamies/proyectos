// Proyectos web app · the projects and their data.
// A project is a folder. Its data follows the `datos.json` of the skill `progreso-del-proyecto`:
// four lists by state, a plan with measured progress, artefacts and optional diagrams.
(function () {
  const PR = window.PR;

  /** The four states of a project's work, in the order they are shown. */
  PR.STATES = [
    { k: 'atencion', t: 'Necesita tu atención', c: 'Te espera', tone: 'wait', icon: 'bell', btn: 'Responder', sub: 'Lo que espera una respuesta o una decisión tuya.' },
    { k: 'revisar', t: 'Por revisar', c: 'Por revisar', tone: 'review', icon: 'eye', btn: 'Revisar', sub: 'Entregado: mira el resultado y valida.' },
    { k: 'enMarcha', t: 'En marcha', c: 'En marcha', tone: 'run', icon: 'run', btn: 'Ver', sub: 'Lo que se está trabajando ahora.' },
    { k: 'porCerrar', t: 'Hecho, sin cerrar', c: 'Sin cerrar', tone: 'idle', icon: 'done', btn: 'Abrir', sub: 'Terminado que sigue abierto en la lista.' },
  ];

  /** id → {d, source, path, mtime, folderMissing, hasPlan, isGit, error} */
  PR.data = { byId: {}, loaded: false };

  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

  /** Makes sure a data file has the shape the views expect. Returns null when it is not one. */
  PR.normalize = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const d = Object.assign({}, raw);
    for (const s of PR.STATES) d[s.k] = list(raw[s.k]);
    d.artefactos = list(raw.artefactos);
    d.diagramas = list(raw.diagramas).filter((x) => typeof x.codigo === 'string' && x.codigo.trim());
    d.registro = Array.isArray(raw.registro) ? raw.registro.filter((r) => Array.isArray(r) && r.length) : [];
    if (raw.plan && typeof raw.plan === 'object' && Array.isArray(raw.plan.items)) {
      d.plan = Object.assign({}, raw.plan, { items: raw.plan.items.filter((it) => Array.isArray(it) && it.length) });
      // A number that is not a number is «not measured», never a made-up figure.
      const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : PR.clamp(Math.round(Number(v)), 0, 100));
      d.plan.items = d.plan.items.map((it) => [String(it[0]), num(it[1]), it[2] ? String(it[2]) : '', Array.isArray(it[3]) ? it[3].filter((t) => Array.isArray(t)) : []]);
      d.plan.media = num(raw.plan.media);
    } else d.plan = null;
    return d;
  };

  /** Reads every project's data again (files only: this never asks Claude for anything). */
  PR.loadData = async () => {
    const raw = (await PR.native.call('data.load')) || {};
    const byId = {};
    for (const p of PR.state.projects) {
      const r = raw[p.id] || {};
      const entry = { source: r.source || '', path: r.path || '', mtime: r.mtime || 0, folderMissing: !!r.folderMissing, hasPlan: !!r.hasPlan, isGit: !!r.isGit, d: null, error: '' };
      if (r.json) {
        try {
          entry.d = PR.normalize(JSON.parse(r.json));
          if (!entry.d) entry.error = 'El archivo de datos no tiene el formato esperado.';
        } catch (e) {
          entry.error = 'El archivo de datos no se puede leer: no es JSON válido.';
        }
      }
      byId[p.id] = entry;
    }
    PR.data.byId = byId;
    PR.data.loaded = true;
  };

  PR.project = (id) => PR.state.projects.find((p) => p.id === id) || null;
  PR.entry = (id) => PR.data.byId[id] || { d: null, source: '', error: '' };

  /** What counts in a state: everything but the items left open on purpose. */
  PR.live = (d, k) => (d ? d[k].filter((x) => !x.fijo) : []);
  PR.count = (d, k) => PR.live(d, k).length;
  PR.waiting = (id) => PR.count(PR.entry(id).d, 'atencion');
  PR.waitingAll = () => PR.state.projects.reduce((n, p) => n + PR.waiting(p.id), 0);

  /** Projects whose work is made of Claude threads say «hilos»; the rest, «asuntos». */
  PR.noun = (d, n) => (d && d.enlaceHilo ? (n === 1 ? 'hilo' : 'hilos') : n === 1 ? 'asunto' : 'asuntos');

  /** Where a row leads: its own address, or the project's thread link plus its id. */
  PR.href = (d, x) => {
    let url = x.url || (d.enlaceHilo && x.id ? d.enlaceHilo + encodeURIComponent(x.id) : '');
    if (!/^https:\/\//.test(url)) return '';
    // Claude's own pages can open in its desktop app instead of the browser.
    if (PR.state.threadsIn === 'app' && PR.info && PR.info.claudeApp && url.startsWith('https://claude.ai/')) url = 'claude://claude.ai/' + url.slice('https://claude.ai/'.length);
    return url;
  };
  PR.open = (url) => url && PR.native.call('url.open', { url });

  /** Does this project match what was typed in a search box? */
  PR.matches = (p, q) => {
    if (!q) return true;
    const d = PR.entry(p.id).d;
    const text = [p.name, p.folder, d && d.resumen, ...(d ? PR.STATES.flatMap((s) => d[s.k].map((x) => x.titulo + ' ' + (x.pide || ''))) : [])].join(' ');
    return PR.norm(text).includes(q);
  };

  // ---------- adding, renaming, ordering, removing ----------

  const slug = (name) => PR.norm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'proyecto';

  /** Adds a project for a folder. Returns the project, or the one that already had that folder. */
  PR.addProject = async ({ name, folder, repo }) => {
    const same = PR.state.projects.find((p) => p.folder === folder);
    if (same) return same;
    let id = slug(name);
    while (PR.state.projects.some((p) => p.id === id)) id = slug(name) + '-' + PR.uid().slice(0, 4);
    const project = { id, name, folder, added: new Date().toISOString() };
    if (repo) project.repo = repo;
    PR.state.projects.push(project);
    await PR.saveState();
    await PR.loadData();
    return project;
  };

  PR.renameProject = async (id, name) => {
    const p = PR.project(id);
    if (!p || !name) return;
    p.name = name;
    await PR.saveState();
  };

  PR.moveProject = async (id, by) => {
    const i = PR.state.projects.findIndex((p) => p.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= PR.state.projects.length) return;
    const [p] = PR.state.projects.splice(i, 1);
    PR.state.projects.splice(j, 0, p);
    await PR.saveState();
  };

  /** Takes a project off the list. Nothing on disk is touched: neither its folder nor its data. */
  PR.removeProject = async (id) => {
    PR.state.projects = PR.state.projects.filter((p) => p.id !== id);
    if (PR.state.last === id) PR.state.last = null;
    await PR.saveState();
    delete PR.data.byId[id];
  };
})();
