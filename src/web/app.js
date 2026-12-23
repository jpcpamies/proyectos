// Proyectos web app · start-up, moving between views and the actions several views share.
(function () {
  const PR = window.PR;
  const h = PR.h;

  const app = (PR.app = {});

  // ---------- where you are ----------

  PR.view = { name: 'home', id: null };

  /** Shows the front page or one project. */
  PR.go = (name, id) => {
    if (name === 'project' && !PR.project(id)) name = 'home';
    PR.view = { name, id: name === 'project' ? id : null };
    PR.state.last = PR.view.id;
    PR.saveState();
    document.getElementById('home').classList.toggle('hidden', name !== 'home');
    document.getElementById('project').classList.toggle('hidden', name !== 'project');
    app.render();
  };

  /** Draws whatever is on screen again, after the data or the list of projects changed. */
  app.render = () => {
    PR.side.render();
    if (PR.view.name === 'project') PR.projectView.render();
    else PR.home.render();
  };

  // ---------- reading the data again ----------

  /** Reads every data file again. Free: Claude is not asked for anything. */
  app.reload = async (announce) => {
    try {
      await PR.loadData();
    } catch (e) {
      PR.toast('No se han podido leer los proyectos: ' + (e.message || e));
      return;
    }
    lastLoad = Date.now();
    app.render();
    if (announce) PR.toast(PR.plural(PR.state.projects.length, 'proyecto leído', 'proyectos leídos') + '.');
  };

  /**
   * «Refrescar» on one project. A project with its own data file is simply read again; one
   * without it is read by Claude, which is the only thing here that spends usage.
   */
  app.refresh = async (project) => {
    const before = PR.entry(project.id);
    if (before.folderMissing) {
      PR.toast('No encuentro la carpeta de este proyecto. Compruébala en Ajustes › Proyectos.', 5000);
      return;
    }
    if (before.source === 'folder') {
      const was = before.d && before.d.actualizado;
      await app.reload(false);
      const now = PR.entry(project.id).d;
      PR.toast(now && now.actualizado !== was ? 'Datos actualizados.' : 'Sin cambios' + (was ? ' desde ' + PR.fmt(was, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace('.', '') : '') + '.');
      return;
    }
    await app.read(project);
  };

  /** Asks Claude to read one project. Says what happened in a line. */
  app.read = async (project, quiet) => {
    if (PR.ai.reading[project.id]) return false;
    if (PR.ai.status === 'unknown') await PR.ai.check();
    if (PR.ai.status === 'login') {
      app.login();
      return false;
    }
    if (PR.ai.status === 'no-cli') {
      PR.toast(PR.ai.message('no-cli'), 5000);
      return false;
    }
    try {
      await PR.ai.read(project);
      app.render();
      if (!quiet) PR.toast(`«${project.name}» leído.`);
      return true;
    } catch (e) {
      app.render();
      if (!quiet || e.code !== 'cancelled') PR.toast(`«${project.name}»: ${e.message || e}`, 6000);
      return false;
    }
  };

  /** Claude reads every project that has no data file of its own, two at a time. */
  app.readAll = async () => {
    const todo = PR.state.projects.filter((p) => PR.entry(p.id).source !== 'folder' && !PR.entry(p.id).folderMissing);
    if (!todo.length) {
      PR.toast('Todos tus proyectos tienen su propio archivo de datos: no hay nada que pedir a Claude.');
      return;
    }
    const ok = await PR.confirm('Leer los proyectos con Claude', `Claude leerá ${PR.plural(todo.length, 'proyecto', 'proyectos')} y escribirá sus datos. Cada lectura tarda en torno a medio minuto y gasta uso de tu cuenta.`, 'Leer');
    if (!ok) return;
    let done = 0;
    const worker = async () => {
      while (todo.length) if (await app.read(todo.shift(), true)) done++;
    };
    await Promise.all([worker(), worker()]);
    PR.toast(PR.plural(done, 'proyecto leído', 'proyectos leídos') + ' por Claude.');
  };

  // ---------- adding a project ----------

  /** Asks where the project is: a folder of this Mac, or a GitHub repository. */
  app.addProject = () => {
    let close;
    const status = h('p.dialog-path');
    const field = h('input.field', { placeholder: 'https://github.com/usuario/repositorio', spellcheck: false, onkeydown: (e) => e.key === 'Enter' && fromRepo() });
    const busy = (text) => {
      status.textContent = text || '';
    };
    const finish = async (project) => {
      close();
      PR.go('project', project.id);
      const e = PR.entry(project.id);
      if (e.d) PR.toast(`«${project.name}» añadido.`);
    };
    const fromFolder = async () => {
      const folder = await PR.native.call('folder.pick', { message: 'Elige la carpeta del proyecto', prompt: 'Añadir' });
      if (!folder) return;
      const info = await PR.native.call('folder.inspect', { folder });
      if (!info || info.missing) return busy('No encuentro esa carpeta.');
      finish(await PR.addProject({ name: PR.humanize(info.name), folder: info.path }));
    };
    const fromRepo = async () => {
      const url = field.value.trim().replace(/\/+$/, '');
      if (!/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(url)) return busy('Escribe la dirección así: https://github.com/usuario/repositorio');
      busy('Descargando el repositorio…');
      const r = await PR.native.call('repo.clone', { url }).catch((e) => ({ ok: false, error: 'failed', detail: e.message }));
      if (!r || !r.ok) {
        const why = { 'bad-url': 'Esa dirección no es un repositorio de GitHub.', 'no-git': 'No encuentro git en este Mac.', 'clone-failed': 'No se ha podido descargar. Si es privado, comprueba que este Mac tiene acceso a GitHub.' };
        return busy(why[r && r.error] || 'No se ha podido descargar el repositorio.');
      }
      finish(await PR.addProject({ name: PR.humanize(r.name), folder: r.path, repo: r.url }));
    };
    close = PR.dialog(
      h(
        'div.dialog.mid',
        h('h3', 'Añadir proyecto'),
        h('p.dialog-text', 'Dime dónde está el proyecto: una carpeta de tu Mac o un repositorio de GitHub. La app solo lo lee; nunca escribe dentro.'),
        h('button.add-way', { onclick: fromFolder }, PR.icon('folder', 20), h('span.add-text', h('b', 'Una carpeta de este Mac'), h('span', 'El repositorio o la carpeta donde trabajas el proyecto.')), PR.icon('chevron', 16)),
        h('div.add-or', 'o un repositorio de GitHub'),
        h('div.add-repo', field, h('button.btn.primary', { onclick: fromRepo }, 'Añadir')),
        status,
        h('div.dialog-actions', h('button.btn.ghost', { onclick: () => close() }, 'Cancelar')),
      ),
    );
  };

  /** The menu of one project: rename, order, show in Finder, take off the list. */
  app.projectMenu = (anchor, project) => {
    const i = PR.state.projects.findIndex((p) => p.id === project.id);
    PR.menu(anchor, [
      { label: 'Renombrar…', icon: 'pencil', onclick: async () => { const name = await PR.prompt('Nombre del proyecto', project.name); if (name) { await PR.renameProject(project.id, name); app.render(); } } },
      { label: 'Subir en la lista', icon: 'arrowUp', disabled: i <= 0, onclick: async () => { await PR.moveProject(project.id, -1); app.render(); } },
      { label: 'Bajar en la lista', icon: 'arrowDown', disabled: i >= PR.state.projects.length - 1, onclick: async () => { await PR.moveProject(project.id, 1); app.render(); } },
      'sep',
      { label: 'Mostrar en el Finder', icon: 'external', onclick: () => PR.native.call('file.reveal', { path: project.folder }) },
      project.repo ? { label: 'Abrir en GitHub', icon: 'branch', onclick: () => PR.open(project.repo.replace(/\.git$/, '')) } : null,
      'sep',
      {
        label: 'Quitar de la lista',
        icon: 'close',
        danger: true,
        onclick: async () => {
          if (!(await PR.confirm('Quitar el proyecto', `«${project.name}» dejará de verse en la app. No se borra nada del disco: ni su carpeta ni sus datos.`, 'Quitar'))) return;
          await PR.removeProject(project.id);
          if (PR.view.id === project.id) PR.go('home');
          else app.render();
        },
      },
    ]);
  };

  // ---------- Claude's account ----------

  /**
   * Signs in to Claude without leaving the app: Claude Code does it out of sight and the
   * browser is all the user sees. `terminal` does it in the Terminal instead, as a way out.
   */
  app.login = async (terminal) => {
    await PR.ai.check();
    if (PR.ai.status === 'no-cli') {
      PR.toast('Primero instala Claude Code: la app lo usa para leer tus proyectos.');
      return;
    }
    if (terminal === true) {
      try {
        await PR.native.call('claude.login', { terminal: true });
        PR.toast('Se ha abierto el Terminal. Inicia sesión allí y vuelve a la app.', 6000);
        app.awaitingLogin = true;
      } catch (e) {
        PR.toast('No se ha podido abrir el Terminal: ' + (e.message || e));
      }
      return;
    }
    if (app.signingIn) return;
    app.signingIn = true;
    let open = true;
    const close = PR.dialog(
      h(
        'div.dialog.mid.login',
        h('div.spinner'),
        h('h3', 'Inicia sesión en Claude'),
        h('p.dialog-text', 'Se ha abierto tu navegador. Entra con tu cuenta de Claude y pulsa «Autorizar»; al terminar, vuelve aquí: esta ventana se cierra sola.'),
        h('div.dialog-actions', h('button.btn.ghost', { onclick: () => { close(); app.login(true); } }, 'Hacerlo en el Terminal'), h('button.btn.outline', { onclick: () => close() }, 'Cancelar')),
      ),
      { onclose: () => { if (open) PR.native.call('claude.login.cancel').catch(() => {}); open = false; } },
    );
    let reply;
    try {
      reply = await PR.native.call('claude.login');
    } catch (e) {
      reply = { ok: false, error: 'failed', detail: e.message || String(e) };
    }
    app.signingIn = false;
    const wasOpen = open;
    open = false;
    if (wasOpen) close();
    await PR.ai.check();
    PR.settings.refresh();
    if (reply && reply.ok) PR.toast('Claude conectado.');
    else if (wasOpen && (!reply || reply.error !== 'cancelled')) PR.toast('No se ha completado el inicio de sesión.' + (reply && reply.detail ? ' ' + reply.detail : ''), 6000);
  };

  // ---------- start ----------

  let lastLoad = 0;

  async function start() {
    await PR.loadState();
    PR.info = await PR.native.call('app.info').catch(() => ({}));
    await app.reload(false);

    PR.ai.onChange(PR.debounce(() => app.render(), 80));
    PR.native.on('menu', (m) => {
      if (m.action === 'settings') PR.settings.open();
      if (m.action === 'add') app.addProject();
      if (m.action === 'refresh') app.reload(true);
      if (m.action === 'search') (PR.view.name === 'project' ? PR.projectView : PR.home).focusSearch();
    });
    PR.native.on('app-active', () => {
      if (app.awaitingLogin) {
        app.awaitingLogin = false;
        PR.ai.check().then(() => PR.settings.refresh());
      }
      // Back in the app after a while: the files are looked at again.
      if (Date.now() - lastLoad > 60 * 1000) app.reload(false);
    });
    // The data files are read again every fifteen minutes. That never asks Claude for anything.
    setInterval(() => app.reload(false), 15 * 60 * 1000);
    // The «hace 5 min» on screen keeps up with the clock.
    setInterval(() => {
      document.querySelectorAll('[data-stamp]').forEach((el) => (el.textContent = PR.stamp(el.dataset.stamp, el.dataset.zone)));
      document.querySelectorAll('[data-ago]').forEach((el) => (el.textContent = PR.ago(el.dataset.ago)));
    }, 60 * 1000);

    // A new version installed while the app is open: the app takes it in without closing.
    PR.native.on('update', (m) => {
      if (m.program) {
        app.restartNeeded = true;
        app.render();
        return;
      }
      PR.native.call('claude.cancel.all').catch(() => {}).then(() => PR.native.call('app.reload'));
    });

    PR.go(PR.state.last && PR.project(PR.state.last) ? 'project' : 'home', PR.state.last);
    PR.ai.check();
  }

  start();
})();
