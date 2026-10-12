#!/usr/bin/env python3
"""Install the optional local English recognizer; no recordings leave the Mac."""
import hashlib
import os
import platform
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.request
import venv
import zipfile

ROOT = Path(__file__).resolve().parent
URL = 'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip'
SHA256 = '30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498'
MODEL = ROOT / 'models' / 'vosk-model-small-en-us-0.15'

if __name__ == '__main__':
    if sys.platform == 'darwin' and platform.machine() != 'arm64' and subprocess.check_output(['/usr/sbin/sysctl', '-n', 'hw.optional.arm64'], text=True).strip() == '1':
        os.execv('/usr/bin/arch', ['arch', '-arm64', sys.executable, str(Path(__file__).resolve())])
    python = ROOT / '.venv' / 'bin' / 'python'
    if not python.is_file():
        venv.create(ROOT / '.venv', with_pip=True)
    subprocess.run([str(python), '-m', 'pip', 'install', '-r', str(ROOT/'requirements-speech.txt')], check=True)
    if not MODEL.is_dir():
        print('Downloading the 40 MB English model…', flush=True)
        with tempfile.TemporaryDirectory(prefix='signal-model-') as directory:
            archive = Path(directory)/'model.zip'
            urllib.request.urlretrieve(URL, archive)
            if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA256:
                sys.exit('Model checksum mismatch; nothing extracted.')
            with zipfile.ZipFile(archive) as source:
                for name in source.namelist():
                    if Path(name).is_absolute() or '..' in Path(name).parts:
                        sys.exit('Unsafe model archive path.')
                source.extractall(ROOT/'models')
    print('Local dictation installed. Start Signal with python3 start.py.')
