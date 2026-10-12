#!/usr/bin/env python3
"""Start Signal without installing a login item or background service."""
import argparse
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
URL = 'http://127.0.0.1:8766/'


def ready():
    try:
        with urllib.request.urlopen(URL + 'api/status', timeout=1) as response:
            data = json.load(response)
        if data.get('app') != 'signal-local-prototype':
            raise RuntimeError('Port 8766 is used by another app.')
        return True
    except urllib.error.URLError:
        return False


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if not ready():
        python = ROOT / '.venv' / 'bin' / 'python'
        command = [str(python) if python.is_file() else sys.executable, str(ROOT / 'server.py')]
        if sys.platform == 'darwin' and subprocess.check_output(['/usr/sbin/sysctl', '-n', 'hw.optional.arm64'], text=True).strip() == '1':
            command = ['/usr/bin/arch', '-arm64', *command]
        child = subprocess.Popen(command, cwd=ROOT,
                                 stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                 stderr=subprocess.DEVNULL, start_new_session=True)
        for _ in range(50):
            if ready():
                break
            if child.poll() is not None:
                raise SystemExit('Signal could not start. Run server.py in Terminal to see the error.')
            time.sleep(.1)
        else:
            raise SystemExit('Signal did not become ready.')
    print(URL)
    if not args.no_browser:
        browser = Path.home() / '.codex/codex-browser/bin/codex-browser'
        if not browser.is_file():
            raise SystemExit('The isolated Codex browser launcher was not found. Open the printed local URL in your chosen browser.')
        for command in (['start'], ['open', URL], ['show']):
            subprocess.run([str(browser), *command], check=True, stdout=subprocess.DEVNULL)
