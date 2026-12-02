#!/usr/bin/env python3
"""Local Cocos Creator 3.8 ByteDance build and read-only artifact checks."""

import argparse
from contextlib import suppress
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import signal
import stat
import subprocess
import sys


TARGET = 'bytedance-mini-game'
VERSION = r'3\.8\.\d+'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def obj(value, label):
    require(isinstance(value, dict), f'{label}: expected JSON object')
    return value


def read_json(path):
    try:
        return obj(json.loads(path.read_text(encoding='utf-8-sig')), path)
    except ValueError as exc:
        raise ValueError(f'{path}: {exc}') from exc


def write_json(path, data):
    with path.open('x', encoding='utf-8') as file:
        json.dump(data, file, ensure_ascii=False, indent=2)
        file.write('\n')


def require_appid(value):
    require(isinstance(value, str) and re.fullmatch(r'tt[A-Za-z0-9]+', value),
            'missing or non-ByteDance appid; use the existing game AppID, not a Web/WeChat ID')
    return value


def relative(path):
    require(isinstance(path, str) and path and not re.search(r'[:\\\x00-\x1f?#]', path)
            and not path.startswith('/') and '..' not in path.split('/'),
            f'expected a package-local relative path: {path!r}')
    return Path(path)


def inventory(root):
    # Do not follow directory links or open special files, including on error paths.
    files = {}

    def fail(error):
        raise error

    for directory, dirs, names in os.walk(root, onerror=fail):
        for name in dirs + names:
            path = Path(directory, name)
            info = path.lstat()
            require(not path.is_symlink() and not (getattr(info, 'st_file_attributes', 0) & 0x400),
                    f'linked/reparse-point package member: {path}')
            if name in names:
                require(stat.S_ISREG(info.st_mode), f'not a regular file: {path}')
                files[path] = info.st_size
    return files


def verify(root, expected_appid=None, editor_version=None):
    require(root.is_dir() and not root.is_symlink(), f'expected an exported tool project directory: {root}')
    files = inventory(root)

    def nonempty(path):
        require(files.get(path, 0) > 0, f'missing or empty file: {path}')
        return path

    cfg = read_json(nonempty(root / 'project.config.json'))
    appid = require_appid(cfg.get('appid'))
    require(not expected_appid or expected_appid == appid, 'project.config.json: AppID mismatch')
    require(cfg.get('compileType', 'game') == 'game', 'not a mini-game compileType')
    locations = {relative(cfg[k]) for k in ('miniprogramRoot', 'srcRoot') if k in cfg}
    require(len(locations) <= 1, 'project.config.json: conflicting runtime roots')
    game = root / next(iter(locations), Path('.'))
    require(not (root / 'index.html').exists() and not (game / 'index.html').exists(),
            'unexpected Web entry index.html; keep Web and mini-game output separate')
    manifest = read_json(nonempty(game / 'game.json'))
    require(manifest.get('deviceOrientation', 'portrait') in ('portrait', 'landscape'),
            'game.json: invalid deviceOrientation')
    entry = nonempty(game / 'game.js').read_text(encoding='utf-8-sig')
    # Check literal bootstrap dependencies without executing generated JavaScript.
    imports = re.findall(r'''\brequire\s*\(\s*["']([^"']+)["']\s*\)''', entry)
    require(imports, 'game.js: no literal require entry (unsupported bootstrap)')
    has_tt = re.compile(rb'\btt\s*(?:\.|\[)')
    tt_bootstrap = bool(has_tt.search(entry.encode()))
    for ref in imports:
        base = game / relative(ref)
        choices = [base, Path(str(base) + '.js'), base / 'index.js']
        module = next((p for p in choices if files.get(p, 0) > 0), None)
        require(module is not None, f'game.js: missing bootstrap module: {ref}')
        if not tt_bootstrap and module.suffix == '.js':
            tt_bootstrap = bool(has_tt.search(module.read_bytes()))
    require(tt_bootstrap, 'no tt API marker in game.js or its literal bootstrap modules')

    fields = [k for k in ('subpackages', 'subPackages') if k in manifest]
    require(len(fields) <= 1, 'game.json: ambiguous subpackages')
    parts = manifest.get(fields[0], []) if fields else []
    require(isinstance(parts, list), 'game.json: subpackages must be an array')
    bundles = [game / 'assets']
    for part in parts:
        path = relative(obj(part, 'subpackage').get('root'))
        require(path != Path('.'), 'game.json: empty subpackage root')
        sub = game / path
        require(any(sub in p.parents and size for p, size in files.items()), f'missing/empty subpackage: {path}')
        bundles.append(sub)

    settings_files = [p for p in files if p.parent == game / 'src'
                      and re.fullmatch(r'settings(?:\.[\w-]+)?\.json', p.name)]
    require(len(settings_files) == 1, 'expected exactly one src/settings[.hash].json')
    settings = read_json(settings_files[0])
    require(obj(settings.get('engine'), 'settings.engine').get('platform') == TARGET,
            f'settings.engine.platform is not {TARGET}')
    version = settings.get('CocosEngine')
    require(isinstance(version, str) and re.fullmatch(VERSION, version), 'expected CocosEngine 3.8.x')
    require(not editor_version or version == editor_version, 'built engine version differs from project/editor')
    assets = obj(settings.get('assets'), 'settings.assets')
    require(not assets.get('remoteBundles'), 'remote bundles are outside this offline profile')
    plugins = obj(settings.get('plugins', {}), 'settings.plugins').get('jsList', [])
    require(isinstance(plugins, list), 'settings.plugins.jsList must be an array')
    for ref in plugins:
        nonempty(game / 'src' / relative(ref))
    scene = obj(settings.get('launch'), 'settings.launch').get('launchScene')
    require(isinstance(scene, str) and scene, 'settings: no launch scene')
    for p in files:
        if not re.fullmatch(r'config(?:\.[\w-]+)?\.json', p.name) or not any(b in p.parents for b in bundles):
            continue
        bundle = read_json(p)
        if scene not in obj(bundle.get('scenes', {}), f'{p}: scenes'):
            continue
        imports_dir = p.parent / relative(bundle.get('importBase', 'import'))
        require(any(imports_dir in f.parents and size for f, size in files.items()),
                f'launch scene bundle has no imported asset data: {imports_dir}')
        break
    else:
        raise ValueError('launch scene not found in a local Cocos bundle config')

    entries = []
    for path in sorted(files):
        digest = hashlib.sha256()
        with path.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(chunk)
        entries.append({'path': path.relative_to(root).as_posix(), 'bytes': files[path], 'sha256': digest.hexdigest()})
    return {'staticCheck': 'passed', 'simulator': 'not_run', 'device': 'not_run',
            'appidCheck': 'matched' if expected_appid else 'tt-prefix-only',
            'target': TARGET, 'engine': version, 'launchScene': scene, 'importDirectory': str(root),
            'runtimeRoot': game.relative_to(root).as_posix(), 'bytes': sum(files.values()), 'files': entries}


class NoStaticVersion(Exception):
    """No supported read-only probe for this installation."""


def pe_version(editor):
    # Support the standard system installation only. Never search PATH for PowerShell,
    # load a shell profile, interpolate the editor path into code, or execute the PE.
    shell_path = 'WindowsPowerShell/v1.0/powershell.exe'
    if os.name == 'nt':
        from ctypes import create_unicode_buffer, windll
        directory = create_unicode_buffer(32768)
        if not 0 < windll.kernel32.GetSystemDirectoryW(directory, len(directory)) < len(directory):
            raise NoStaticVersion
        shell = Path(directory.value) / shell_path
        win_path = str(editor)
    else:
        shell = Path('/mnt/c/Windows/System32') / shell_path
        if not shell.is_file() or not Path('/usr/bin/wslpath').is_file():
            raise NoStaticVersion
        win_path = subprocess.run(['/usr/bin/wslpath', '-w', str(editor)], capture_output=True,
                                  encoding='utf-8', check=True, timeout=10).stdout.rstrip('\r\n')
    if not re.match(r'^[A-Za-z]:\\', win_path) or not shell.is_file():
        raise NoStaticVersion
    script = ('$ErrorActionPreference="Stop"; [Console]::InputEncoding=[Text.UTF8Encoding]::new($false); '
              '$v=[Diagnostics.FileVersionInfo]::GetVersionInfo([Console]::In.ReadToEnd()); '
              'if ($v.ProductName -cne "CocosCreator") { exit 1 }; $v.ProductVersion')
    return subprocess.run([str(shell), '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
                          cwd=shell.parent, input=win_path, capture_output=True, encoding='utf-8',
                          check=True, timeout=30).stdout.strip()


def installed_version(editor, *, static_only=False):
    require(editor.is_file() and os.access(editor, os.X_OK) and
            editor.name.lower() in ('cocoscreator', 'cocoscreator.exe', 'cocoscreator.appimage'),
            'supply the installed CocosCreator executable (not Dashboard or cocos-cli)')
    # Read metadata belonging to this binary, not a user-supplied version or a directory name.
    if static_only and (os.name == 'nt' or editor.suffix.lower() == '.exe'):
        require(editor.suffix.lower() == '.exe', 'expected CocosCreator.exe on Windows')
        return pe_version(editor)
    info = editor.parent.parent / 'Info.plist'
    if editor.parent.name == 'MacOS' and info.is_file():
        with info.open('rb') as f:
            return plistlib.load(f).get('CFBundleShortVersionString')
    if os.name == 'nt':
        probe = subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
                                '(Get-Item -LiteralPath $env:YX_CREATOR_BINARY).VersionInfo.ProductVersion'],
                               env={**os.environ, 'YX_CREATOR_BINARY': str(editor)},
                               capture_output=True, text=True, timeout=30, check=True)
        return probe.stdout.strip()
    package = editor.parent / 'resources/app/package.json'
    if package.is_file():
        return read_json(package).get('version')
    if static_only:
        raise NoStaticVersion
    probe = subprocess.run([str(editor), '--version'], capture_output=True, text=True, timeout=30, check=True)
    versions = re.findall(r'^(?:Cocos\s*Creator\s+)?v?(3\.8\.\d+)\s*$', probe.stdout, re.I | re.M)
    require(len(versions) == 1, 'cannot verify installed Creator version; use a supported editor installation')
    return versions[0]


def run_creator(editor, project, config_path, log, timeout):
    argv = [str(editor), '--project', str(project), '--build', f'configPath={config_path}']
    with subprocess.Popen(argv, stdout=log, stderr=subprocess.STDOUT, start_new_session=os.name == 'posix') as proc:
        try:
            return proc.wait(timeout=timeout)
        except (subprocess.TimeoutExpired, KeyboardInterrupt):
            # Never kill by executable name: other projects may have an editor open.
            if os.name == 'posix':
                with suppress(ProcessLookupError):
                    os.killpg(proc.pid, signal.SIGKILL)
            else:
                proc.kill()  # Direct child only on Windows.
            raise


def project_version(project):
    version = obj(read_json(project / 'package.json').get('creator'), 'package.json creator').get('version')
    require(isinstance(version, str) and re.fullmatch(VERSION, version), 'project must pin creator.version to 3.8.x')
    require(any(p.is_file() for p in (project / 'assets').rglob('*.scene')), 'no saved assets/*.scene in project')
    return version


def read_profile(profile):
    cfg = read_json(profile)
    require(cfg.get('platform') == TARGET, f'expected Build panel profile for {TARGET}')
    return cfg, obj(obj(cfg.get('packages'), 'profile.packages').get(TARGET), TARGET)


def preflight(project, editor, profile):
    # Report only fixed states and a validated project version, never input paths, JSON or exceptions.
    report = {'status': 'invalid', 'project': 'invalid', 'creator': 'not_checked', 'profile': 'not_checked',
              'build': 'not_run', 'verify': 'not_run', 'simulator': 'not_run', 'device': 'not_run'}
    try:
        version = project_version(project)
    except (ValueError, OSError, RecursionError):
        report['next'] = 'Check project package.json (creator.version 3.8.x) and saved assets/*.scene.'
        return report, 1
    report.update(project='checked', projectVersion=version)

    if editor is not None:
        try:
            actual = installed_version(editor.resolve(strict=True), static_only=True)
            require(isinstance(actual, str) and re.fullmatch(r'[0-9]+(?:\.[0-9]+){2}', actual),
                    'invalid Creator version metadata')
            report['creator'] = 'matched' if actual == version else 'mismatch'
        except NoStaticVersion:
            report['creator'] = 'unverified'
        except Exception:
            # Keep all metadata parser/probe failures private (including malformed plists).
            report['creator'] = 'invalid'

    report['profile'] = 'not_provided'
    if profile is not None:
        try:
            _, platform = read_profile(profile)
            appid = platform.get('appid')
            if appid is None or appid == '':
                report['profile'] = 'missing_appid'
            else:
                require_appid(appid)
                report['profile'] = 'tt_format_only'
        except (ValueError, OSError, RecursionError):
            report['profile'] = 'invalid'

    if report['creator'] in ('invalid', 'mismatch'):
        report['next'] = 'Check the installed Creator executable and its exact project patch version.'
        return report, 1
    if report['profile'] == 'invalid':
        report['next'] = 'Check the exported ByteDance Build panel JSON, platform package and AppID format.'
        return report, 1
    report['status'] = 'incomplete'
    if report['profile'] != 'tt_format_only':
        report['next'] = 'Have the project owner export the ByteDance profile with the assigned game AppID.'
    elif report['creator'] != 'matched':
        report['next'] = 'Confirm the exact installed Creator version on the build host.'
    else:
        report.update(status='inputs_checked', next='Run build separately on the build host with a fresh output directory.')
        return report, 0
    return report, 3


def build(project, editor, profile, output, timeout):
    require(1 <= timeout <= 86400, '--timeout-seconds must be between 1 and 86400')
    project = project.resolve(strict=True)
    editor = editor.resolve(strict=True)
    version = project_version(project)
    cfg, platform = read_profile(profile)
    appid = require_appid(platform.get('appid'))

    # Do not resolve away a dangling symlink. Reject linked ancestors and reserve a new
    # top-level directory atomically; never clear, replace or reuse even an empty one.
    output = output.absolute()
    require('..' not in output.parts and not re.search(r'[;=\r\n]', str(output)), 'unsafe build path')
    require(not output.is_symlink() and output.parent.resolve(strict=True) == output.parent,
            'output parent must exist without symlink aliases (use its physical path)')
    require(output != Path(output.anchor) and output != Path.home().resolve(), 'refusing root/home as output')
    require(not output.is_relative_to(project) and not project.is_relative_to(output),
            'output and source project must be disjoint')
    require(not output.is_relative_to(editor.parent), 'do not build into the Creator installation')
    require(not output.exists(), f'output already exists: {output}')
    markers = ('project.config.json', 'game.json', 'game.js', 'index.html')
    require(not any((parent / marker).is_file() for parent in output.parents for marker in markers),
            'do not nest a run inside an existing game export')
    actual = installed_version(editor)
    require(actual == version, f'Creator version mismatch: project {version}, editor {actual!r}')
    output.mkdir(mode=0o700)
    print(f'Local run directory: {output}', file=sys.stderr, flush=True)
    # Only import fields for a local trial. Never forward output paths, arbitrary
    # packages, upload hooks or raw --build arguments from a Build panel export.
    effective = {k: cfg[k] for k in ('startScene', 'scenes', 'debug', 'md5Cache', 'startSceneAssetBundle') if k in cfg}
    effective.update({'platform': TARGET, 'buildPath': str(output / 'build'), 'outputName': TARGET,
                      'taskName': TARGET, 'stage': 'build', 'packages': {TARGET: {
                          k: platform[k] for k in ('appid', 'orientation') if k in platform}}})
    config_path = output / 'config.json'
    write_json(config_path, effective)
    stage, exit_code = 'creator', None
    root = output / 'build' / TARGET
    try:
        with (output / 'creator.log').open('xb') as log:
            exit_code = run_creator(editor, project, config_path, log, timeout)
        require(exit_code == 36, f'Creator exited {exit_code} (only 36 is success)')
        stage = 'verify'
        require(root.resolve() == root, 'linked build output')
        report = verify(root, appid, version)
    except (OSError, ValueError, subprocess.TimeoutExpired, KeyboardInterrupt) as exc:
        if isinstance(exc, subprocess.TimeoutExpired):
            reason = f'Creator timed out after {timeout}s'
        elif isinstance(exc, KeyboardInterrupt):
            reason = 'interrupted by operator'
        else:
            reason = str(exc)
        write_json(output / 'failure.json', {'stage': stage, 'error': reason, 'creatorExit': exit_code,
                                             'timeoutSeconds': timeout, 'simulator': 'not_run', 'device': 'not_run'})
        raise ValueError(f'{reason}; see {output} (failure.json, creator.log); retry with a new --out') from exc
    report.update({'creatorExit': exit_code, 'creatorExecutable': str(editor), 'project': str(project)})
    write_json(output / 'report.json', report)
    print(f'Static checks passed. Import: {root}\nEvidence: {output / "report.json"}\nSimulator/device: NOT RUN')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    b = sub.add_parser('build', help='invoke the matching installed Creator on an existing project')
    for flag, help_text in [('project', 'existing Cocos source directory'), ('creator', 'installed editor executable'),
                            ('profile', 'exported ByteDance Build panel JSON'), ('out', 'new, non-existing run directory')]:
        b.add_argument('--' + flag, type=Path, required=True, help=help_text)
    b.add_argument('--timeout-seconds', type=int, default=1800,
                   help='maximum wait for Creator --build in seconds (1-86400; default: %(default)s)')
    v = sub.add_parser('verify', help='read-only checks; print JSON file inventory to stdout')
    v.add_argument('directory', type=Path, help='export directory containing project.config.json')
    v.add_argument('--expect-appid', help='compare existing project AppID (not account authorization)')
    p = sub.add_parser('preflight', allow_abbrev=False, help='check local build inputs without launching Creator; print JSON')
    p.add_argument('--project', type=Path, required=True, help='existing Cocos source directory')
    p.add_argument('--creator', type=Path, help='installed editor executable (static metadata only)')
    p.add_argument('--profile', type=Path, help='existing ByteDance Build panel JSON, if available')
    args, extra = parser.parse_known_args()
    if extra:
        # argparse normally echoes unknown values (possibly an AppID or private path).
        if args.command == 'preflight':
            p.error('unexpected preflight arguments; see preflight --help')
        parser.error('unrecognized arguments: ' + ' '.join(extra))
    if args.command == 'preflight':
        report, code = preflight(args.project, args.creator, args.profile)
        print(json.dumps(report))
        parser.exit(code)
    try:
        if args.command == 'verify':
            if args.expect_appid is not None:
                require_appid(args.expect_appid)
            print(json.dumps(verify(args.directory.absolute(), args.expect_appid), ensure_ascii=False, indent=2))
        else:
            build(args.project, args.creator, args.profile, args.out, args.timeout_seconds)
    except (OSError, ValueError, subprocess.SubprocessError, plistlib.InvalidFileException) as exc:
        parser.exit(1, f'ERROR: {exc}\n')


if __name__ == '__main__':
    main()
