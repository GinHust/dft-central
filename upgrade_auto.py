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
from itertools import chain, count


INSTALL_IMPORT = re.compile(
    r'^from (central_auto|dft_console_auto(?:_[0-9]+)?) import install as _install_central_auto$',
    re.MULTILINE,
)


def place_extension(folder, data):
    """Reuse a matching module or install beside an existing, unrelated file."""
    numbered = (f'dft_console_auto_{number}' for number in count(2))
    for name in chain(('central_auto', 'dft_console_auto'), numbered):
        destination = folder / (name + '.py')
        try:
            with destination.open('xb') as output:
                output.write(data)
        except FileExistsError:
            if destination.is_symlink() or not destination.is_file() or destination.read_bytes() != data:
                continue
        return name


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


def capture_completion(source, module_name):
    """Reuse the existing TSP detail lookup before the monitor takes its push lock."""
    replacements = [
        ("and j['id'] not in known and not j['directory']:", "and j['id'] not in known:"),
        ("folder=info_field(job_info(j),'DFT_CWD_V1')",
         f"from {module_name} import completion_stamp\n"
         "                        info=job_info(j)\n"
         "                        j['finished_at']=completion_stamp(info)\n"
         "                        folder=info_field(info,'DFT_CWD_V1')"),
        ("if os.path.isabs(folder): j['directory']=folder",
         "if not j.get('directory') and os.path.isabs(folder): j['directory']=folder"),
    ]
    records = [
        ("'code':j['code'],'time':now}", "'code':j['code'],'time':now,'finished_at':j.get('finished_at')}"),
        ("**push_event(j,d['serial'],now),'history_id':hid}", "**push_event(j,d['serial'],now),'history_id':hid,'finished_at':j.get('finished_at')}"),
    ]
    lines = source.splitlines(keepends=True)
    changes = []
    functions = {node.name:node for node in ast.parse(source).body if isinstance(node, ast.FunctionDef)}
    for name, pairs in [('push_scan_loop', replacements), ('push_scan', records)]:
        node = functions.get(name)
        if not node:
            return source
        body = ''.join(lines[node.lineno - 1:node.end_lineno])
        for old, new in pairs:
            if body.count(old) != 1:
                return source
            body = body.replace(old, new)
        changes.append((node.lineno - 1, node.end_lineno, body))
    for start, stop, body in sorted(changes, reverse=True):
        lines[start:stop] = [body]
    result = ''.join(lines)
    ast.parse(result)
    return result


def shorten_push_scan(source):
    """Check completed tasks sooner without changing the monitor's error retry."""
    lines = source.splitlines(keepends=True)
    functions = [node for node in ast.parse(source).body
                 if isinstance(node, ast.FunctionDef) and node.name == 'push_scan_loop']
    if len(functions) != 1:
        return source
    node = functions[0]
    body = ''.join(lines[node.lineno - 1:node.end_lineno])
    if body.count('time.sleep(2)') != 1:
        return source
    lines[node.lineno - 1:node.end_lineno] = [body.replace('time.sleep(2)', 'time.sleep(1)')]
    updated = ''.join(lines)
    ast.parse(updated)
    return updated


def remove_push_limit(source):
    """Remove the old native 20-subscription cap without changing push actions."""
    lines = source.splitlines(keepends=True)
    functions = [node for node in ast.parse(source).body
                 if isinstance(node, ast.FunctionDef) and node.name == 'push_action']
    if len(functions) != 1:
        return source
    node = functions[0]
    limit = re.compile(r'^if\s+len\(devices\)\s*>=\s*20\s*:\s*return\s+409\s*,\s*\{.*\}$')
    positions = [index for index in range(node.lineno - 1, node.end_lineno)
                 if limit.fullmatch(lines[index].strip())]
    if not positions:
        if any(re.search(r'len\(devices\)\s*>=', line)
               for line in lines[node.lineno - 1:node.end_lineno]):
            raise ValueError('Monitor dùng giới hạn Web Push khác bản đã kiểm tra; chưa thay đổi mã nguồn.')
        return source
    if len(positions) != 1:
        raise ValueError('Monitor có nhiều giới hạn Web Push; chưa thay đổi mã nguồn.')
    del lines[positions[0]]
    updated = ''.join(lines)
    ast.parse(updated)
    return updated


def configure_work_sharing(path, choice):
    if choice is None:
        return
    setting = path.with_name('.central-share-work')
    if choice:
        setting.touch(mode=0o600, exist_ok=True)
        print('Đã chia sẻ danh sách tác vụ chỉ đọc cho thiết bị truy cập được URL của máy.')
    else:
        if setting.exists():
            setting.unlink()
        print('Đã tắt chia sẻ danh sách tác vụ cho khách.')


def finish_setup(path, args):
    if args.auto_update:
        path.with_name('.dft-console-auto-update').touch(mode=0o600, exist_ok=True)
        print('Đã bật tự cập nhật monitor cho truong sau khi khởi động lại monitor.')
    if args.admin_email:
        settings = path.with_name('.central-admin.json')
        requested = {'email':args.admin_email.strip().casefold()}
        if settings.exists() and json.loads(settings.read_text()) != requested:
            raise ValueError('Admin trên máy này đã được cấu hình bằng email khác.')
        if not settings.exists():
            from central_auto import BrowserAccess
            with BrowserAccess(path.parent).connect() as db:
                db.execute('UPDATE devices SET approved=0, admin=0')
            fd = os.open(settings, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(fd, 'w') as output:
                json.dump(requested, output)
    configure_work_sharing(path, args.share_work)
    if args.control_link:
        from central_auto import BrowserAccess, LOCAL_OPERATOR, admin_email, allowed_users
        origin = 'https://ginhust.github.io'
        users = allowed_users(path.parent)
        login = admin_email(path.parent) or (next(iter(users)) if len(users)==1 else LOCAL_OPERATOR)
        ticket = BrowserAccess(path.parent).invite(origin, login)
        print('Dán liên kết này vào màn hình cấp quyền của DFT Console trên thiết bị nhận (10 phút):')
        print(origin + '/dft-central/#manage=' + args.control_link + '.' + ticket)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    location = parser.add_mutually_exclusive_group()
    location.add_argument('--file', default='monitor.py')
    location.add_argument('--discover', action='store_true', help='Find the running V2 monitor for the current Ubuntu user')
    parser.add_argument('--user', action='append', help='Allowed Tailscale login; repeat for multiple users')
    share = parser.add_mutually_exclusive_group()
    share.add_argument('--share-work', dest='share_work', action='store_true', help='Share read-only job IDs, project folders, status, results and durations with visitors to the monitor URL')
    share.add_argument('--private-work', dest='share_work', action='store_false', help='Restrict job lists to management sessions')
    parser.set_defaults(share_work=None)
    parser.add_argument('--control-link', metavar='HOST_ID', help='Issue one private Console management link after installation')
    parser.add_argument('--admin-email', help='Create one private admin account and issue its first link with --control-link')
    parser.add_argument('--auto-update', action='store_true', help='Enable automatic Console monitor updates on truong only')
    args = parser.parse_args()
    if args.admin_email and (not args.control_link or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', args.admin_email)):
        parser.error('--admin-email cần email hợp lệ và --control-link để tạo liên kết admin đầu tiên.')
    if args.control_link and not re.fullmatch(r'[a-z0-9_-]+', args.control_link):
        parser.error('ID máy không hợp lệ.')
    if args.discover:
        found = find_running_monitor()
        if len(found) != 1:
            parser.error('Cần chạy bằng tài khoản đang chạy monitor. Nếu có nhiều monitor, chọn đúng một đường dẫn bằng --file. ' + ', '.join(map(str, sorted(found))))
        path = found.pop()
        print('Monitor:', path)
    else:
        path = pathlib.Path(args.file).expanduser().resolve()
    if args.auto_update and path.parent.parent.name != 'truong':
        parser.error('Tự cập nhật chỉ được bật cho monitor của truong.')
    original = path.read_text(encoding='utf-8')
    extension = pathlib.Path(__file__).with_name('central_auto.py').resolve()
    extension_source = extension.read_text(encoding='utf-8')
    ast.parse(extension_source)
    revision = '# DFT_CONSOLE_EXTENSION ' + hashlib.sha256(extension.read_bytes()).hexdigest()[:16]
    if 'DFT_CENTRAL_AUTO_V1' in original:
        imports = INSTALL_IMPORT.findall(original)
        if len(imports) == 1:
            destination = path.with_name(imports[0] + '.py')
            source = remove_push_limit(shorten_push_scan(capture_completion(original, imports[0])))
            if not destination.is_file():
                parser.error(f'Thiếu {destination.name} cạnh monitor đang chạy.')
            if destination.read_bytes() == extension.read_bytes() and revision in source and source == original:
                finish_setup(path, args)
                print('Monitor đã được cập nhật.')
                return
            backup_module = destination.with_suffix('.py.pre-push')
            if not backup_module.exists():
                shutil.copy2(destination, backup_module)
            temp_module = destination.with_suffix('.py.push-tmp')
            shutil.copy2(extension, temp_module)
            os.replace(temp_module, destination)
            if revision not in source or source != original:
                temp = path.with_name(path.name + '.push-tmp')
                source = re.sub(r'^# DFT_CONSOLE_EXTENSION [0-9a-f]+\n', '', source, flags=re.M)
                temp.write_text(source + '\n' + revision + '\n', encoding='utf-8')
                shutil.copymode(path, temp)
                os.replace(temp, path)
            finish_setup(path, args)
            print('Đã cập nhật API Tổng quan. Monitor có theo dõi mã nguồn sẽ tự tải lại.')
            return
        parser.error('Already upgraded; update central_auto.py only for future extension fixes.')
    if 'DFT_CENTRAL_V2' not in original:
        parser.error('Run the existing connect.py and upgrade.py V2 setup first.')
    tree = ast.parse(original)
    classes = [node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == 'Handler']
    if len(classes) != 1:
        parser.error('Unsupported monitor: expected one top-level Handler class. No changes made.')
    names = {node.name for node in classes[0].body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))}
    if not {'central_auth', 'do_GET', 'do_POST', 'do_OPTIONS', '_central', 'send'} <= names:
        parser.error('Unsupported V2 handler. No changes made.')
    users = sorted({user.strip().casefold() for user in (args.user or []) if user.strip()})
    if any(len(user) > 256 for user in users):
        parser.error('Invalid Tailscale login.')
    backup = path.with_name(path.name + '.auto-backup')
    if backup.exists() and (not backup.is_file() or backup.read_bytes() != path.read_bytes()):
        parser.error(f'Bản sao {backup} khác monitor hiện tại. Đã giữ nguyên cả hai.')
    users_file = path.with_name('.central-users.json')
    if users_file.exists():
        try:
            current = json.loads(users_file.read_text(encoding='utf-8'))
            if not isinstance(current, list) or not all(isinstance(u, str) for u in current):
                raise ValueError()
        except (ValueError, OSError):
            parser.error(f'Không đọc được danh sách quyền hiện có tại {users_file}.')
        if set(users) - {u.strip().casefold() for u in current}:
            parser.error('Tài khoản được yêu cầu chưa có trong danh sách quyền hiện tại.')
    module_name = place_extension(path.parent, extension.read_bytes())
    lines = original.splitlines(keepends=True)
    lines.insert(classes[0].end_lineno, '\n# DFT_CENTRAL_AUTO_V1\n# DFT_CONSOLE_PUSH_V1\n' + revision + f'\nfrom {module_name} import install as _install_central_auto\n_install_central_auto(Handler, SOURCE_FILE, CENTRAL_ORIGIN, snapshot, UI_VERSION)\n\n')
    updated = remove_push_limit(shorten_push_scan(capture_completion(''.join(lines), module_name)))
    ast.parse(updated)
    if not users_file.exists():
        fd = os.open(users_file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w') as output:
            json.dump(users, output)
    if not backup.exists():
        shutil.copy2(path, backup)
    temp = path.with_name(path.name + '.auto-tmp')
    temp.write_text(updated, encoding='utf-8')
    shutil.copymode(path, temp)
    os.replace(temp, path)
    finish_setup(path, args)
    print('Updated:', path, '\nBackup:', backup)
    if module_name != 'central_auto':
        print('Đã giữ nguyên central_auto.py. Module Console đang dùng:', module_name + '.py')
    print('Tổng quan chia sẻ số đo và số tác vụ qua HTTPS. Thiết bị xem không cần đăng nhập.')
    print('For optional Tailscale identity: bind the existing monitor to 127.0.0.1 and expose it through Tailscale Serve.')
    print('Identity auth is refused on a public/LAN listener. No tokens are published.')


if __name__ == '__main__':
    main()
