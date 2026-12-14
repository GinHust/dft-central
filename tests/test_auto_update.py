import io
import pathlib
import subprocess
import tempfile
import unittest
import zipfile

from central_auto import auto_update_once


def package(extension):
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w') as archive:
        archive.writestr('__main__.py', 'pass\n')
        archive.writestr('upgrade_auto.py', 'pass\n')
        archive.writestr('central_auto.py', extension)
    return output.getvalue()


class AutomaticUpdateTests(unittest.TestCase):
    def test_installs_once_and_restarts_only_for_new_extension(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            source = root / 'monitor.py'
            source.write_text('pass\n')
            current = pathlib.Path(__file__).resolve().parents[1].joinpath('central_auto.py').read_bytes()
            calls = []
            run = lambda args, **kw: (calls.append(('install', args)) or subprocess.CompletedProcess(args, 0, 'ok', ''))
            restart = lambda executable, args: calls.append(('restart', args))
            payload = package(current)
            self.assertTrue(auto_update_once(root, source, lambda url: payload, run, restart))
            self.assertFalse(auto_update_once(root, source, lambda url: payload, run, restart))
            self.assertEqual([kind for kind, _ in calls], ['install'])
            changed = package(current + b'\n# next release\n')
            self.assertTrue(auto_update_once(root, source, lambda url: changed, run, restart))
            self.assertEqual([kind for kind, _ in calls], ['install', 'install', 'restart'])

    def test_failed_install_does_not_mark_release(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            source = root / 'monitor.py'
            payload = package(b'pass\n')
            def fail(args, **kw):
                return subprocess.CompletedProcess(args, 1, '', 'installer failed')
            with self.assertRaisesRegex(RuntimeError, 'installer failed'):
                auto_update_once(root, source, lambda url: payload, fail, lambda *args: None)
            self.assertFalse((root / '.dft-console-auto-update.sha256').exists())


if __name__ == '__main__':
    unittest.main()
