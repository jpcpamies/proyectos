// Proyectos web app · the sidebar.
// At the left of every view: the front page, the list of projects (each with how many
// things wait for you) and one button for the settings.
(function () {
  const PR = window.PR;
  const h = PR.h;

  const side = (PR.side = {});
  const root = () => document.getElementById('side');

  const CLAUDE = { ok: 'Claude conectado', unknown: 'Claude', login: 'Iniciar sesión en Claude', 'no-cli': 'Falta Claude Code', limit: 'Límite de uso alcanzado', model: 'Modelo no disponible', failed: 'Claude no responde' };

  function projectItem(p) {
    const e = PR.entry(p.id);
    const waiting = PR.waiting(p.id);
    const active = PR.view.name === 'project' && PR.view.id === p.id;
    const mark = PR.ai.reading[p.id] ? h('span.side-dot.busy', { title: 'Claude lo está leyendo' }) : e.folderMissing || e.error ? h('span.side-dot.bad', { title: e.folderMissing ? 'No encuentro su carpeta' : e.error }) : null;
    const item = h(
      'button.side-item',
      {
        class: active ? 'active' : '',
        title: waiting ? `${waiting} te ${waiting === 1 ? 'espera' : 'esperan'}` : '',
        onclick: () => PR.go('project', p.id),
        oncontextmenu: (ev) => {
          ev.preventDefault();
          PR.app.projectMenu(item, p);
        },
      },
      h('span.side-letter', (p.name.trim()[0] || '?').toUpperCase()),
      h('span.side-label', p.name),
      mark,
      waiting ? h('span.side-badge', waiting) : null,
    );
    return item;
  }

  side.render = () => {
    const el = root();
    if (!el) return;
    side.apply();
    const scroll = el.querySelector('.side-scroll');
    const top = scroll ? scroll.scrollTop : 0;
    const s = PR.ai.status;
    // Claude only shows up here when it needs you.
    const warn = s === 'ok' || s === 'unknown' ? null : h('span.side-dot.bad', { title: CLAUDE[s] || '' });
    const all = PR.waitingAll();
    el.replaceChildren(
      h('div.side-top'),
      h('div.brand', PR.rocket(24), 'Proyectos'),
      h(
        'div.side-scroll',
        h('button.side-item', { class: PR.view.name === 'home' ? 'active' : '', onclick: () => PR.go('home') }, PR.icon('grid'), h('span.side-label', 'Todos los proyectos'), all ? h('span.side-count', all) : null),
        h('div.side-head', h('span', 'Proyectos'), h('button.side-add', { title: 'Añadir proyecto (⌘N)', onclick: () => PR.app.addProject() }, PR.icon('plus', 14))),
        PR.state.projects.map(projectItem),
        PR.state.projects.length ? null : h('p.side-empty', 'Todavía no hay ninguno.'),
      ),
      h('div.side-foot', h('button.side-item', { title: 'Proyectos, Claude y acerca de (⌘,)', onclick: () => PR.settings.open() }, PR.icon('gear'), h('span.side-label', 'Ajustes'), warn)),
    );
    el.querySelector('.side-scroll').scrollTop = top;
  };

  /** Folds the sidebar away, or brings it back. The choice is remembered. */
  side.toggle = (hidden) => {
    PR.state.sideHidden = hidden === undefined ? !PR.state.sideHidden : !!hidden;
    PR.saveState();
    side.apply();
  };
  side.apply = () => {
    const off = !!(PR.state && PR.state.sideHidden);
    document.documentElement.classList.toggle('side-off', off);
    toggleBtn.title = (off ? 'Mostrar' : 'Ocultar') + ' la barra lateral (⌥⌘S)';
  };
  // One button, always in the same place beside the window's traffic lights.
  const toggleBtn = h('button.side-toggle', { onclick: () => side.toggle() }, PR.icon('sidebar', 18));
  document.addEventListener('keydown', (e) => {
    if (e.metaKey && e.altKey && e.code === 'KeyS') {
      e.preventDefault();
      side.toggle();
    }
  });
  document.body.append(toggleBtn);
})();
