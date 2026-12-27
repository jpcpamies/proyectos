// Proyectos web app · the front page: one card per project.
// Each card says how far the plan is, how many things sit in each state and how old the
// data is. The same projects can be looked at as diagrams, all at once.
(function () {
  const PR = window.PR;
  const h = PR.h;

  const home = (PR.home = { q: '' });
  const root = () => document.getElementById('home');

  /** A ring with a percentage inside. `null` draws an empty ring: not measured. */
  PR.ring = (pct, size = 56, stroke = 6) => {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r, mid = size / 2;
    const arc = pct === null || pct === undefined ? '' : `<circle cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${((c * pct) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${mid} ${mid})"/>`;
    return h(
      'span.ring',
      { style: { width: size + 'px', height: size + 'px' }, title: pct === null || pct === undefined ? 'Avance sin medir' : `Avance del plan: ${pct} %` },
      h('span', { html: `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="var(--ring)" stroke-width="${stroke}"/>${arc}</svg>` }),
      h('b', { class: pct === null || pct === undefined ? 'none' : '' }, pct === null || pct === undefined ? '—' : pct + '%'),
    );
  };

  /** The small line that says how old the data is and where it comes from. */
  PR.stampEl = (entry) => {
    const d = entry.d;
    if (!d || !d.actualizado) return h('span.stamp', 'Sin fecha de datos');
    const old = Date.now() - new Date(d.actualizado) > 864e5;
    return h('span.stamp', { class: old ? 'old' : '', 'data-stamp': d.actualizado, 'data-zone': d.zona || '', title: entry.source === 'folder' ? 'Archivo de datos del proyecto: ' + PR.shortPath(entry.path) : 'Leído por Claude de la carpeta del proyecto' }, PR.stamp(d.actualizado, d.zona));
  };

  function card(p) {
    const e = PR.entry(p.id);
    const d = e.d;
    const reading = !!PR.ai.reading[p.id];
    const dots = h('button.iconbtn.small.pcard-dots', { title: 'Más', onclick: (ev) => { ev.stopPropagation(); PR.app.projectMenu(dots, p); } }, PR.icon('dots', 16));
    const open = () => PR.go('project', p.id);
    if (!d) {
      const why = e.folderMissing ? 'No encuentro la carpeta de este proyecto.' : e.error || (reading ? 'Claude está leyendo el proyecto…' : 'Todavía no hay datos de este proyecto.');
      return h(
        'div.pcard.nodata',
        { onclick: open },
        h('div.pcard-head', PR.ring(null), h('div.pcard-titles', h('div.pcard-name', p.name), h('div.pcard-sub', why)), dots),
        h('div.pcard-foot', h('span.stamp', PR.shortPath(p.folder)), reading ? h('span.pill.busy', PR.icon('spark', 13), 'Leyendo') : e.folderMissing || e.error ? null : h('button.btn.small.outline', { onclick: (ev) => { ev.stopPropagation(); PR.app.read(p); } }, PR.icon('spark', 14), 'Leer con Claude')),
      );
    }
    const stat = (s) => {
      const n = PR.count(d, s.k);
      return h('span.stat', { class: s.tone + (n ? '' : ' zero'), title: s.t }, h('b', n), h('span', s.c));
    };
    return h(
      'div.pcard',
      { onclick: open },
      h('div.pcard-head', PR.ring(d.plan ? d.plan.media : null), h('div.pcard-titles', h('div.pcard-name', p.name), h('div.pcard-sub', d.resumen || d.alcance || PR.shortPath(p.folder))), dots),
      h('div.pcard-stats', PR.STATES.map(stat)),
      h('div.pcard-foot', PR.stampEl(e), reading ? h('span.pill.busy', PR.icon('spark', 13), 'Leyendo') : null),
    );
  }

  function welcome() {
    return h(
      'div.empty.welcome',
      h('div.tile.huge', PR.rocket(52)),
      h('h2', 'Todos tus proyectos, en un sitio'),
      h('p', 'Añade la carpeta o el repositorio de cada proyecto. La app te enseña cómo va su plan, qué te espera y qué hay en marcha, y lo dibuja de varias formas.'),
      h('div.empty-actions', h('button.btn.primary', { onclick: () => PR.app.addProject() }, PR.icon('plus', 16), 'Añadir proyecto')),
      h('p.welcome-note', 'La app solo lee tus carpetas. Nunca escribe dentro de un proyecto.'),
    );
  }

  function refreshMenu(anchor) {
    PR.menu(anchor, [
      { label: 'Volver a leer los datos', icon: 'refresh', hint: '⌘R', onclick: () => PR.app.reload(true) },
      { label: 'Leer los proyectos con Claude…', icon: 'spark', onclick: () => PR.app.readAll() },
    ]);
  }

  home.render = () => {
    const el = root();
    if (!el || PR.view.name !== 'home') return;
    const projects = PR.state.projects;
    const withData = projects.filter((p) => PR.entry(p.id).d);
    const mode = withData.length && PR.state.homeMode === 'diagrams' ? 'diagrams' : 'cards';
    const waiting = PR.waitingAll();
    const old = el.querySelector('.scroll');
    const top = old ? old.scrollTop : 0;
    const focused = document.activeElement && document.activeElement.id === 'home-q';

    const refresh = h('button.btn.outline', { title: 'Volver a leer los datos de los proyectos', onclick: () => refreshMenu(refresh) }, PR.icon('refresh', 16), 'Refrescar');
    const input = h('input.search-input', { id: 'home-q', placeholder: 'Buscar en tus proyectos', value: home.q, spellcheck: false, oninput: () => { home.q = input.value; drawList(); } });
    const seg = (id, label) => h('button', { class: mode === id ? 'on' : '', onclick: () => { PR.state.homeMode = id; PR.saveState(); home.render(); } }, label);
    const listEl = h('div.content');
    function drawList() {
      const q = PR.norm(home.q.trim());
      const shown = projects.filter((p) => PR.matches(p, q));
      listEl.replaceChildren(shown.length ? h('div.pgrid', shown.map(card)) : h('div.empty', h('h2', 'Nada con ese texto'), h('p', 'Ningún proyecto ni asunto coincide con la búsqueda.')));
    }

    const top_ = h(
      'div.top',
      h(
        'div.top-row',
        h('h1', 'Proyectos'),
        projects.length ? h('span.count', PR.plural(projects.length, 'proyecto', 'proyectos') + (waiting ? ` · ${waiting} te ${waiting === 1 ? 'espera' : 'esperan'}` : '')) : null,
        h('span.spacer'),
        PR.app.restartNeeded ? h('button.btn.small.outline', { onclick: () => PR.native.call('app.restart') }, 'Reiniciar para actualizar') : null,
        projects.length ? refresh : null,
        projects.length ? h('button.btn.primary', { onclick: () => PR.app.addProject() }, PR.icon('plus', 16), 'Añadir proyecto') : null,
      ),
      projects.length
        ? h('div.ask-row', mode === 'cards' ? h('label.search', PR.icon('search', 18), input) : h('span.spacer'), withData.length ? h('div.seg', seg('cards', 'Tarjetas'), seg('diagrams', 'Diagramas')) : null)
        : null,
    );

    if (!projects.length) el.replaceChildren(top_, h('div.scroll', welcome()));
    else if (mode === 'diagrams') {
      const holder = h('div.dia-holder');
      el.replaceChildren(top_, holder);
      PR.diagrams.mount(holder, 'all');
    } else {
      drawList();
      const scroll = h('div.scroll', listEl);
      el.replaceChildren(top_, scroll);
      scroll.scrollTop = top;
      if (focused) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }
  };

  home.focusSearch = () => {
    const input = document.getElementById('home-q');
    if (input) input.focus();
  };
})();
