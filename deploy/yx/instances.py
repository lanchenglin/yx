#!/usr/bin/env python3
"""Operate separate local workbenches. Never mount another operator's workspace."""
import argparse
import os
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]


def project_name(label):
    if not isinstance(label, str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,31}', label):
        raise ValueError('Use a lowercase instance label (1–32 letters/digits/hyphens, first a letter)')
    return 'yx-user-' + label


def compose(label, port):
    if not 1024 <= port <= 65535:
        raise ValueError('Use an explicit unprivileged loopback port (1024–65535)')
    cmd = ['docker', 'compose', '--env-file', os.devnull, '-f', str(ROOT / 'compose.yaml'), '-p', project_name(label)]
    return cmd, {**os.environ, 'YX_PORT': str(port)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['up', 'status', 'stop'])
    parser.add_argument('label', help='Private per-operator deployment label, not an email or a user-supplied project ID')
    parser.add_argument('--port', required=True, type=int)
    args = parser.parse_args()
    try:
        cmd, env = compose(args.label, args.port)
        if args.command == 'up':
            # Refuse silent endpoint reassignment; to change it intentionally stop the instance first.
            running = subprocess.run([*cmd, 'ps', '-q', 'gateway'], env=env, capture_output=True, text=True, check=True).stdout.strip()
            if running:
                port = subprocess.check_output([*cmd, 'port', 'gateway', '8080'], env=env, text=True).strip()
                if port != f'127.0.0.1:{args.port}':
                    parser.error('Running instance has a different published port; use its original port or stop it first')
            operation = ['up', '-d', '--build', '--wait', '--wait-timeout', '240']
        elif args.command == 'status':
            operation = ['ps', '-a']
        else:
            operation = ['stop']  # Never erase projects or credentials as an ordinary stop.
        subprocess.run([*cmd, *operation], env=env, check=True)
        if args.command == 'up':
            print(f'Workbench: http://127.0.0.1:{args.port}/ (Basic user yx). To view this instance password in a private terminal:')
            print(f'docker compose -p {project_name(args.label)} -f {str(ROOT / "compose.yaml")!r} exec -T gateway cat /run/yx-access/password')
    except ValueError as exc:
        parser.error(str(exc))
    except subprocess.CalledProcessError as exc:
        parser.exit(exc.returncode or 1, 'Compose operation failed; volumes have not been removed.\n')


if __name__ == '__main__':
    main()
