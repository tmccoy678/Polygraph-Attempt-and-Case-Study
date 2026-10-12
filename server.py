#!/usr/bin/env python3
"""Signal — a loopback-only, local physiology experiment prototype."""
import argparse
import csv
import io
import json
import math
import mimetypes
import os
import re
import secrets
import tempfile
import threading
import time
import traceback
import uuid
import zipfile
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from datetime import datetime, timezone
from speech import speech
from analysis import import_heart_rate, summarize

ROOT = Path(__file__).resolve().parent
TOKEN = secrets.token_urlsafe(32)
LOCK = threading.RLock()
DATA = ROOT / 'sessions'
PORT = 8766
SESSION_ID = re.compile(r'^[a-f0-9]{32}$')


def folder(sid):
    if not SESSION_ID.fullmatch(sid):
        raise ValueError('Invalid session.')
    return DATA / sid


def read_session(sid):
    return json.loads((folder(sid) / 'session.json').read_text())


def save_session(session):
    d = folder(session['id'])
    d.mkdir(mode=0o700, parents=True, exist_ok=True)
    temp = d / 'session.tmp'
    temp.write_text(json.dumps(session, separators=(',', ':'), allow_nan=False))
    temp.replace(d / 'session.json')


def protocol():
    # Full crossing prevents answer direction and task difficulty revealing the label.
    trials = []
    for repeat in range(2):
        for difficulty in ('simple', 'arithmetic'):
            for fact in (True, False):
                for condition in ('truth', 'false'):
                    if difficulty == 'simple':
                        stimulus = 'circle' if fact else 'square'
                        question = 'Is this a circle?'
                    else:
                        a, b = secrets.choice([17, 23, 28, 34]), secrets.choice([16, 19, 27, 38])
                        total = a + b + (0 if fact else secrets.choice([-2, -1, 1, 2]))
                        stimulus = f'{a} + {b} = {total}'
                        question = 'Is this equation correct?'
                    expected = fact if condition == 'truth' else not fact
                    trials.append({'condition': condition, 'difficulty': difficulty,
                                   'stimulus': stimulus, 'question': question,
                                   'expected': 'yes' if expected else 'no'})
    secrets.SystemRandom().shuffle(trials)
    return [dict(t, index=i + 1) for i, t in enumerate(trials)]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # Do not log filenames, samples, or access tokens.

    def send_headers(self, status, content_type, length, extra=None):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(length))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()

    def send_json(self, obj, status=200):
        data = json.dumps(obj, allow_nan=False).encode()
        self.send_headers(status, 'application/json', len(data))
        self.wfile.write(data)

    def safe_host(self):
        return self.headers.get('Host', '') in (f'127.0.0.1:{PORT}', f'localhost:{PORT}')

    def do_GET(self):
        if not self.safe_host():
            return self.send_json({'error': 'Loopback host required.'}, 403)
        url = urlparse(self.path)
        parts = url.path.strip('/').split('/')
        try:
            if url.path == '/api/status':
                return self.send_json({'app': 'signal-local-prototype', 'version': 1})
            if url.path == '/api/config':
                return self.send_json({'token': TOKEN, 'dataPath': str(DATA), 'speechReady': speech.available()})
            if url.path == '/api/sessions':
                items = []
                for p in DATA.glob('*/session.json'):
                    s = json.loads(p.read_text())
                    items.append({k: s.get(k) for k in ('id', 'name', 'created', 'status', 'started', 'ended')})
                return self.send_json(sorted(items, key=lambda s: s['created'], reverse=True))
            if len(parts) >= 3 and parts[:2] == ['api', 'sessions']:
                s = read_session(parts[2])
                if len(parts) == 3:
                    return self.send_json({'session': s, 'analysis': summarize(s)})
                if parts[3] == 'video':
                    return self.send_file(folder(s['id']) / ('video.' + s.get('videoExtension', 'webm')), range_ok=True)
                if parts[3] == 'export':
                    data = json.dumps({'session': s, 'analysis': summarize(s)}, indent=2).encode()
                    self.send_headers(200, 'application/json', len(data), {'Content-Disposition': 'attachment; filename="signal-session.json"'})
                    return self.wfile.write(data)
                if parts[3] == 'heart.csv':
                    out = io.StringIO(); writer = csv.writer(out)
                    writer.writerow(['timestamp', 'bpm', 'source'])
                    writer.writerows((datetime.fromtimestamp(r['t']/1000, timezone.utc).isoformat(), r['bpm'], r['source']) for r in s.get('heartRate', []))
                    data = out.getvalue().encode()
                    self.send_headers(200, 'text/csv', len(data), {'Content-Disposition': 'attachment; filename="session-heart-rate.csv"'})
                    return self.wfile.write(data)
            target = ROOT / 'static' / ('index.html' if url.path == '/' else url.path.lstrip('/'))
            if not target.resolve().is_relative_to((ROOT / 'static').resolve()):
                raise ValueError('Invalid path.')
            return self.send_file(target)
        except (FileNotFoundError, ValueError):
            return self.send_json({'error': 'Not found.'}, 404)

    def send_file(self, path, range_ok=False):
        size = path.stat().st_size
        ctype = mimetypes.guess_type(path)[0] or 'application/octet-stream'
        if path.suffix == '.mjs': ctype = 'text/javascript'
        start, end, status, extra = 0, size - 1, 200, {}
        requested = self.headers.get('Range', '') if range_ok else ''
        if requested:
            m = re.fullmatch(r'bytes=(\d+)-(\d*)', requested)
            if not m: return self.send_json({'error': 'Invalid range.'}, 416)
            start, end = int(m[1]), min(size - 1, int(m[2]) if m[2] else size - 1)
            if start > end: return self.send_json({'error': 'Invalid range.'}, 416)
            status, extra['Content-Range'] = 206, f'bytes {start}-{end}/{size}'
        if range_ok: extra['Accept-Ranges'] = 'bytes'
        self.send_headers(status, ctype, max(0, end - start + 1), extra)
        with path.open('rb') as f:
            f.seek(start); remaining = end - start + 1
            while remaining > 0:
                chunk = f.read(min(65536, remaining))
                if not chunk: break
                self.wfile.write(chunk); remaining -= len(chunk)

    def body_json(self):
        length = int(self.headers.get('Content-Length', '0'))
        if not 0 < length <= 24 * 1024**2: raise ValueError('Invalid request size.')
        return json.loads(self.rfile.read(length))

    def do_POST(self):
        origin = self.headers.get('Origin', '')
        if (not self.safe_host() or self.headers.get('X-Signal-Token') != TOKEN
                or origin not in ('', f'http://127.0.0.1:{PORT}', f'http://localhost:{PORT}')):
            return self.send_json({'error': 'Local session required.'}, 403)
        url = urlparse(self.path); parts = url.path.strip('/').split('/')
        try:
            if url.path == '/api/speech':
                return self.send_json(speech.start())
            if len(parts) == 4 and parts[:2] == ['api', 'speech'] and parts[3] in ('audio', 'finish'):
                seq = int(parse_qs(url.query).get('seq', ['-1'])[0])
                length = int(self.headers.get('Content-Length', '0'))
                final = parts[3] == 'finish'
                if not final and (length <= 0 or length > 64000 or length % 2):
                    raise ValueError('Invalid dictation audio block.')
                if final and length > 100: raise ValueError('Invalid dictation finish request.')
                pcm = self.rfile.read(length)
                if len(pcm) != length: raise ValueError('Incomplete dictation audio block.')
                return self.send_json(speech.feed(parts[2], b'' if final else pcm, seq, final=final))
            if url.path == '/api/sessions':
                body = self.body_json()
                mode = 'guided' if body.get('mode') == 'guided' else 'check'
                s = {'id': uuid.uuid4().hex, 'name': str(body.get('name') or 'Session')[:80], 'mode': mode,
                     'created': time.time() * 1000, 'status': 'recording',
                     'videoExtension': 'mp4' if body.get('mime', '').startswith('video/mp4') else 'webm',
                     'videoChunks': 0, 'plannedTrials': protocol() if mode == 'guided' else [], 'trials': [], 'frames': [],
                     'heartRate': [], 'heartOffsetSeconds': 0, 'protocolVersion': 1,
                     'baselineSeconds': 45, 'trialSeconds': 30,
                     'measurementNote': 'MediaPipe blendshape estimates, not certified FACS coding or emotion labels.'}
                with LOCK: save_session(s)
                return self.send_json(s)
            if len(parts) != 4 or parts[:2] != ['api', 'sessions']:
                raise ValueError('Unknown request.')
            sid, action = parts[2:]
            if action == 'segments':
                body=self.body_json()
                with LOCK:
                    s=read_session(sid)
                    if s['status']=='recording' or not s.get('ended'): raise ValueError('Save the recording before labeling segments.')
                    segments=s.get('segments',[])
                    identifier=body.get('id')
                    if identifier is not None and not any(x['id']==identifier for x in segments): raise ValueError('Segment not found.')
                    if body.get('remove') is True:
                        if not identifier: raise ValueError('Choose a segment to remove.')
                        segments=[x for x in segments if x['id']!=identifier]
                    else:
                        start,end=body.get('start'),body.get('end')
                        if (any(type(v) not in (int,float) or not math.isfinite(v) for v in (start,end))
                                or not s['started']<=start<end<=s['ended']): raise ValueError('Choose a segment within the recording.')
                        label=body.get('label','unlabeled');context=body.get('context','unknown')
                        if label not in ('unlabeled','baseline','truth','false','anticipation','response','recovery'): raise ValueError('Invalid segment label.')
                        if context not in ('unknown','quiet','speaking','listening','movement'): raise ValueError('Invalid segment context.')
                        for key in ('valence','arousal'):
                            value=body.get(key)
                            if value is not None and (type(value) is not int or not 1<=value<=9): raise ValueError('Ratings must be whole numbers from 1 to 9 or left unrated.')
                        baseline=body.get('baselineId') or None
                        if baseline and (label=='baseline' or baseline==identifier or not any(x['id']==baseline and x['label']=='baseline' for x in segments)): raise ValueError('Choose an existing baseline segment.')
                        if not identifier and len(segments)>=100: raise ValueError('A session can contain up to 100 labeled segments.')
                        segment={'id':identifier or uuid.uuid4().hex,'start':start,'end':end,'label':label,'context':context,
                                 'valence':body.get('valence'),'arousal':body.get('arousal'),'baselineId':baseline,'source':'participant'}
                        segments=[segment if x['id']==identifier else x for x in segments] if identifier else segments+[segment]
                    baselines={x['id'] for x in segments if x['label']=='baseline'}
                    s['segments']=[{**x,'baselineId':x.get('baselineId') if x.get('baselineId') in baselines else None} for x in segments]
                    save_session(s)
                return self.send_json({'session':s,'analysis':summarize(s)})
            if action == 'video':
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= 32 * 1024**2: raise ValueError('Invalid video chunk size.')
                seq = int(parse_qs(url.query).get('seq', ['-1'])[0])
                chunk = self.rfile.read(length)
                if len(chunk) != length: raise ValueError('Incomplete video chunk.')
                with LOCK:
                    s = read_session(sid)
                    if s['status'] != 'recording': raise ValueError('Recording has ended.')
                    if seq < s['videoChunks']: return self.send_json({'saved': True})
                    if seq != s['videoChunks']: raise ValueError('Video chunks arrived out of order.')
                    with (folder(sid) / ('video.' + s['videoExtension'])).open('ab') as f: f.write(chunk)
                    s['videoChunks'] += 1; save_session(s)
                return self.send_json({'saved': True})
            if action == 'finish':
                body = self.body_json()
                with LOCK:
                    s = read_session(sid)
                    if s['status'] != 'recording': raise ValueError('This session is already saved.')
                    for k in ('started', 'ended'):
                        if not isinstance(body.get(k), (float, int)) or not math.isfinite(body[k]): raise ValueError('Invalid session time.')
                    if not body['started'] < body['ended'] <= body['started'] + 3600000: raise ValueError('Invalid duration.')
                    frames = body.get('frames', [])
                    if len(frames) > 60000: raise ValueError('Too many samples.')
                    for f in frames:
                        if not body['started'] <= f['t'] <= body['ended']: raise ValueError('Sample outside session.')
                    transcript = body.get('transcript', [])
                    if not isinstance(transcript, list) or len(transcript) > 10000: raise ValueError('Invalid transcript.')
                    for phrase in transcript:
                        if (not isinstance(phrase, dict) or not isinstance(phrase.get('text'), str)
                                or len(phrase['text']) > 10000
                                or not all(isinstance(phrase.get(k), (int, float)) and math.isfinite(phrase[k]) for k in ('start', 'end'))
                                or not body['started'] <= phrase['start'] <= phrase['end'] <= body['ended']):
                            raise ValueError('Invalid transcript timing or text.')
                    planned = {t['index']: t for t in s['plannedTrials']}
                    trials = []
                    for actual in body.get('trials', []):
                        p = dict(planned[actual['index']])
                        p.update({k: actual.get(k) for k in ('start', 'cue', 'end', 'answer', 'answerTime')})
                        trials.append(p)
                    s.update({'started': body['started'], 'ended': body['ended'], 'trials': trials,
                              'frames': frames, 'transcript': transcript, 'events': body.get('events', [])[:10000], 'measurementConfig': body.get('measurementConfig', {}), 'notes': str(body.get('notes', ''))[:2000],
                              'status': 'complete' if len(trials) == len(s['plannedTrials']) and body.get('complete') else 'interrupted'})
                    save_session(s)
                return self.send_json({'session': s, 'analysis': summarize(s)})
            if action == 'heart':
                s = read_session(sid)
                if not s.get('ended'): raise ValueError('Finish the session before importing Watch data.')
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= 4 * 1024**3: raise ValueError('File must be smaller than 4 GB.')
                filename = parse_qs(url.query).get('name', ['export.zip'])[0]
                with tempfile.TemporaryFile() as f:
                    remaining = length
                    while remaining:
                        chunk = self.rfile.read(min(1024**2, remaining))
                        if not chunk: raise ValueError('Upload was interrupted.')
                        f.write(chunk); remaining -= len(chunk)
                    f.seek(0)
                    records, excluded = import_heart_rate(f, filename, s['started'], s['ended'])
                with LOCK:
                    s = read_session(sid); s['heartRate'] = records; save_session(s)
                return self.send_json({'session': s, 'analysis': summarize(s), 'excluded': excluded})
            if action == 'offset':
                body = self.body_json(); offset = float(body.get('seconds', 0))
                if not math.isfinite(offset) or abs(offset) > 120: raise ValueError('Offset must be between -120 and 120 seconds.')
                with LOCK:
                    s = read_session(sid); s['heartOffsetSeconds'] = offset; save_session(s)
                return self.send_json({'session': s, 'analysis': summarize(s)})
            raise ValueError('Unknown request.')
        except (ValueError, KeyError, TypeError, FileNotFoundError, csv.Error, zipfile.BadZipFile, ET.ParseError) as e:
            self.send_json({'error': str(e)[:500]}, 400)
        except Exception:
            traceback.print_exc()
            self.send_json({'error': 'The local request could not be completed. Your existing saved data has been preserved.'}, 500)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('--port', type=int, default=8766)
    parser.add_argument('--data', type=Path, default=DATA)
    args = parser.parse_args(); PORT, DATA = args.port, args.data.resolve()
    os.umask(0o077); DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    print(f'Signal is ready at http://127.0.0.1:{PORT}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
