"""Local streaming speech on 16 kHz mono PCM. Models and audio stay on this Mac."""
import importlib.util
import json
from pathlib import Path
import threading
import time
import uuid

MODEL = Path(__file__).parent / 'models' / 'vosk-model-small-en-us-0.15'

class SpeechService:
    def __init__(self):
        self.model = None
        self.lock = threading.Lock()
        self.sessions = {}

    def available(self):
        return MODEL.is_dir() and importlib.util.find_spec('vosk') is not None

    def start(self):
        if not self.available():
            raise ValueError('Local dictation needs setup. Run python3 setup_speech.py, then restart Signal.')
        from vosk import Model, KaldiRecognizer, SetLogLevel
        with self.lock:
            self.sessions = {k: v for k, v in self.sessions.items() if time.monotonic()-v['t'] < 120}
            if len(self.sessions) >= 4:
                raise ValueError('Close another dictation preview before starting one.')
            if self.model is None:
                SetLogLevel(-1)
                self.model = Model(str(MODEL))
            recognizer = KaldiRecognizer(self.model, 16000)
            recognizer.SetWords(True)
            recognizer.SetPartialWords(True)
            sid = uuid.uuid4().hex
            self.sessions[sid] = {'recognizer': recognizer, 'lock': threading.Lock(), 't': time.monotonic(),
                                  'seq': 0, 'bytes': 0, 'segments': [], 'last': None}
        return {'id': sid, 'sampleRate': 16000, 'engine': 'vosk-0.3.44-small-en-us-0.15'}

    @staticmethod
    def segment(result, final):
        words = result.get('result' if final else 'partial_result', [])
        text = result.get('text' if final else 'partial', '').strip()
        if not text or not words:
            return None
        return {'start': words[0]['start'], 'end': words[-1]['end'], 'text': text,
                'words': words, 'final': final, 'timing': 'audio-offset-estimate'}

    def feed(self, sid, pcm, seq, final=False):
        with self.lock:
            s = self.sessions.get(sid)
        if s is None:
            raise ValueError('Dictation stream ended or expired.')
        with s['lock']:
            if seq == s['seq']-1 and not final:
                return s['last']
            if seq != s['seq']:
                raise ValueError('Dictation audio arrived out of order.')
            if s['bytes']+len(pcm) > 16000*2*3600:
                raise ValueError('Dictation exceeded one hour.')
            s['t'] = time.monotonic()
            s['bytes'] += len(pcm)
            if final or s['recognizer'].AcceptWaveform(pcm):
                raw = s['recognizer'].FinalResult() if final else s['recognizer'].Result()
                segment = self.segment(json.loads(raw), True)
                if segment:
                    s['segments'].append(segment)
                partial = None
            else:
                partial = self.segment(json.loads(s['recognizer'].PartialResult()), False)
            result = {'segments': s['segments'] + ([partial] if partial else []), 'audioSeconds': s['bytes']/32000}
            s['seq'] += 1
            s['last'] = result
        if final:
            with self.lock:
                self.sessions.pop(sid, None)
        return result

speech = SpeechService()
