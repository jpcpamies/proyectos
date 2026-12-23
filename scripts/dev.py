#!/usr/bin/env python3
"""Development server: the interface in a normal browser, without building the app.

    python3 scripts/dev.py [--state file.json] [--fake] [--port 8767]

It serves src/web and answers the commands the Swift shell answers (see src/web/mock.js),
so the pages can be worked on with the browser's own tools. Without --state it uses the
invented demo of scripts/demo.py; --fake reads projects with scripts/fake-claude instead
of the real Claude Code. Choosing folders and opening links are the shell's job: here
they do nothing.
"""
import argparse, json, os, re, subprocess, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_FILES = ['datos.json', 'dashboard/datos.json', '.proyectos/datos.json']
PLAN_FILES = ['PROJECT_PLAN.md', 'docs/PROJECT_PLAN.md', 'PLAN.md', 'ROADMAP.md', 'TODO.md']

parser = argparse.ArgumentParser()
parser.add_argument('--state')
parser.add_argument('--fake', action='store_true')
parser.add_argument('--port', type=int, default=8767)
opts = parser.parse_args()

STATE = Path(opts.state).resolve() if opts.state else Path(subprocess.check_output([sys.executable, str(ROOT / 'scripts' / 'demo.py')], text=True).strip())
DATA = STATE.parent / ('datos-' + STATE.stem)
DATA.mkdir(exist_ok=True)
CLAUDE = str(ROOT / 'scripts' / 'fake-claude') if opts.fake else 'claude'


def projects():
    try:
        return json.loads(STATE.read_text()).get('projects', [])
    except Exception:
        return []


def load(project):
    """One project's data: its own file first, then what Claude wrote for it."""
    folder = Path(project.get('folder', ''))
    out = {'folderMissing': not folder.is_dir(), 'hasPlan': any((folder / n).is_file() for n in PLAN_FILES), 'isGit': (folder / '.git').exists()}
    own = next((folder / n for n in DATA_FILES if (folder / n).is_file()), None)
    mine = DATA / (project['id'] + '.json')
    source = own or (mine if mine.is_file() else None)
    if source:
        out.update(json=source.read_text(errors='replace'), source='folder' if own else 'claude', path=str(source), mtime=source.stat().st_mtime)
    return out


def claude(args):
    folder = args.get('folder')
    inside = folder and any(p.get('folder') == folder for p in projects())
    cmd = [CLAUDE, '-p', '--model', args.get('model') or 'claude-sonnet-5-6', '--safe-mode', '--strict-mcp-config', '--tools', 'Read,Glob,Grep' if inside else '',
           '--no-session-persistence', '--system-prompt', args.get('system', ''), '--output-format', 'json']
    env = {k: v for k, v in os.environ.items() if k not in ('ANTHROPIC_API_KEY', 'CLAUDECODE')}
    try:
        run = subprocess.run(cmd, input=args.get('prompt', ''), capture_output=True, text=True, timeout=420, cwd=folder if inside else None, env=env)
        final = json.loads(run.stdout[run.stdout.index('{'):])
        return {'ok': not final.get('is_error'), 'text': final.get('result', ''), 'error': 'failed' if final.get('is_error') else None}
    except Exception as e:
        return {'ok': False, 'error': 'failed', 'detail': str(e)[:300]}


def answer(cmd, a):
    if cmd == 'state.load':
        return STATE.read_text() if STATE.is_file() else ''
    if cmd == 'state.save':
        STATE.write_text(a['json'])
        return True
    if cmd == 'data.load':
        return {p['id']: load(p) for p in projects()}
    if cmd == 'data.save':
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', a.get('id', '')):
            raise ValueError('bad id')
        (DATA / (a['id'] + '.json')).write_text(a['json'])
        return True
    if cmd == 'folder.inspect':
        folder = Path(a.get('folder', ''))
        if not folder.is_dir():
            return {'missing': True}
        return {'missing': False, 'path': str(folder), 'name': folder.name, 'hasData': any((folder / n).is_file() for n in DATA_FILES),
                'hasPlan': any((folder / n).is_file() for n in PLAN_FILES), 'isGit': (folder / '.git').exists()}
    if cmd == 'app.info':
        return {'version': 'dev', 'statePath': str(STATE), 'dataPath': str(DATA), 'home': str(Path.home()), 'claudeApp': False}
    if cmd == 'claude.status':
        try:
            out = subprocess.run([CLAUDE, 'auth', 'status'], capture_output=True, text=True, timeout=20).stdout
            return {'installed': True, 'loggedIn': bool(json.loads(out[out.index('{'):]).get('loggedIn'))}
        except Exception:
            return {'installed': False, 'loggedIn': False}
    if cmd == 'claude.run':
        return claude(a)
    if cmd == 'repo.clone':
        return {'ok': False, 'error': 'no-git'}
    # Picking a folder, opening links, the clipboard, signing in: only the real app does those.
    return None


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kw):
        super().__init__(*args, directory=str(ROOT / 'src' / 'web'), **kw)

    def do_POST(self):
        if self.path != '/__native':
            self.send_error(404)
            return
        body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or b'{}')
        try:
            reply = {'result': answer(body.get('cmd', ''), body.get('args') or {})}
        except Exception as e:
            reply = {'error': str(e)}
        raw = json.dumps(reply).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass


print(f'http://localhost:{opts.port}/   (state: {STATE})')
ThreadingHTTPServer(('127.0.0.1', opts.port), Handler).serve_forever()
