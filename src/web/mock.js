// Proyectos web app · development stand-in for the native shell.
// Only used when the page is opened in a normal browser (no `webkit.messageHandlers.native`):
//   python3 scripts/dev.py            → http://localhost:8767/
// The dev server answers the same commands as the Swift shell (see scripts/dev.py).
(function () {
  const PR = window.PR;
  if (PR.native.available) return;

  PR.mock = {
    async call(cmd, args) {
      const res = await fetch('/__native', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd, args }) });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      return data.result;
    },
  };
})();
