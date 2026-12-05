#!/usr/bin/env python3
"""Install token-free Tailscale auth and shared settings into an existing V2 monitor."""
import argparse
import ast
import hashlib
import json
import os
import pathlib
import re
import shutil
import sys


def find_running_monitor(proc=pathlib.Path('/proc')):
    """Match the active user's Python monitor, including renamed PC/HP copies."""
    found = set()
    if not proc.is_dir():
        return found
    for folder in proc.glob('[0-9]*'):
        try:
            if folder.stat().st_uid != os.getuid():
                continue
            args = (folder / 'cmdline').read_bytes().split(b'\0')
            if not args or 'python' not in pathlib.Path(os.fsdecode(args[0])).name.lower():
                continue
            for arg in args[1:]:
                if not arg or arg.startswith(b'-'):
                    continue
                file = pathlib.Path(os.fsdecode(arg))
                if file.suffix == '.py':
                    file = ((folder / 'cwd') / file).resolve()
                    if file.is_file() and file.stat().st_uid == os.getuid() and file.stat().st_size < 8_000_000:
                        source = file.read_text(encoding='utf-8')
                        if '# DFT_CENTRAL_V2' in source and 'class Handler(' in source:
                            found.add(file)
                break
        except (OSError, ValueError):
            continue
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    location = parser.add_mutually_exclusive_group()
    location.add_argument('--file', default='monitor.py')
    location.add_argument('--discover', action='store_true', help='Find the running V2 monitor for the current Ubuntu user')
    parser.add_argument('--user', action='append', help='Allowed Tailscale login; repeat for multiple users')
    args = parser.parse_args()
    if args.discover:
        found = find_running_monitor()
        if len(found) != 1:
            parser.error('Cần chạy bằng tài khoản đang chạy monitor. Nếu có nhiều monitor, chọn đúng một đường dẫn bằng --file. ' + ', '.join(map(str, sorted(found))))
        path = found.pop()
        print('Monitor:', path)
    else:
        path = pathlib.Path(args.file).expanduser().resolve()
    source = path.read_text(encoding='utf-8')
    extension = pathlib.Path(__file__).with_name('central_auto.py').resolve()
    extension_source = extension.read_text(encoding='utf-8')
    ast.parse(extension_source)
    revision = '# DFT_CONSOLE_EXTENSION ' + hashlib.sha256(extension.read_bytes()).hexdigest()[:16]
    if 'DFT_CENTRAL_AUTO_V1' in source:
        if args.discover and 'from central_auto import install as _install_central_auto' in source:
            destination = path.with_name('central_auto.py')
            if not destination.is_file():
                parser.error('Thiếu central_auto.py cạnh monitor đang chạy.')
            if destination.read_bytes() == extension.read_bytes() and revision in source:
                print('Monitor đã được cập nhật.')
                return
            backup_module = destination.with_name('central_auto.py.pre-push')
            if not backup_module.exists():
                shutil.copy2(destination, backup_module)
            temp_module = destination.with_name('central_auto.py.push-tmp')
            shutil.copy2(extension, temp_module)
            os.replace(temp_module, destination)
            if revision not in source:
                temp = path.with_name(path.name + '.push-tmp')
                source = re.sub(r'^# DFT_CONSOLE_EXTENSION [0-9a-f]+\n', '', source, flags=re.M)
                temp.write_text(source + '\n' + revision + '\n', encoding='utf-8')
                shutil.copymode(path, temp)
                os.replace(temp, path)
            print('Đã cập nhật chế độ duyệt trình duyệt. Monitor đang theo dõi mã nguồn sẽ tự tải lại.')
            return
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
    if not args.user:
        if not sys.stdin.isatty():
            parser.error('Cung cấp --user với tài khoản Tailscale được phép.')
        args.user = [input('Email Tailscale dùng trên iPad và desktop: ')]
    users = sorted({user.strip().casefold() for user in args.user if user.strip()})
    if not users or any(len(user) > 256 for user in users):
        parser.error('At least one valid allowed Tailscale login is required.')
    lines = source.splitlines(keepends=True)
    lines.insert(classes[0].end_lineno, '\n# DFT_CENTRAL_AUTO_V1\n# DFT_CONSOLE_PUSH_V1\n' + revision + '\nfrom central_auto import install as _install_central_auto\n_install_central_auto(Handler, SOURCE_FILE, CENTRAL_ORIGIN, snapshot, UI_VERSION)\n\n')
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
    temp.write_text(updated, encoding='utf-8')
    shutil.copymode(path, temp)
    os.replace(temp, path)
    print('Updated:', path, '\nBackup:', backup)
    print('Before restarting: bind the existing monitor to 127.0.0.1 and expose it through Tailscale Serve.')
    print('Identity auth is refused on a public/LAN listener. No tokens are published.')


if __name__ == '__main__':
    main()
