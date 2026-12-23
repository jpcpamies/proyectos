#!/usr/bin/env python3
"""Builds a throwaway demo: the invented sample projects with fresh dates, plus a settings file.

    python3 scripts/demo.py [folder]      → prints the path of the settings file

The app (or scripts/dev.py) is then started with `--state <that file>`. Nothing real is involved:
the projects come from samples/ and every date is shifted so the data looks read a moment ago.
"""
import json, re, shutil, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ISO = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$')


def shift(value, delta):
    """Moves every ISO date found in a JSON value by `delta`."""
    if isinstance(value, str) and ISO.match(value):
        moved = datetime.strptime(value, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc) + delta
        return moved.strftime('%Y-%m-%dT%H:%M:%SZ')
    if isinstance(value, list):
        return [shift(v, delta) for v in value]
    if isinstance(value, dict):
        return {k: shift(v, delta) for k, v in value.items()}
    return value


def main():
    out = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'build.noindex' / 'demo'
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(ROOT / 'samples', out / 'proyectos')

    # The samples were written on one day: every date moves so the newest data looks read four minutes ago.
    files = sorted((out / 'proyectos').glob('*/datos.json'))
    newest = max(json.loads(f.read_text())['actualizado'] for f in files)
    delta = datetime.now(timezone.utc) - timedelta(minutes=4) - datetime.strptime(newest, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
    for f in files:
        f.write_text(json.dumps(shift(json.loads(f.read_text()), delta), ensure_ascii=False, indent=2))

    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    state = {'projects': [
        {'id': 'tienda-verdeo', 'name': 'Tienda Verdeo', 'folder': str(out / 'proyectos' / 'tienda-verdeo'), 'added': now},
        {'id': 'academia-de-cocina', 'name': 'Academia de cocina', 'folder': str(out / 'proyectos' / 'academia-de-cocina'), 'added': now},
        {'id': 'rutas-en-bici', 'name': 'Rutas en bici', 'folder': str(out / 'proyectos' / 'rutas-en-bici'), 'added': now},
    ]}
    state_file = out / 'demo.json'
    state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2))
    print(state_file)


if __name__ == '__main__':
    main()
