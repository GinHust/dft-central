"""Build the one-file Ubuntu installer from the reviewed monitor extension."""
import pathlib
import zipfile


ROOT = pathlib.Path(__file__).resolve().parents[1]
MAIN = """import pathlib, runpy, sys, tempfile, zipfile
with tempfile.TemporaryDirectory() as folder:
    with zipfile.ZipFile(sys.argv[0]) as archive:
        for name in ('upgrade_auto.py', 'central_auto.py'):
            pathlib.Path(folder, name).write_bytes(archive.read(name))
    script = pathlib.Path(folder, 'upgrade_auto.py')
    sys.argv = [str(script), *(sys.argv[1:] or ['--discover'])]
    sys.path.insert(0, folder)
    runpy.run_path(str(script), run_name='__main__')
"""
with zipfile.ZipFile(ROOT / 'dft-monitor-update.pyz', 'w') as package:
    for name, data in [('__main__.py', MAIN)] + [
        (name, (ROOT / name).read_text(encoding='utf-8')) for name in ('central_auto.py', 'upgrade_auto.py')
    ]:
        package.writestr(zipfile.ZipInfo(name), data.encode('utf-8'), compress_type=zipfile.ZIP_DEFLATED)
