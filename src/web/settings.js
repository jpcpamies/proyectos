// Proyectos web app · settings: the projects and their folders, Claude, about.
(function () {
  const PR = window.PR;
  const h = PR.h;

  const MODELS = [
    ['claude-sonnet-5-6', 'Sonnet 5.6 (recomendado)'],
    ['claude-opus-5-6', 'Opus 5.6'],
    ['claude-haiku-5-5', 'Haiku 5.5 (más rápido)'],
  ];

  const settings = (PR.settings = { tab: 'projects', close: null });
  let pane = null;

  function row(label, hint, control) {
    return h('div.set-row', h('div.set-text', h('div.set-label', label), hint ? h('div.set-hint', hint) : null), h('div.set-control', control));
  }

  function projectsPane() {
    const list = PR.state.projects;
    const source = (p) => {
      const e = PR.entry(p.id);
      if (e.folderMissing) return 'No encuentro la carpeta';
      if (e.source === 'folder') return 'Datos: su propio archivo datos.json';
      if (e.source === 'claude') return 'Datos: leídos por Claude';
      return 'Sin datos todavía';
    };
    return [
      h('h2', 'Proyectos'),
      h('p.set-intro', 'Cada proyecto es una carpeta de tu Mac o un repositorio de GitHub. La app solo lee: nunca escribe dentro de un proyecto.'),
      list.length
        ? h(
            'div.folder-list',
            list.map((p, i) =>
              h(
                'div.folder-row',
                PR.icon(p.repo ? 'branch' : 'folder', 17),
                h('div.folder-text', h('b', p.name), h('div', PR.shortPath(p.folder)), h('div.folder-note', source(p))),
                h('button.iconbtn.small', { title: 'Subir', class: i ? '' : 'disabled', onclick: async () => { await PR.moveProject(p.id, -1); changed(); } }, PR.icon('arrowUp', 15)),
                h('button.iconbtn.small', { title: 'Bajar', class: i < list.length - 1 ? '' : 'disabled', onclick: async () => { await PR.moveProject(p.id, 1); changed(); } }, PR.icon('arrowDown', 15)),
                h('button.iconbtn.small', { title: 'Renombrar', onclick: async () => { const name = await PR.prompt('Nombre del proyecto', p.name); if (name) { await PR.renameProject(p.id, name); changed(); } } }, PR.icon('pencil', 15)),
                h('button.iconbtn.small', { title: 'Mostrar en el Finder', onclick: () => PR.native.call('file.reveal', { path: p.folder }) }, PR.icon('external', 15)),
                h(
                  'button.iconbtn.small',
                  {
                    title: 'Quitar de la lista (no borra nada del disco)',
                    onclick: async () => {
                      await PR.removeProject(p.id);
                      if (PR.view.id === p.id) PR.go('home');
                      changed();
                    },
                  },
                  PR.icon('close', 15),
                ),
              ),
            ),
          )
        : h('p.set-note', 'Todavía no has añadido ningún proyecto.'),
      h('div.set-foot', h('button.btn.small.outline', { onclick: () => { settings.close && settings.close(); PR.app.addProject(); } }, PR.icon('plus', 15), 'Añadir proyecto…')),
      h('h4', 'De dónde salen los datos'),
      h('p.set-note', 'Si la carpeta tiene un archivo datos.json (en la raíz, en dashboard/ o en .proyectos/), la app lo lee tal cual y lo vuelve a leer cada 15 minutos: es el formato del skill «progreso-del-proyecto».'),
      h('p.set-note', 'Si no lo tiene, Claude lee el plan de la carpeta (PROJECT_PLAN.md o parecido) cuando pulsas «Refrescar» y la app guarda lo que escribe en este Mac. Nada se lee con Claude sin que lo pidas.'),
    ];
  }

  function claudePane() {
    const ai = PR.ai;
    const texts = { ok: 'Claude Code está instalado y con sesión iniciada.', unknown: 'Comprobando…', 'no-cli': 'No encuentro Claude Code en este Mac.', login: 'Hace falta iniciar sesión.' };
    const select = h('select.select', { onchange: async () => { PR.state.model = select.value; await PR.saveState(); } }, MODELS.map(([id, label]) => h('option', { value: id }, label)));
    select.value = MODELS.some(([id]) => id === PR.state.model) ? PR.state.model : MODELS[0][0];
    const where = h('select.select', { onchange: async () => { PR.state.threadsIn = where.value; await PR.saveState(); PR.app.render(); } }, h('option', { value: 'browser' }, 'En el navegador'), h('option', { value: 'app' }, 'En la app de Claude'));
    where.value = PR.state.threadsIn === 'app' ? 'app' : 'browser';
    return [
      h('h2', 'Claude'),
      h('p.set-intro', 'Proyectos no guarda tu contraseña ni habla con Anthropic por su cuenta: usa Claude Code, que ya tienes instalado, con la sesión de tu suscripción de Claude.'),
      row('Estado', texts[ai.status] || ai.message(ai.status, ai.detail), h('span.state-dot', { class: ai.status === 'ok' ? 'good' : ai.status === 'unknown' ? '' : 'bad' })),
      row('Cuenta', 'Se abre tu navegador para que entres con tu cuenta de Claude. La sesión la guarda Claude Code, no esta app.', [h('button.btn.small.outline', { onclick: () => PR.app.login() }, 'Iniciar sesión'), h('button.btn.small.outline', { onclick: async () => { await ai.check(); render(); } }, 'Comprobar')]),
      row('Modelo', 'El que lee la carpeta de un proyecto y escribe sus datos.', select),
      PR.info && PR.info.claudeApp ? row('Abrir los hilos', 'Dónde se abren los enlaces a los hilos y artefactos de Claude. En la app de Claude es una prueba: si no te lleva al hilo, vuelve al navegador.', where) : null,
      ai.status === 'no-cli' ? h('p.set-note', 'Instala Claude Code desde ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); PR.open('https://code.claude.com/docs/es/setup'); } }, 'code.claude.com'), ' y vuelve a abrir la app.') : null,
      h('h4', 'Qué hace Claude aquí'),
      h('p.set-note', 'Solo cuando lo pides: lee la carpeta de un proyecto, sin poder cambiar nada (solo puede leer y buscar archivos), y devuelve el estado del plan. Tiene la instrucción de no copiar datos personales ni claves en lo que escribe.'),
    ];
  }

  function aboutPane() {
    const info = PR.info || {};
    return [
      h('h2', 'Acerca de'),
      h('div.about', PR.rocket(44), h('div', h('div.about-name', 'Proyectos'), h('div.set-hint', 'Versión ' + (info.version || 'dev')))),
      h('p.set-intro', 'El sitio central para ver todos tus proyectos y cómo va cada uno.'),
      row(
        'Buscar actualizaciones automáticas',
        info.autoUpdate ? 'La app busca una versión nueva al abrirse y una vez al día.' : 'Desactivado: la app solo busca una versión nueva cuando tú lo pides.',
        h('button.switch', { class: info.autoUpdate ? 'on' : '', title: 'Buscar actualizaciones automáticas', onclick: async () => { PR.info.autoUpdate = await PR.native.call('update.auto', { on: !info.autoUpdate }).catch(() => info.autoUpdate); render(); } }, h('i')),
      ),
      row('Actualizaciones', null, h('button.btn.small.outline', { onclick: () => PR.native.call('update.check') }, 'Buscar ahora')),
      row('Tus ajustes', PR.shortPath(info.statePath || ''), h('button.btn.small.outline', { onclick: () => PR.native.call('file.reveal', { path: info.statePath }) }, 'Mostrar')),
      row('Datos leídos por Claude', PR.shortPath(info.dataPath || ''), h('button.btn.small.outline', { onclick: () => PR.native.call('file.reveal', { path: info.dataPath }) }, 'Mostrar')),
      h('h4', 'Diagramas'),
      h('p.set-note', 'Los diagramas los dibuja Mermaid 13.0.0 (licencia MIT), que va dentro de la app: no se carga nada de internet.'),
      h('p.set-note', 'Las actualizaciones las hace Sparkle (licencia MIT). La app no es un producto de Anthropic ni está avalada por ella.'),
    ];
  }

  const TABS = [
    ['projects', 'Proyectos', 'folder', projectsPane],
    ['claude', 'Claude', 'spark', claudePane],
    ['about', 'Acerca de', 'doc', aboutPane],
  ];

  function render() {
    if (!pane) return;
    const tab = TABS.find((t) => t[0] === settings.tab) || TABS[0];
    pane.nav.replaceChildren(
      h('button.iconbtn.set-close', { title: 'Cerrar', onclick: () => settings.close() }, PR.icon('close', 16)),
      ...TABS.map(([id, label, icon]) => h('button.set-tab', { class: id === tab[0] ? 'on' : '', onclick: () => { settings.tab = id; render(); } }, PR.icon(icon, 17), label)),
    );
    pane.body.replaceChildren(...tab[3]().filter(Boolean));
  }

  /** After the list of projects changed from here: the settings and what is behind them. */
  function changed() {
    render();
    PR.app.render();
  }

  settings.open = (tab) => {
    if (tab) settings.tab = tab;
    if (pane) return render();
    pane = { nav: h('div.set-nav'), body: h('div.set-pane') };
    const close = PR.dialog(h('div.settings', pane.nav, pane.body), { onclose: () => { pane = null; settings.close = null; } });
    settings.close = close;
    render();
    PR.ai.check().then(() => render());
  };
  settings.refresh = () => render();
})();
