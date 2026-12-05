#!/usr/bin/env python3
"""Install token-free Tailscale auth and shared settings into an existing V2 monitor."""
import argparse
import ast
import json
import os
import pathlib
import shutil


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--file', default='monitor.py')
    parser.add_argument('--user', action='append', required=True, help='Allowed Tailscale login; repeat for multiple users')
    args = parser.parse_args()
    path = pathlib.Path(args.file).expanduser().resolve()
    source = path.read_text()
    if 'DFT_CENTRAL_AUTO_V1' in source:
        parser.error('Already upgraded; update central_auto.py only for future extension fixes.')
    if 'DFT_CENTRAL_V2' not in source:
        parser.error('Run the existing connect.py and upgrade.py V2 setup first.')
    tree = ast.parse(source)
    classes = [node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == 'Handler']
    if len(classes) != 1:
        parser.error('Unsupported monitor: expected one top-level Handler class. No changes made.')
    names = {node.name for node in classes[0].body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))}
    if not {'central_auth', 'do_GET', 'do_POST', 'do_OPTIONS', '_central', 'send'} <= names:
        parser.error('Unsupported V2 handler. No changes made.')
    users = sorted({user.strip().casefold() for user in args.user if user.strip()})
    if not users or any(len(user) > 256 for user in users):
        parser.error('At least one valid allowed Tailscale login is required.')
    extension = pathlib.Path(__file__).with_name('central_auto.py').resolve()
    ast.parse(extension.read_text())
    lines = source.splitlines(keepends=True)
    lines.insert(classes[0].end_lineno, '\n# DFT_CENTRAL_AUTO_V1\nfrom central_auto import install as _install_central_auto\n_install_central_auto(Handler, SOURCE_FILE, CENTRAL_ORIGIN, snapshot, UI_VERSION)\n\n')
    updated = ''.join(lines)
    ast.parse(updated)
    backup = path.with_name(path.name + '.auto-backup')
    if backup.exists():
        parser.error('Backup already exists. No changes made.')
    destination = path.with_name('central_auto.py')
    users_file = path.with_name('.central-users.json')
    if users_file.exists():
        parser.error('Allowlist already exists. Review it before upgrading.')
    if destination.resolve() != extension:
        if destination.exists():
            parser.error('central_auto.py already exists at destination. Review it before upgrading.')
        shutil.copyfile(extension, destination)
    fd = os.open(users_file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w') as output:
        json.dump(users, output)
    shutil.copy2(path, backup)
    temp = path.with_name(path.name + '.auto-tmp')
    temp.write_text(updated)
    shutil.copymode(path, temp)
    os.replace(temp, path)
    print('Updated:', path, '\nBackup:', backup)
    print('Before restarting: bind the existing monitor to 127.0.0.1 and expose it through Tailscale Serve.')
    print('Identity auth is refused on a public/LAN listener. No tokens are published.')


if __name__ == '__main__':
    main()
