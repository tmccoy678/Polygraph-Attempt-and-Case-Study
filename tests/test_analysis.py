import io
import sys
import unittest
import zipfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from analysis import import_heart_rate, timestamp, summarize
from server import protocol


class ImportTests(unittest.TestCase):
    def test_timezone_required_and_equivalent(self):
        self.assertEqual(timestamp('2026-10-12T15:00:00Z'), timestamp('2026-10-12 10:00:00 -0500'))
        with self.assertRaises(ValueError): timestamp('2026-10-12T10:00:00')

    def test_zip_filters_type_device_manual_time_and_duplicates(self):
        stamp='2026-10-12 10:00:00 -0500'; start=timestamp(stamp)
        def record(**overrides):
            attrs=dict(type='HKQuantityTypeIdentifierHeartRate', sourceName='Taylor’s Apple Watch',unit='count/min',startDate=stamp,value='72')
            attrs.update(overrides)
            return '<Record '+ ' '.join(f'{k}="{v}"' for k,v in attrs.items())+'/>'
        valid=record()
        xml='<HealthData>'+valid+valid+record(type='HKQuantityTypeIdentifierStepCount')+record(sourceName='iPhone')+record(startDate='2020-01-01T00:00:00Z')+record(value='nan')+record(value='280')+valid.replace('/>','><MetadataEntry key="HKWasUserEntered" value="1"/></Record>')+'</HealthData>'
        file=io.BytesIO()
        with zipfile.ZipFile(file,'w') as z:
            z.writestr('apple_health_export/export.xml',xml)
            z.writestr('../../unrelated.txt','Must not be extracted')
        file.seek(0)
        rows, _=import_heart_rate(file,'export.zip',start,start+30000)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['bpm'],72)
        self.assertEqual(set(rows[0]),{'t','bpm','source'})

    def test_csv_accepts_explicit_offsets_rejects_no_matches(self):
        start=timestamp('2026-10-12T15:00:00Z')
        rows,_=import_heart_rate(io.BytesIO(b'timestamp,bpm\n2026-10-12T10:00:00-05:00,78\n'),'heart.csv',start,start+30000)
        self.assertIn('not verified',rows[0]['source'])
        with self.assertRaises(ValueError):
            import_heart_rate(io.BytesIO(b'timestamp,bpm\n2026-10-12T10:00:00,78\n'),'heart.csv',start,start+30000)


class ExperimentTests(unittest.TestCase):
    def test_protocol_is_balanced_for_condition_difficulty_and_response(self):
        trials=protocol()
        self.assertEqual(len(trials),16)
        for condition in ('truth','false'):
            for difficulty in ('simple','arithmetic'):
                for response in ('yes','no'):
                    self.assertEqual(sum(t['condition']==condition and t['difficulty']==difficulty and t['expected']==response for t in trials),2)

    def test_missing_and_nonadherent_trials_are_not_evidence(self):
        trial=dict(index=1,condition='false',difficulty='simple',expected='yes',answer='no',start=0,cue=10000,end=30000)
        frames=[dict(t=t,face=True,blink=.1 if t<10000 else .8) for t in range(0,30000,100)]
        session={'trials':[trial],'frames':frames,'heartRate':[{'t':0,'bpm':70},{'t':20000,'bpm':90}]}
        result=summarize(session)
        self.assertEqual(result['adherentTrials'],0)
        self.assertIsNone(result['trials'][0]['values']['heart'])
        self.assertTrue(all(c['difference'] is None for c in result['comparison']))
        trial['answer']='yes'
        result=summarize(session)
        self.assertAlmostEqual(result['trials'][0]['values']['blink'],.7)
        self.assertEqual(result['comparison'][0]['counts'],[0,1])
        session['frames']=[dict(t=t,face=False) for t in range(0,30000,100)]
        self.assertIsNone(summarize(session)['trials'][0]['values']['blink'])


if __name__=='__main__': unittest.main()
