// Proyectos web app · one project.
// «Documento» is the dashboard of the skill `progreso-del-proyecto` with the look of this
// family of apps: the summary and the plan on top, then what waits for you, what is to be
// reviewed, what is under way and what is done but still open, each row with its link.
// «Diagramas» draws the same data in several ways (see diagrams.js).
(function () {
  const PR = window.PR;
  const h = PR.h;

  const view = (PR.projectView = { q: '', more: {} });
  const root = () => document.getElementById('project');
  const LIMIT = 6;
  let shownId = null;

  const tile = (s, size = '') => h('span.stile.' + s.tone + (size ? '.' + size : ''), PR.icon(s.icon, size === 'big' ? 22 : 18));

  function row(d, s, x, i, q) {
    const url = PR.href(d, x);
    const hit = !q || PR.norm([x.titulo, x.pide, x.etiqueta].join(' ')).includes(q);
    const hidden = !hit || (!q && !view.more[s.k] && i >= LIMIT);
    const meta = [x.desde ? h('span', { 'data-ago': x.desde }, PR.ago(x.desde)) : null, x.etiqueta ? h('span', x.etiqueta) : null, x.fijo ? h('span', 'Abierto a propósito') : null].filter(Boolean);
    return h(
      'div.row',
      { class: (hidden ? 'hidden ' : '') + (url ? 'link' : ''), onclick: url ? () => PR.open(url) : null, title: url ? 'Abrir en Claude' : '' },
      tile(s),
      h('div.row-body', h('div.row-title', x.titulo || 'Sin título'), x.pide ? h('div.row-ask', x.pide) : null, meta.length ? h('div.row-meta', meta.flatMap((m, j) => (j ? [' · ', m] : [m]))) : null),
      url ? h('span.go', s.btn) : null,
    );
  }

  function hero(d) {
    const at = PR.live(d, 'atencion');
    const n = (k) => PR.count(d, k);
    const pct = d.plan ? d.plan.media : undefined;
    const closed = n('porCerrar');
    return h(
      'div.hero',
      h(
        'div.hero-text',
        h('div.hero-kick', 'Necesita tu atención'),
        h('h2', at.length ? `${at.length} ${PR.noun(d, at.length)} te ${at.length === 1 ? 'espera' : 'esperan'}` : 'Nada te espera'),
        h('p', `${n('revisar')} por revisar, ${n('enMarcha')} en marcha y ${closed} ${closed === 1 ? 'terminado' : 'terminados'} sin cerrar.`),
        h(
          'div.hero-list',
          at.slice(0, 3).map((x) => {
            const url = PR.href(d, x);
            return h('button.hero-item', { class: url ? '' : 'plain', onclick: url ? () => PR.open(url) : null }, h('span.hero-item-t', x.titulo), x.desde ? h('span.hero-item-w', { 'data-ago': x.desde }, PR.ago(x.desde)) : null);
          }),
        ),
      ),
      pct === undefined ? null : h('div.hero-ring', PR.ring(pct, 148, 14), h('span', pct === null ? 'avance sin medir' : 'avance del plan')),
    );
  }

  function strip(d) {
    const cell = (label, n, unit, onclick) => h('button.strip-cell', { onclick }, h('small', label), h('b', n), h('span', unit));
    const jump = (id) => () => {
      const el = document.getElementById('sec-' + id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    return h(
      'div.strip',
      PR.STATES.map((s) => cell(s.c, PR.count(d, s.k), s.k === 'atencion' ? PR.noun(d, PR.count(d, s.k)) : s.k === 'revisar' ? 'entregas' : s.k === 'enMarcha' ? 'ahora' : 'terminados', jump(s.k))),
      d.resueltos === undefined || d.resueltos === null ? null : cell('Resueltos', Number(d.resueltos) || 0, 'archivados', null),
    );
  }

  function plan(d) {
    const P = d.plan;
    if (!P) return null;
    const source = PR.safeUrl(P.hiloFuente && d.enlaceHilo ? PR.href(d, { id: P.hiloFuente }) : P.urlFuente);
    const bar = ([name, v, missing, tasks]) =>
      h(
        'div.bar',
        { class: v === null ? 'none' : v < 30 ? 'low' : '' },
        h('span.bar-n', { title: name }, name),
        h('span.bar-v', v === null ? 'sin medir' : v + ' %'),
        h('span.bar-track', h('i', { style: { width: (v || 0) + '%' } })),
        missing ? h('span.bar-f', { title: missing }, missing) : null,
        tasks.length
          ? h('details', h('summary', `${tasks.filter((t) => t[1]).length} de ${tasks.length} tareas`), h('ul', tasks.map(([t, done]) => h('li', h('span.box' + (done ? '.done' : '')), h('span', String(t))))))
          : null,
      );
    return h(
      'section',
      { id: 'sec-plan' },
      h('div.hd', h('h3', P.titulo || 'Plan'), source ? h('button.linkbtn', { onclick: () => PR.open(source) }, 'Ver la fuente') : null),
      h('p.hint', 'Avance de cada pieza del plan.'),
      h('div.bars', P.items.map(bar)),
      P.nota ? h('p.note', P.nota) : null,
    );
  }

  function sections(d, q) {
    return PR.STATES.map((s) => {
      const L = d[s.k];
      const toggle = L.length > LIMIT && !q ? h('button.linkbtn', { onclick: () => { view.more[s.k] = !view.more[s.k]; drawSections(); } }, view.more[s.k] ? 'Ver menos' : 'Ver todo') : null;
      const rows = L.map((x, i) => row(d, s, x, i, q));
      const none = !L.length || rows.every((r) => r.classList.contains('hidden'));
      return h('section', { id: 'sec-' + s.k }, h('div.hd', h('h3', s.t, h('span.hd-n', PR.count(d, s.k))), toggle), h('p.hint', s.sub), none ? h('div.none', q ? 'Nada con ese texto.' : 'Nada por aquí.') : h('div.rows', rows));
    });
  }

  function artefacts(d) {
    if (!d.artefactos.length) return null;
    return h(
      'section',
      { id: 'sec-artefactos' },
      h('div.hd', h('h3', 'Artefactos', h('span.hd-n', d.artefactos.length))),
      h('p.hint', 'Lo publicado en el proyecto.'),
      h(
        'div.arts',
        d.artefactos.map((a) => {
          const url = PR.safeUrl(a.url);
          return h('button.art', { class: url ? '' : 'plain', onclick: url ? () => PR.open(PR.href(d, { url })) : null }, h('span.art-ic', PR.icon('doc', 20)), h('span.art-t', a.titulo || 'Artefacto'), a.fecha ? h('span.art-w', 'Actualizado ', h('span', { 'data-ago': a.fecha }, PR.ago(a.fecha))) : null);
        }),
      ),
    );
  }

  let sectionsEl = null, current = null;
  function drawSections() {
    if (sectionsEl && current) sectionsEl.replaceChildren(...sections(current, PR.norm(view.q.trim())));
  }

  function doc(p, e) {
    const d = e.d;
    current = d;
    const input = h('input.search-input', { id: 'project-q', placeholder: 'Buscar en este proyecto', value: view.q, spellcheck: false, oninput: () => { view.q = input.value; drawSections(); } });
    sectionsEl = h('div');
    drawSections();
    return h('div.pdoc', h('label.search', PR.icon('search', 18), input), d.resumen ? h('p.lead', d.resumen) : null, hero(d), strip(d), plan(d), sectionsEl, artefacts(d));
  }

  function noData(p, e) {
    const reading = !!PR.ai.reading[p.id];
    if (reading) return h('div.empty', h('div.spinner'), h('h2', 'Claude está leyendo el proyecto'), h('p', 'Busca el plan en la carpeta y cuenta las tareas hechas. Suele tardar medio minuto.'));
    if (e.folderMissing) return h('div.empty', h('div.empty-art', PR.icon('warn', 40)), h('h2', 'No encuentro la carpeta'), h('p', PR.shortPath(p.folder)), h('p.welcome-note', 'Si la has movido, quita el proyecto y añádelo otra vez desde su sitio nuevo.'));
    if (e.error) return h('div.empty', h('div.empty-art', PR.icon('warn', 40)), h('h2', 'No puedo leer sus datos'), h('p', e.error), h('p.welcome-note', PR.shortPath(e.path)));
    return h(
      'div.empty',
      h('div.tile.huge', PR.rocket(52)),
      h('h2', 'Todavía no hay datos'),
      h('p', e.hasPlan ? 'Esta carpeta tiene un plan. Claude puede leerlo y contarte cómo va: fases, tareas hechas y lo que espera una decisión tuya.' : 'Claude puede leer la carpeta y decirte cómo va el proyecto. Si no encuentra un plan, te lo dirá.'),
      h('div.empty-actions', h('button.btn.primary', { onclick: () => PR.app.read(p) }, PR.icon('spark', 16), 'Leer con Claude')),
      h('p.welcome-note', 'Claude solo lee: no cambia nada de la carpeta. Tarda en torno a medio minuto y gasta uso de tu cuenta.'),
    );
  }

  view.render = () => {
    const el = root();
    if (!el || PR.view.name !== 'project') return;
    const p = PR.project(PR.view.id);
    if (!p) return PR.go('home');
    const e = PR.entry(p.id);
    const d = e.d;
    if (shownId !== p.id) {
      view.q = '';
      view.more = {};
    }
    const tab = d && PR.state.tabs[p.id] === 'dia' ? 'dia' : 'doc';
    const old = el.querySelector('.d-body');
    const top = shownId === p.id && old ? old.scrollTop : 0;
    const focused = document.activeElement && document.activeElement.id === 'project-q';
    shownId = p.id;

    const reading = !!PR.ai.reading[p.id];
    const fromFile = e.source === 'folder';
    const refresh = h(
      'button.btn.outline',
      { class: reading ? 'disabled' : '', title: fromFile ? 'Vuelve a leer el archivo de datos del proyecto' : 'Claude vuelve a leer la carpeta del proyecto (gasta uso)', onclick: () => PR.app.refresh(p) },
      PR.icon(fromFile ? 'refresh' : 'spark', 16),
      reading ? 'Leyendo…' : 'Refrescar',
    );
    const dots = h('button.iconbtn', { title: 'Más', onclick: () => PR.app.projectMenu(dots, p) }, PR.icon('dots'));
    const setTab = (id) => () => {
      PR.state.tabs[p.id] = id;
      PR.saveState();
      view.render();
    };
    const head = h(
      'div.d-top',
      h('button.backlink', { onclick: () => PR.go('home') }, PR.icon('back', 16), 'Todos los proyectos'),
      h(
        'div.d-head',
        PR.ring(d && d.plan ? d.plan.media : null, 64, 7),
        h(
          'div.d-titles',
          h('h1', p.name),
          h(
            'div.d-labels',
            h('button.label', { title: 'Mostrar en el Finder', onclick: () => PR.native.call('file.reveal', { path: p.folder }) }, PR.icon(p.repo ? 'branch' : 'folder', 14), h('span', p.repo ? p.repo.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '') : PR.shortPath(p.folder))),
            d ? PR.stampEl(e) : null,
          ),
        ),
        h('span.spacer'),
        d || reading ? refresh : null,
        dots,
      ),
      d ? h('div.tabs', h('button', { class: tab === 'doc' ? 'on' : '', onclick: setTab('doc') }, 'Documento'), h('button', { class: tab === 'dia' ? 'on' : '', onclick: setTab('dia') }, 'Diagramas')) : h('div.tabs.none'),
    );

    if (!d) el.replaceChildren(head, h('div.d-body', noData(p, e)));
    else if (tab === 'dia') {
      const holder = h('div.d-body.dia-holder');
      el.replaceChildren(head, holder);
      PR.diagrams.mount(holder, p.id);
    } else {
      const body = h('div.d-body', doc(p, e));
      el.replaceChildren(head, body);
      body.scrollTop = top;
      if (focused) {
        const input = document.getElementById('project-q');
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }
  };

  view.focusSearch = () => {
    const input = document.getElementById('project-q');
    if (input) input.focus();
  };
})();
