import unittest
import wave
from pathlib import Path
from speech import SpeechService

class SpeechTests(unittest.TestCase):
    @unittest.skipUnless(SpeechService().available(), 'Run setup_speech.py for local recognizer integration')
    def test_streamed_words_have_audio_times_and_finish_releases_stream(self):
        service = SpeechService()
        stream = service.start()
        with wave.open(str(Path(__file__).parent/'fixtures'/'speech.wav')) as audio:
            seq = 0
            while pcm := audio.readframes(8000):
                result = service.feed(stream['id'], pcm, seq)
                seq += 1
        result = service.feed(stream['id'], b'', seq, final=True)
        text = ' '.join(s['text'] for s in result['segments'])
        self.assertIn('microphone test', text)
        self.assertGreater(len(result['segments']), 0)
        words = [w for s in result['segments'] for w in s['words']]
        self.assertTrue(all(0 <= w['start'] < w['end'] <= result['audioSeconds'] for w in words))
        with self.assertRaisesRegex(ValueError, 'ended or expired'):
            service.feed(stream['id'], b'', seq+1, final=True)
