"""Local import and descriptive analysis. No deception classifier or emotion inference."""
import csv
import io
import math
import statistics
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime

FEATURES = {
    'blink': 'Eye closure', 'jaw': 'Jaw opening', 'brow': 'Inner brow raise',
    'smile': 'Lip-corner raise', 'motion': 'Image movement',
    'lipGap': 'Front lip gap / mouth width', 'browOuter': 'Outer brow raise',
    'browDown': 'Brow lowering', 'eyeWide': 'Eye widening', 'lidTight': 'Lid tightening',
    'cheek': 'Cheek raise', 'lipPress': 'Lip pressing', 'nose': 'Nose wrinkle',
    'upperLipRaise': 'Upper-lip raise', 'lipCornerDown': 'Lip-corner lowering', 'lipPucker': 'Lip puckering',
}
SEGMENT_FEATURES = {**FEATURES, 'neck':'Neck motion', 'headMotion':'Head movement',
                    'irisX':'Eye direction horizontal', 'irisY':'Eye direction vertical', 'audio':'Microphone level',
                    'irisRawX':'Uncentered eye direction horizontal', 'irisRawY':'Uncentered eye direction vertical'}
for key in ('blink','browOuter','browDown','eyeWide','lidTight','cheek','smile','lipPress','nose','upperLipRaise','lipCornerDown'):
    for side in ('Left','Right'):
        SEGMENT_FEATURES[key+side] = FEATURES[key]+' · '+side.lower()
for side in ('Left','Right'):
    for axis in ('X','Y'):
        SEGMENT_FEATURES['iris'+side+axis] = side+' iris · '+axis


def timestamp(value):
    value = value.strip().replace('Z', '+00:00')
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        dt = datetime.strptime(value, '%Y-%m-%d %H:%M:%S %z')
    if dt.tzinfo is None:
        raise ValueError('Heart-rate timestamps must include a timezone, such as -05:00 or Z.')
    return dt.timestamp() * 1000


def import_heart_rate(file, filename, start, end):
    """Only keep heart-rate records near this session. Never extract a ZIP to disk."""
    result, seen, excluded = [], set(), 0

    def add(date, value, source, unit='count/min'):
        nonlocal excluded
        if unit not in ('count/min', 'bpm', 'BPM'):
            excluded += 1
            return
        try:
            t, bpm = timestamp(date), float(value)
        except (ValueError, TypeError):
            excluded += 1
            return
        if not math.isfinite(bpm) or not 20 <= bpm <= 260:
            excluded += 1
            return
        if start - 120000 <= t <= end + 120000 and (t, bpm) not in seen:
            seen.add((t, bpm))
            result.append({'t': t, 'bpm': bpm, 'source': source[:120]})

    def xml(stream):
        # Iterparse + root clearing keeps multi-year Apple exports out of RAM.
        events = ET.iterparse(stream, events=('start', 'end'))
        _, root = next(events)
        depth = 1
        for event, element in events:
            if event == 'start':
                depth += 1
                continue
            if element.tag == 'Record' and element.get('type') == 'HKQuantityTypeIdentifierHeartRate':
                a = element.attrib
                # Restrict Apple XML imports to Watch sources, excluding manual entries.
                device = a.get('device', '')
                source = a.get('sourceName', '')
                manual = any(c.get('key') == 'HKWasUserEntered' and c.get('value') == '1'
                             for c in element)
                if not manual and 'watch' in (device + source).lower():
                    add(a.get('startDate', ''), a.get('value', ''), source, a.get('unit', ''))
            if depth == 2:
                root.clear()
            depth -= 1

    suffix = filename.lower().rsplit('.', 1)[-1]
    if suffix == 'zip':
        with zipfile.ZipFile(file) as z:
            matches = [n for n in z.namelist() if n == 'export.xml' or n.endswith('/export.xml')]
            if len(matches) != 1:
                raise ValueError('Choose the Apple Health export ZIP containing one export.xml.')
            if z.getinfo(matches[0]).file_size > 4 * 1024**3:
                raise ValueError('This XML is too large for this prototype (4 GB limit).')
            with z.open(matches[0]) as stream:
                xml(stream)
    elif suffix == 'xml':
        xml(file)
    elif suffix == 'csv':
        text = io.TextIOWrapper(file, encoding='utf-8-sig', newline='')
        try:
            for row in csv.DictReader(text):
                add(row.get('timestamp', row.get('startDate', '')),
                    row.get('bpm', row.get('value', '')),
                    row.get('source', 'Imported CSV; device not verified'))
        finally:
            text.detach()
    else:
        raise ValueError('Choose an Apple Health ZIP/XML or a CSV with timestamp,bpm columns.')
    result.sort(key=lambda r: r['t'])
    if not result:
        raise ValueError('No matching Watch heart-rate samples were found near this session. Wait for the Watch to sync, check device clocks, then export again. CSV imports need timestamp,bpm columns and timezone-aware dates.')
    return result, excluded


def average(items):
    return statistics.mean(items) if items else None


def trial_features(session):
    frames = session.get('frames', [])
    hr = session.get('heartRate', [])
    offset = session.get('heartOffsetSeconds', 0) * 1000
    features = []
    for trial in session.get('trials', []):
        start, cue, end = (trial.get(k) for k in ('start', 'cue', 'end'))
        if start is None or cue is None or end is None:
            continue
        pre = [f for f in frames if start <= f['t'] < cue]
        post = [f for f in frames if cue + 4000 <= f['t'] < end]
        detected_pre = [f for f in pre if f.get('face')]
        detected_post = [f for f in post if f.get('face')]
        # Both coverage and real sampling cadence matter; one detected frame isn't enough.
        face_ok = (len(detected_pre) >= 20 and len(detected_post) >= 30
                   and len(detected_pre) / max(1, len(pre)) >= .75
                   and len(detected_post) / max(1, len(post)) >= .75)
        adhered = trial.get('answer') == trial.get('expected')
        row = {'index': trial['index'], 'condition': trial['condition'],
               'difficulty': trial['difficulty'], 'answered': bool(trial.get('answer')),
               'adhered': adhered, 'faceUsable': face_ok, 'values': {}}
        for key in FEATURES:
            before = [f[key] for f in detected_pre if key in f]
            after = [f[key] for f in detected_post if key in f]
            row['values'][key] = average(after) - average(before) if face_ok and before and after else None
        before_hr = [h['bpm'] for h in hr if start <= h['t'] + offset < cue]
        after_hr = [h['bpm'] for h in hr if cue + 4000 <= h['t'] + offset < end]
        row['hrCounts'] = [len(before_hr), len(after_hr)]
        row['values']['heart'] = average(after_hr) - average(before_hr) if len(before_hr) >= 2 and len(after_hr) >= 2 else None
        features.append(row)
    return features


def segment_summary(frames, segment):
    window=[f for f in frames if segment['start'] <= f['t'] < segment['end']]
    values={}
    for key in SEGMENT_FEATURES:
        valid=[f for f in window if (key in ('neck','audio','motion') or f.get('face'))
               and type(f.get(key)) in (int,float) and math.isfinite(f[key])]
        peak=max(valid,key=lambda f:f[key]) if valid else None
        values[key]={'mean':average([f[key] for f in valid]), 'peak':peak[key] if peak else None,
                     'peakOffsetSeconds':(peak['t']-segment['start'])/1000 if peak else None,
                     'count':len(valid), 'baselineDelta':None}
    return {**segment,'sampleCount':len(window),'values':values}


def summarize_segments(session):
    frames=session.get('frames',[])
    rows=[segment_summary(frames,s) for s in session.get('segments',[])]
    baselines={s['id']:s for s in rows if s['label']=='baseline'}
    for row in rows:
        baseline=baselines.get(row.get('baselineId'))
        if not baseline: continue
        for key,value in row['values'].items():
            before=baseline['values'][key]
            if (min(value['count'],before['count'])>=5
                    and value['count']/max(1,row['sampleCount'])>=.75
                    and before['count']/max(1,baseline['sampleCount'])>=.75):
                value['baselineDelta']=value['mean']-before['mean']
    start=session.get('started',frames[0]['t'] if frames else 0)
    end=session.get('ended',frames[-1]['t']+1 if frames else start+1)
    overview=segment_summary(frames,{'start':start,'end':end}) if start is not None and end is not None else None
    return rows,overview


def summarize(session):
    rows = trial_features(session)
    comparison = []
    for key, label in {**FEATURES, 'heart': 'Heart rate'}.items():
        values = {c: [r['values'][key] for r in rows if r['condition'] == c
                      and r['adhered'] and r['values'][key] is not None]
                  for c in ('truth', 'false')}
        a, b = average(values['truth']), average(values['false'])
        comparison.append({'key': key, 'label': label, 'truth': a, 'false': b,
                           'difference': b - a if a is not None and b is not None else None,
                           'counts': [len(values['truth']), len(values['false'])]})
    valid = sum(bool(f.get('face')) for f in session.get('frames', []))
    all_frames = len(session.get('frames', []))
    segments,overview=summarize_segments(session)
    return {'trials': rows, 'comparison': comparison, 'faceCoverage': valid / all_frames if all_frames else 0,
            'segments':segments,'overview':overview,
            'heartSamples': len(session.get('heartRate', [])), 'completedTrials': len(rows),
            'adherentTrials': sum(r['adhered'] for r in rows),
            'status': 'Descriptive only — no deception classifier has been validated.'}
