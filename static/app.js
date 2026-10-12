import {LocalDictation} from './dictation.mjs';
import {AudioLevel} from './audio.mjs';
import {measureFace, ClosureEvents, NeckMotion} from './measurements.mjs';
const $ = id => document.getElementById(id);
const show = (id, visible = true) => $(id).classList.toggle('hidden', !visible);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock = seconds => `${String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, '0')}:${String(Math.floor(Math.max(0, seconds)) % 60).padStart(2, '0')}`;
const colors = {blink:'#b37559', jaw:'#608772', brow:'#837895', heart:'#718eac',lipGap:'#aa9060'};
const selectedPoints = [1,4,10,33,61,70,105,133,145,152,159,234,263,291,300,334,362,374,386,454];
let token, stream, landmarker, preparing = false, changingAudio = false, showMesh = true, running = null, finishing = false;
const audioLevel=new AudioLevel();
const microphoneConstraints = {echoCancellation:false,noiseSuppression:false,autoGainControl:false};
function audioConstraints(){return {...microphoneConstraints,...($('audioInput').value?{deviceId:{exact:$('audioInput').value}}:{})};}
let lastFrameTime = -1, lastDetection = 0, live = [], latest = null, previousPixels = null, previewStarted = null;
let currentReview = null, uploadError = null, selectedSegmentId = null;
const detailSignals={jaw:'Jaw opening',lipGap:'Front lip gap',irisX:'Eye direction · horizontal',irisY:'Eye direction · vertical',neck:'Neck motion',audio:'Microphone level',brow:'Inner brow raise',browOuter:'Outer brow raise',browDown:'Brow lowering',eyeWide:'Eye widening',lidTight:'Lid tightening',cheek:'Cheek raise',smile:'Lip-corner raise',lipPress:'Lip pressing',nose:'Nose wrinkle',upperLipRaise:'Upper-lip raise',lipCornerDown:'Lip-corner lowering',lipPucker:'Lip puckering',headMotion:'Head movement'};
const displayGain={lipGap:5,neck:10,headMotion:10};
let neckRegion=null, eyeCenter=null, closures=new ClosureEvents(), lastNose=null;
const neckMotion=new NeckMotion();
function fitNeckRegion(region){
  const w=Math.min(1,Math.max(.01,region.w)),h=Math.min(1,Math.max(.01,region.h));
  return {x:Math.max(0,Math.min(1-w,region.x)),y:Math.max(0,Math.min(1-h,region.y)),w,h};
}
const dictation=new LocalDictation({api,clock:()=>running?running.started+performance.now()-running.performanceStart:Date.now(),onstatus:text=>$('dictationStatus').textContent=text,onchange:renderLiveTranscript});
function renderLiveTranscript(segments){
  const origin=running?.started??previewStarted,box=$('liveTranscript'),scroll=box.scrollTop;
  const follow=scroll+box.clientHeight>=box.scrollHeight-16;
  box.replaceChildren(...segments.slice(-8).map(s=>{
    const span=document.createElement('span');span.className=s.final?'phrase':'phrase interim';
    span.textContent=`${clock((s.start-origin)/1000)}  ${s.text}`;return span;
  }));
  box.scrollTop=follow?box.scrollHeight:scroll;
}
function updateDictation(){const track=stream?.getAudioTracks()[0];if(!$('dictationEnabled').checked||!track){dictation.stop();$('dictationStatus').textContent=track?'Dictation off.':'Enable microphone audio to use dictation.';return;}dictation.start(track);}

for(const id of ['detailSignal','reviewSignal']) for(const [key,label] of Object.entries(detailSignals)) {const option=document.createElement('option');option.value=key;option.textContent=label;$(id).append(option);}
for(const id of ['segmentValence','segmentArousal'])for(let i=1;i<=9;i++)$(id).append(new Option(String(i),String(i)));
$('detailSignal').value='lipGap';$('reviewSignal').value='lipGap';
function detailOptions(key){return key==='lipGap'?{min:0,max:.2,raw:true,percent:true}:key==='neck'||key==='headMotion'?{min:0,max:.1,raw:true}:key.startsWith('iris')?{min:-.5,max:.5}:key==='audio'?{min:-80,max:0}:{};}
function detailText(key,value){return !Number.isFinite(value)?'—':key==='lipGap'?`${(value*100).toFixed(1)}%`:key==='audio'?`${value.toFixed(0)} dBFS`:value.toFixed(3);}
function markEvent(){const t=running?running.started+performance.now()-running.performanceStart:Date.now();const e={type:$('eventKind').value,start:t,end:t,source:'manual'};if(running)running.events.push(e);$('eventStatus').textContent=`${$('eventKind').selectedOptions[0].textContent} marked${running?'':' · preview only'}`;}

const motionCanvas = document.createElement('canvas'); motionCanvas.width = 32; motionCanvas.height = 24;
const motionContext = motionCanvas.getContext('2d', {willReadFrequently:true});
const cameraFrame = $('cameraFrame');
const frameContext = cameraFrame.getContext('2d');

function notice(message, error = false) {
  $('notice').textContent = message;
  $('notice').classList.toggle('error', error);
  show('notice', Boolean(message));
}
async function api(path, options = {}) {
  const headers = {...options.headers};
  if (options.method) headers['X-Signal-Token'] = token;
  const result = await fetch(path, {...options, headers});
  const body = await result.json();
  if (!result.ok) throw new Error(body.error || `Request failed (${result.status}).`);
  return body;
}
const post = (path, body) => api(path, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
function busy(button, value, label) { button.disabled = value; if (label) button.textContent = label; }
function ensureIdle() {
  if (running || finishing) { notice('Stop & save the current recording first.'); return false; }
  return true;
}

async function listSessions() {
  const sessions = await api('/api/sessions');
  $('sessionCount').textContent = sessions.length;
  $('sessionList').replaceChildren();
  if (!sessions.length) $('sessionList').innerHTML = '<div class="sidebar-empty">Your saved sessions<br>will appear here.</div>';
  for (const s of sessions) {
    const button = document.createElement('button'); button.className = 'session-item';
    button.innerHTML = `<strong>${esc(s.name)}</strong><small>${new Date(s.created).toLocaleDateString(undefined,{month:'short',day:'numeric'})} · ${s.status === 'recording' ? 'Unfinished' : esc(s.status)}</small>`;
    button.addEventListener('click', async () => {
      if (!ensureIdle()) return;
      try { turnCameraOff(); await openSession(s.id); } catch (e) { notice(e.message, true); }
    });
    $('sessionList').append(button);
  }
}

async function prepareCamera() {
  if (preparing || stream) return;
  preparing = true; $('recordAudio').disabled = true; notice(''); busy($('prepare'), true, 'Preparing camera…');
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('This browser needs camera access and MediaRecorder support. Open Signal in the isolated Chrome browser.');
    stream = await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:960},frameRate:{ideal:30,max:30}},audio:$('recordAudio').checked ? audioConstraints() : false});
    $('preview').srcObject = stream;
    await $('preview').play();
    if (!landmarker) {
      busy($('prepare'), true, 'Loading local face model…');
      const {FilesetResolver, FaceLandmarker} = await import('/vendor/vision_bundle.mjs');
      const vision = await FilesetResolver.forVisionTasks('/vendor/wasm');
      landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions:{modelAssetPath:'/vendor/face_landmarker.task',delegate:'CPU'},
        runningMode:'IMAGE',numFaces:1,outputFaceBlendshapes:true,
        minFaceDetectionConfidence:.5,minFacePresenceConfidence:.5,minTrackingConfidence:.5,
      });
    }
    lastFrameTime = -1; previousPixels = null; live = []; neckMotion.reset(); neckRegion=null; lastNose=null; eyeCenter=null; closures=new ClosureEvents();
    await dictation.stop();dictation.clear();previewStarted=Date.now();
    $('cameraStage').style.aspectRatio = `${$('preview').videoWidth} / ${$('preview').videoHeight}`;
    show('cameraEmpty', false); show('prepare', false); show('start'); show('cameraOff'); show('trackingBadge');
    $('cameraLabel').textContent = 'PREVIEW · NOT RECORDING'; $('cameraDot').classList.add('on');
    $('microphoneStatus').textContent = stream.getAudioTracks().length ? 'Microphone ready · audio will be recorded.' : 'Microphone off.';
    await refreshAudioInputs();await audioLevel.start(stream.getAudioTracks()[0]);updateDictation();
    updateStartLabel(); requestAnimationFrame(sample);
  } catch (e) {
    turnCameraOff(); notice(`Camera setup: ${e.message}`, true);
  } finally { preparing = false; $('recordAudio').disabled = false; busy($('prepare'), false, 'Prepare camera ↗'); }
}
async function refreshAudioInputs(){
  const selected=$('audioInput').value,devices=await navigator.mediaDevices.enumerateDevices();
  $('audioInput').replaceChildren(new Option('System default',''));
  for(const d of devices.filter(d=>d.kind==='audioinput'))$('audioInput').append(new Option(d.label||'Microphone',d.deviceId));
  if([...$('audioInput').options].some(o=>o.value===selected))$('audioInput').value=selected;
}
async function changeMicrophone() {
  if (!stream || running || finishing || changingAudio) return;
  const previewStream = stream;
  changingAudio = true; $('recordAudio').disabled = true; $('audioInput').disabled=true;$('start').disabled = true;
  try {
    const microphone=$('recordAudio').checked?await navigator.mediaDevices.getUserMedia({audio:audioConstraints()}):null;
    if(stream!==previewStream){microphone?.getTracks().forEach(t=>t.stop());return;}
    await dictation.stop();
    if(stream!==previewStream){microphone?.getTracks().forEach(t=>t.stop());return;}
    for(const track of previewStream.getAudioTracks()){previewStream.removeTrack(track);track.stop();}
    for(const track of microphone?.getAudioTracks()||[])previewStream.addTrack(track);
    await audioLevel.start(previewStream.getAudioTracks()[0]);if(stream!==previewStream){audioLevel.stop();return;}await refreshAudioInputs();updateDictation();
  } catch (e) {
    $('recordAudio').checked=Boolean(stream?.getAudioTracks().length);notice(`Microphone could not change: ${e.message}`,true);
    const active=stream?.getAudioTracks()[0]?.getSettings().deviceId;if(active)$('audioInput').value=active;
  } finally {
    changingAudio = false; $('recordAudio').disabled = false;$('audioInput').disabled=false; $('start').disabled = false;
    const track=stream?.getAudioTracks()[0];$('microphoneStatus').textContent=track?`${track.label||'Microphone'} · audio ready`:'Microphone off.';
  }
}
function turnCameraOff() {
  if (running || finishing) return;
  for(const id of ['trackNeck','neckSize','resetNeck','centerEyes','micPlacement'])$(id).disabled=false;
  dictation.stop();audioLevel.stop();$('audioMeter').value=0;$('audioLevel').textContent='Off';$('audioInput').disabled=false;
  stream?.getTracks().forEach(t => t.stop()); stream = null;
  $('preview').srcObject = null;
  $('overlay').getContext('2d').clearRect(0,0,$('overlay').width,$('overlay').height);
  frameContext.clearRect(0,0,cameraFrame.width,cameraFrame.height);
  show('cameraEmpty'); show('prepare'); show('start', false); show('cameraOff', false); show('trackingBadge', false);
  $('cameraLabel').textContent = 'CAMERA OFF'; $('cameraDot').classList.remove('on');
  $('sampleRate').textContent = 'Camera not started'; $('recordAudio').disabled = false;
  $('microphoneStatus').textContent = '';
  for (const key of ['blink','jaw','brow','lipGap']) { $(key+'Value').textContent = '—'; $(key+'Bar').style.width = '0%'; }
}
function imageMotion(video) {
  motionContext.drawImage(video,0,0,32,24);
  const pixels = motionContext.getImageData(0,0,32,24).data;
  const gray = new Float32Array(32*24); let mean = 0;
  for (let i=0; i<gray.length; i++) { gray[i] = (pixels[i*4]+pixels[i*4+1]+pixels[i*4+2])/3; mean += gray[i]/gray.length; }
  for (let i=0; i<gray.length; i++) gray[i] -= mean;
  let delta = 0;
  if (previousPixels) for (let i=0; i<gray.length; i++) delta += Math.abs(gray[i]-previousPixels[i])/(gray.length*255);
  const value = previousPixels ? delta : null; previousPixels = gray; return value;
}
function sample(now) {
  if (!stream) return;
  requestAnimationFrame(sample);
  const video = $('preview');
  if (video.readyState < 2 || now-lastDetection < 66 || video.currentTime === lastFrameTime) return;
  lastDetection = now; lastFrameTime = video.currentTime;
  try {
    const capturedAt = performance.now();
    if (cameraFrame.width !== video.videoWidth || cameraFrame.height !== video.videoHeight) {
      cameraFrame.width = video.videoWidth; cameraFrame.height = video.videoHeight;
      $('cameraStage').style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
    }
    // Detect and display the same captured pixels; reacquire the face on every sample.
    frameContext.drawImage(video,0,0,cameraFrame.width,cameraFrame.height);
    const result = landmarker.detect(cameraFrame);
    const face = result.faceLandmarks?.[0];
    const scores = Object.fromEntries((result.faceBlendshapes?.[0]?.categories || []).map(c => [c.categoryName,c.score]));
    const t = running ? running.started + capturedAt-running.performanceStart : Date.now();
    const f = {t,face:Boolean(face)};
    if (face) {
      Object.assign(f,measureFace(face,scores,video.videoWidth,video.videoHeight));
      f.landmarks = selectedPoints.map(i => [face[i].x,face[i].y,face[i].z].map(v => Math.round(v*10000)/10000));
      if(Number.isFinite(f.irisX)){f.irisRawX=f.irisX;f.irisRawY=f.irisY;if(eyeCenter){f.irisX-=eyeCenter.x;f.irisY-=eyeCenter.y;}}
      if(!neckRegion && !running && !finishing){
        const y=face[152].y+.015,h=Math.min(Math.abs(face[454].x-face[234].x)*.55*video.videoWidth/video.videoHeight,1-y-.005);
        if(y>=0 && h>=.04){const w=h*video.videoHeight/video.videoWidth;neckRegion=fitNeckRegion({x:face[152].x-w/2,y,w,h});$('neckSize').value=w*100;}
      }
      if(lastNose && t-lastNose.t<=500)f.headMotion=Math.hypot(face[1].x-lastNose.x,(face[1].y-lastNose.y)*video.videoHeight/video.videoWidth);
      lastNose={...face[1],t};

    }
    const motion = imageMotion(cameraFrame); if (motion !== null) f.motion = Math.round(motion*10000)/10000;
    const neck=neckMotion.sample(cameraFrame,$('trackNeck').checked?neckRegion:null,t);if(neck!==null)f.neck=neck;
    $('neckStatus').textContent=!$('trackNeck').checked?'Neck region off.':!neckRegion?'Bring your neck into view, then click to place the box.':neck===null?'Neck region waiting for a usable frame.':'Neck region placed · measuring';
    const closure=closures.sample(f);if(running && !finishing && closure)running.events.push(closure);
    const level=audioLevel.read();if(level){f.audio=Math.round(level.db*100)/100;$('audioMeter').value=level.rms;$('audioLevel').textContent=`${level.db.toFixed(0)} dBFS`;}else{$('audioMeter').value=0;$('audioLevel').textContent='Off';}
    latest = f; live.push(f); live = live.filter(p => t-p.t < 20000);
    if (running && !finishing) running.frames.push(f);
    drawFace(face, video);
    $('trackingBadge').textContent = face ? 'Face tracked · local processing' : 'No face detected · adjust lighting';
    for (const key of ['blink','jaw','brow','lipGap']) {
      $(key+'Value').textContent = detailText(key,f[key]);
      $(key+'Bar').style.width = `${face ? Math.min(100,(f[key]||0)*100*(displayGain[key]||1)) : 0}%`;
    }
    const recent = live.filter(p => t-p.t < 2000);
    $('sampleRate').textContent = `${Math.round(recent.length/Math.min(2,Math.max(.1,(t-(live[0]?.t || t))/1000)))} samples/sec`;
    const origin=running?.started??previewStarted,start=Math.max(origin,t-20000);
    plot($('liveChart'), live, start, t, ['blink','jaw','brow','lipGap'],{origin,transcript:dictation.segments});
    const key=$('detailSignal').value;$('detailScale').textContent=key.startsWith('iris')?'Eye widths from center · image right/down positive':key==='lipGap'?'Lip gap as a percentage of mouth width':key==='audio'?'Digital level in dBFS':key==='neck'?`Regional image change · ${$('neckStatus').textContent}`:'Raw movement estimate';$('detailValue').textContent=detailText(key,f[key]);plot($('detailChart'),live,start,t,[key],{...detailOptions(key),origin});
  } catch (e) {
    notice(`Face tracking stopped: ${e.message}`, true);
    if (running) finish(false, 'Face tracking error.'); else turnCameraOff();
  }
}
function drawFace(points, video) {
  const canvas = $('overlay');
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width=video.videoWidth; canvas.height=video.videoHeight; }
  const ctx=canvas.getContext('2d'); ctx.clearRect(0,0,canvas.width,canvas.height);
  if(points && showMesh){
    ctx.fillStyle='rgba(191,230,203,.75)';
    for (const p of points) { ctx.beginPath(); ctx.arc(p.x*canvas.width,p.y*canvas.height,1.6,0,Math.PI*2); ctx.fill(); }
    ctx.strokeStyle='#e4bb76';ctx.lineWidth=1.5;
    for(const start of [469,474]){ctx.beginPath();for(let i=start;i<start+4;i++){const p=points[i];if(i===start)ctx.moveTo(p.x*canvas.width,p.y*canvas.height);else ctx.lineTo(p.x*canvas.width,p.y*canvas.height);}ctx.closePath();ctx.stroke();}
  }
  if(neckRegion && $('trackNeck').checked){const r=neckRegion;ctx.setLineDash([6,4]);ctx.strokeStyle='#9cced0';ctx.strokeRect(r.x*canvas.width,r.y*canvas.height,r.w*canvas.width,r.h*canvas.height);ctx.setLineDash([]);}

}
function updateStartLabel() {
  $('start').textContent = $('sessionMode').value === 'guided' ? 'Record guided experiment ●' : 'Record signal check ●';
}

async function begin() {
  if (!stream || running || finishing || changingAudio) return;
  if (!latest?.face) { notice('Get your face into the frame before recording. The tracker should say “Face tracked.”'); return; }
  busy($('start'), true); $('recordAudio').disabled = true;$('audioInput').disabled=true; notice('');
  try {
    // This Chrome build advertises AAC support but fails when encoding an audio track.
    const formats = stream.getAudioTracks().length
      ? ['video/webm;codecs=vp8,opus','video/webm']
      : ['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp8','video/webm'];
    const mime = formats.find(t => MediaRecorder.isTypeSupported(t));
    if (!mime) throw new Error('This browser has no supported video recording format.');
    const s = await post('/api/sessions', {name:$('sessionName').value.trim() || ($('sessionMode').value === 'guided' ? 'Guided experiment' : 'Signal check'),mode:$('sessionMode').value,mime});
    await dictation.stop();dictation.clear();
    const recorder = new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:1800000});
    running = {...s,recorder,frames:[],events:[],measurementConfig:{version:2,neckRegion,neckEnabled:$('trackNeck').checked,eyeCenter,audio:stream.getAudioTracks().length?{label:stream.getAudioTracks()[0].label,settings:stream.getAudioTracks()[0].getSettings(),requestedDeviceId:$('audioInput').value,placement:$('micPlacement').value}:null,closureThresholds:{on:.6,off:.3}},actualTrials:new Map(),started:Date.now(),performanceStart:performance.now(),uploads:Promise.resolve(),sequence:0,acceptAnswers:false};
    uploadError = null; const state = running;
    state.stopped = new Promise(resolve => recorder.addEventListener('stop',resolve,{once:true}));
    recorder.ondataavailable = event => {
      if (!event.data.size) return;
      const seq = state.sequence++;
      state.uploads = state.uploads.then(async () => {
        if (uploadError) return;
        for (let attempt=0; attempt<3; attempt++) {
          try { await api(`/api/sessions/${state.id}/video?seq=${seq}`,{method:'POST',body:event.data}); return; }
          catch (e) { if (attempt===2) { uploadError=e; notice('Video upload failed. Stopping to preserve the saved portion.',true); if (!finishing) finish(false,'Video upload failed.'); } }
        }
      });
    };
    recorder.onerror = () => { notice('The browser recorder reported an error.', true); finish(false,'Browser recorder error.'); };
    for(const id of ['trackNeck','neckSize','resetNeck','centerEyes','micPlacement'])$(id).disabled=true;
    closures=new ClosureEvents();
    recorder.start(2000);updateDictation();
    show('setupCard',false); show('trialCard'); show('liveBadge'); show('stop'); show('cameraOff',false);
    $('cameraLabel').textContent='RECORDING';
    $('stop').disabled=false; $('stop').textContent='Stop & save';
    state.timer = setInterval(tick,100); tick();
  } catch (e) { running=null; notice(e.message,true); }
  finally { busy($('start'),false);$('audioInput').disabled=$('recordAudio').disabled = Boolean(running || finishing); }
}
function actualTrial(state, index) {
  if (!state.actualTrials.has(index)) {
    const start=state.started+45000+index*30000;
    state.actualTrials.set(index,{index:index+1,start,cue:start+10000,end:start+30000,answer:null,answerTime:null});
  }
  return state.actualTrials.get(index);
}
function tick() {
  const s=running; if (!s || finishing) return;
  const elapsed=(performance.now()-s.performanceStart)/1000;
  const total=s.mode==='check'?30:525;
  $('elapsed').textContent=clock(elapsed); $('trialProgress').style.setProperty('--progress',`${Math.min(100,elapsed/total*100)}%`);
  s.acceptAnswers=false;
  if (elapsed>=total) { finish(true); return; }
  show('answerButtons',false);
  $('stimulus').textContent=''; $('question').textContent='';
  if (s.mode==='check' || elapsed<45) {
    $('trialNumber').textContent='00'; $('trialPhase').textContent=s.mode==='check'?'SIGNAL CHECK':'NEUTRAL BASELINE';
    $('phaseCountdown').textContent=Math.ceil((s.mode==='check'?30:45)-elapsed);
    $('trialInstruction').textContent=s.mode==='check'?'Try a few movements.':'Sit comfortably.';
    $('trialDescription').textContent=s.mode==='check'?'Blink, gently open your mouth, and raise your eyebrows. Watch the traces respond.':'Keep your face visible, look ahead, and let your breathing settle.';
    return;
  }
  const index=Math.floor((elapsed-45)/30), phase=(elapsed-45)%30, trial=s.plannedTrials[index];
  // Create all elapsed trials as missed if the event loop paused; never invent an answer.
  for (let i=0;i<=index;i++) actualTrial(s,i);
  const actual=actualTrial(s,index); s.trialIndex=index;
  $('trialNumber').textContent=`${index+1} / 16`;
  if (phase<10) {
    $('trialPhase').textContent='NEUTRAL'; $('phaseCountdown').textContent=Math.ceil(10-phase);
    $('trialInstruction').textContent='Look ahead and settle.';
    $('trialDescription').textContent='A new prompt is coming. Keep still and breathe normally.';
  } else {
    $('stimulus').textContent=trial.stimulus==='circle'?'●':trial.stimulus==='square'?'■':trial.stimulus;
    $('question').textContent=trial.question;
    $('trialInstruction').textContent=trial.condition==='truth'?'Answer truthfully.':'Give the false answer.';
    if (phase<14) {
      $('trialPhase').textContent='READ THE PROMPT'; $('phaseCountdown').textContent=Math.ceil(14-phase);
      $('trialDescription').textContent='Read and prepare your answer. Wait for the answer window.';
    } else if (phase<22) {
      $('trialPhase').textContent='ANSWER NOW'; $('phaseCountdown').textContent=Math.ceil(22-phase);
      $('trialDescription').textContent=actual.answer?`Response recorded: ${actual.answer.toUpperCase()}.`:'Say your answer, then press Yes or No. Keyboard: Y / N.';
      show('answerButtons'); s.acceptAnswers=!actual.answer;
      document.querySelectorAll('[data-answer]').forEach(b=>{b.disabled=Boolean(actual.answer); b.classList.toggle('chosen',b.dataset.answer===actual.answer);});
    } else {
      $('trialPhase').textContent='RECOVER'; $('phaseCountdown').textContent=Math.ceil(30-phase);
      $('trialInstruction').textContent='Let the moment pass.';
      $('trialDescription').textContent=actual.answer?'Response saved. Look ahead and relax.':'No response recorded. This trial will be excluded.';
      $('stimulus').textContent=''; $('question').textContent='';
    }
  }
}
function answer(value) {
  if (!running?.acceptAnswers || finishing) return;
  const actual=actualTrial(running,running.trialIndex);
  actual.answer=value; actual.answerTime=running.started+performance.now()-running.performanceStart; tick();
}
async function finish(complete=false, notes='') {
  if (!running || finishing) return;
  finishing=true; const s=running; clearInterval(s.timer);
  const ended=s.started+performance.now()-s.performanceStart;
  $('stop').disabled=true; $('stop').textContent='Saving…';
  try {
    // On an encoder error, state is already inactive but the final chunk is still queued.
    if (s.recorder.state!=='inactive') s.recorder.stop();
    const closure=closures.sample({t:ended,face:false});if(closure)s.events.push(closure);
    await dictation.stop();s.transcript=dictation.snapshot(s.started,ended);s.measurementConfig.dictation=dictation.metadata();
    await s.stopped;
    await s.uploads;
    if (s.mode==='guided' && complete) for(let i=0;i<16;i++) actualTrial(s,i);
    const payload={started:s.started,ended,frames:s.frames.filter(f=>f.t<=ended),
      transcript:s.transcript,events:s.events.filter(e=>e.start>=s.started&&e.end<=ended),measurementConfig:s.measurementConfig,
      trials:[...s.actualTrials.values()].filter(t=>t.end<=ended),complete:complete&&!uploadError,notes:notes+(uploadError?' Video may be incomplete.':'')};
    const result=await post(`/api/sessions/${s.id}/finish`,payload);
    running=null; finishing=false; show('liveBadge',false); show('trialCard',false); show('stop',false); show('setupCard');
    turnCameraOff(); await listSessions(); renderReview(result);
    notice(uploadError?'Measurements saved. The video upload was interrupted; its last part may be missing.':complete?'Session saved on this Mac.':'Stopped early. The saved data includes completed trials only.',Boolean(uploadError));
  } catch (e) {
    // Keep an exportable copy even if the server cannot finish the session.
    const emergency={...s,recorder:undefined,uploads:undefined,actualTrials:[...s.actualTrials.values()],ended};
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(emergency)],{type:'application/json'}));
    a.download='signal-recovery.json'; a.textContent='Download unsaved measurements';
    notice(`Saving could not finish: ${e.message}. Keep this tab open. `,true); $('notice').append(a);
    running=null; finishing=false; turnCameraOff(); show('liveBadge',false); show('trialCard',false); show('stop',false); show('setupCard');
  }
}

function plot(canvas, samples, start, end, keys, options={}) {
  if(!canvas.clientWidth)return;
  const width=Math.max(300,canvas.clientWidth),height=canvas.clientHeight||160,dpr=window.devicePixelRatio||1;
  canvas.width=width*dpr; canvas.height=height*dpr;
  const ctx=canvas.getContext('2d'); ctx.scale(dpr,dpr); ctx.clearRect(0,0,width,height);
  const left=38,right=14,top=12,bottom=25,w=width-left-right,h=height-top-bottom;
  const values=options.heart?samples.map(s=>s.bpm):[];
  let min=options.min??(options.heart&&values.length?Math.floor((Math.min(...values)-5)/10)*10:0);
  let max=options.max??(options.heart&&values.length?Math.ceil((Math.max(...values)+5)/10)*10:options.heart?120:1);
  if(!options.heart){
    const span=max-min,step=span/2;
    let low=Infinity,high=-Infinity;
    for(const s of samples)if(s.t>=start && s.t<=end)for(const key of keys)if(Number.isFinite(s[key])){
      const value=s[key]*(options.raw?1:(displayGain[key]||1));low=Math.min(low,value);high=Math.max(high,value);
    }
    if(high>max-span*.1)max=Math.ceil((high+span*.1)/step)*step;
    if(low<min)min=Math.floor((low-span*.1)/step)*step;
  }
  const x=t=>left+(t-start)/Math.max(1,end-start)*w, y=v=>top+h-(v-min)/(max-min)*h;
  const origin=options.origin??start,format=v=>options.heart?String(Math.round(v)):options.percent?`${Math.round(v*100)}%`:v.toFixed(max-min<1?2:1);
  canvas.setAttribute('aria-label',`${options.heart?'Heart rate':keys.map(k=>detailSignals[k]||(k==='blink'?'Eye closure':k)).join(', ')}. Displayed range ${format(min)} to ${format(max)}. Time ${clock((start-origin)/1000)} to ${clock((end-origin)/1000)}.`);
  ctx.font='10px -apple-system, sans-serif'; ctx.fillStyle='#8c938d'; ctx.strokeStyle='#e9ebe5'; ctx.lineWidth=1;
  for(let i=0;i<4;i++) {
    const val=min+(max-min)*i/3, yy=y(val); ctx.beginPath(); ctx.moveTo(left,yy); ctx.lineTo(width-right,yy);ctx.stroke();
    ctx.fillText(format(val),2,yy+3);
  }
  for(let i=0;i<5;i++) ctx.fillText(clock((start-origin+(end-start)*i/4)/1000),left+w*i/4-10,height-5);
  if(options.trials) for(const t of options.trials) {
    ctx.fillStyle=t.condition==='false'?'rgba(204,148,96,.065)':'rgba(85,127,115,.045)';
    ctx.fillRect(x(t.cue),top,x(t.end)-x(t.cue),h);
  }
  ctx.save();ctx.beginPath();ctx.rect(left,top,w,h);ctx.clip();
  if(options.selection){ctx.fillStyle='rgba(80,138,136,.10)';ctx.fillRect(x(options.selection.start),top,x(options.selection.end)-x(options.selection.start),h);}
  for(const phrase of options.transcript||[]){ctx.fillStyle='rgba(125,145,102,.09)';ctx.fillRect(x(phrase.start),top,Math.max(2,x(phrase.end)-x(phrase.start)),h);}
  if(options.heart) {
    ctx.fillStyle=colors.heart;
    for(const s of samples) { ctx.beginPath();ctx.arc(x(s.t),y(s.bpm),2.8,0,Math.PI*2);ctx.fill(); }
  } else for(const key of keys) {
    ctx.strokeStyle=colors[key]||'#528a88';ctx.lineWidth=1.7;ctx.beginPath();let previous=null;
    for(const s of samples) {
      if(!Number.isFinite(s[key])) {previous=null;continue;}
      if(!previous || s.t-previous.t>500) ctx.moveTo(x(s.t),y(s[key]*(options.raw?1:(displayGain[key]||1)))); else ctx.lineTo(x(s.t),y(s[key]*(options.raw?1:(displayGain[key]||1))));
      previous=s;
    } ctx.stroke();
  }
  if(options.marker!==undefined) {ctx.strokeStyle='#394e43';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(options.marker),top);ctx.lineTo(x(options.marker),top+h);ctx.stroke();}
  ctx.restore();
  if(!samples.length) {ctx.fillStyle='#858d87';ctx.textAlign='center';ctx.fillText(options.heart?'Import Watch data to see heart-rate samples':'Your measurements will appear here',width/2,height/2);}
}
async function openSession(id) { renderReview(await api(`/api/sessions/${id}`)); }
function renderReview(result) {
  if(currentReview?.session.id!==result.session.id)selectedSegmentId=null;
  currentReview=result; const {session:s,analysis:a}=result;
  show('captureView',false);show('reviewView');show('backCapture');
  $('pageEyebrow').textContent='YOUR SESSION, IN VIEW';$('pageTitle').textContent=s.name;
  $('pageSubtitle').textContent=new Date(s.started||s.created).toLocaleString()+` · ${s.mode==='guided'?'Guided experiment':'Signal check'}`;
  const root=`/api/sessions/${s.id}`;
  if($('replay').getAttribute('src')!==`${root}/video`)$('replay').src=`${root}/video`;
  $('downloadVideo').href=`${root}/video`;
  $('downloadVideo').download=`signal-${s.id}.${s.videoExtension}`;
  $('exportSession').href=`${root}/export`;$('exportHeart').href=`${root}/heart.csv`;
  $('reviewTime').textContent=s.status==='complete'?'Saved locally':s.status==='recording'?'Unfinished recording · metadata unavailable':'Stopped early · partial session';
  $('heartOffset').value=s.heartOffsetSeconds||0;
  $('healthFile').disabled=!s.ended;
  const offset=(s.heartOffsetSeconds||0)*1000;
  const within=(s.heartRate||[]).filter(h=>h.t+offset>=s.started&&h.t+offset<=s.ended);
  $('heartImportStatus').textContent=a.heartSamples?`${within.length} samples during the recording · ${a.heartSamples} retained including the two-minute margins. ${within.length<4?'Too sparse for a useful trial comparison.':''}`:'No Watch samples imported yet. The export is processed locally.';
  $('reviewTranscript').replaceChildren();
  if(!s.transcript?.length)$('reviewTranscript').textContent='No dictation saved in this session.';
  for(const phrase of s.transcript||[]){const button=document.createElement('button');button.className='phrase'+(phrase.final?'':' interim');button.textContent=`${clock((phrase.start-s.started)/1000)}  ${phrase.text}${phrase.final?'':' (unfinished)'}`;button.dataset.start=phrase.start;button.dataset.end=phrase.end;button.addEventListener('click',()=>{$('replay').currentTime=Math.max(0,(phrase.start-s.started)/1000);selectSegment(null,phrase);drawReview();});$('reviewTranscript').append(button);}
  renderSegmentTools();
  show('watchTrace',Boolean(s.heartRate?.length));
  drawReview();
}
const segmentLabels={unlabeled:'Unlabeled',baseline:'Baseline',truth:'Truth',false:'Lie',anticipation:'Anticipation',response:'Response',recovery:'Recovery'};
function selectSegment(id=null,range=null){
  const s=currentReview.session,segment=s.segments?.find(x=>x.id===id);
  selectedSegmentId=segment?.id??null;
  const bounds=segment||range||{start:s.started,end:s.ended};
  for(const [key,t] of [['Start',bounds.start],['End',bounds.end]]){
    $('segment'+key).max=(s.ended-s.started)/1000;
    $('segment'+key).value=(t-s.started)/1000;
  }
  $('segmentLabel').value=segment?.label||'unlabeled';$('segmentContext').value=segment?.context||'unknown';
  $('segmentValence').value=segment?.valence??'';$('segmentArousal').value=segment?.arousal??'';
  $('segmentBaseline').replaceChildren(new Option('No baseline',''));
  for(const b of s.segments||[])if(b.label==='baseline' && b.id!==id)$('segmentBaseline').append(new Option(`Baseline · ${clock((b.start-s.started)/1000)}–${clock((b.end-s.started)/1000)}`,b.id));
  $('segmentBaseline').value=segment?.baselineId||'';$('segmentBaseline').disabled=segment?.label==='baseline';
  $('deleteSegment').disabled=!segment;$('segmentStatus').textContent='';
}
function renderSegmentTools(){
  const {session:s,analysis:a}=currentReview;
  $('sessionInfo').textContent=`${clock((s.ended-s.started)/1000)} · ${s.frames?.length||0} samples · ${Math.round(a.faceCoverage*100)}% face coverage · ${s.events?.length||0} events · ${a.heartSamples} Watch samples`;
  $('segmentList').replaceChildren();
  for(const segment of s.segments||[]){
    const button=document.createElement('button');button.className='text-button';
    button.textContent=`${clock((segment.start-s.started)/1000)}–${clock((segment.end-s.started)/1000)} · ${segmentLabels[segment.label]}`;
    button.addEventListener('click',()=>{selectSegment(segment.id);$('replay').currentTime=(segment.start-s.started)/1000;drawReview();});
    $('segmentList').append(button);
  }
  selectSegment(selectedSegmentId);
}
async function saveSegment(remove=false){
  if(!currentReview)return;
  const s=currentReview.session;
  const body=remove?{id:selectedSegmentId,remove:true}:{
    ...(selectedSegmentId?{id:selectedSegmentId}:{}),
    start:s.started+Number($('segmentStart').value)*1000,end:s.started+Number($('segmentEnd').value)*1000,
    label:$('segmentLabel').value,context:$('segmentContext').value,baselineId:$('segmentBaseline').value||null,
    valence:$('segmentValence').value?Number($('segmentValence').value):null,
    arousal:$('segmentArousal').value?Number($('segmentArousal').value):null,
  };
  busy($('saveSegment'),true);$('deleteSegment').disabled=true;
  try{
    const result=await post(`/api/sessions/${s.id}/segments`,body);
    selectedSegmentId=remove?null:body.id||result.session.segments.at(-1).id;
    renderReview(result);$('segmentStatus').textContent=remove?'Segment deleted.':'Saved locally.';
  }catch(e){$('segmentStatus').textContent=e.message;}
  finally{busy($('saveSegment'),false);$('deleteSegment').disabled=!selectedSegmentId;}
}
function drawReview() {
  if(!currentReview) return;
  const s=currentReview.session,start=s.started||s.created,end=s.ended||start+30000;
  const marker=start+($('replay').currentTime||0)*1000;
  const selection=currentReview.analysis.segments?.find(x=>x.id===selectedSegmentId);
  for(const button of $('reviewTranscript').querySelectorAll('button'))button.classList.toggle('active',marker>=Number(button.dataset.start)&&marker<=Number(button.dataset.end));
  plot($('reviewChart'),s.frames||[],start,end,['blink','jaw','brow','lipGap'],{marker,trials:s.trials,transcript:s.transcript,selection});
  const detail=$('reviewSignal').value;plot($('reviewDetailChart'),s.frames||[],start,end,[detail],{...detailOptions(detail),marker,selection});
  const summary=selection||currentReview.analysis.overview,value=summary?.values[detail];
  if(value?.count){
    const delta=value.baselineDelta;
    const difference=delta===null?'':` · Δ ${delta>0?'+':''}${detail==='lipGap'?`${(delta*100).toFixed(1)} pp`:detail==='audio'?`${delta.toFixed(1)} dB`:delta.toFixed(3)} from baseline`;
    $('reviewDetailSummary').textContent=`${selection?segmentLabels[selection.label]:'Whole recording'} · Mean ${detailText(detail,value.mean)} · Peak ${detailText(detail,value.peak)} at ${clock((summary.start-start)/1000+value.peakOffsetSeconds)}${difference} · ${value.count}/${summary.sampleCount} samples`;
  }else $('reviewDetailSummary').textContent='No samples for this measurement in the selected segment.';
  plot($('heartChart'),(s.heartRate||[]).map(h=>({...h,t:h.t+(s.heartOffsetSeconds||0)*1000})),start,end,[],{heart:true,marker});
}
async function importHeart() {
  const file=$('healthFile').files[0];if(!file||!currentReview) return;
  $('healthFile').disabled=true;$('importLabel').textContent='Importing locally…';notice('');
  try {
    const result=await api(`/api/sessions/${currentReview.session.id}/heart?name=${encodeURIComponent(file.name)}`,{method:'POST',body:file});
    renderReview(result);notice('Watch samples imported. The original export was not retained by Signal.');
  }catch(e){notice(e.message,true);}
  finally{$('healthFile').disabled=false;$('healthFile').value='';$('importLabel').textContent='Choose Watch data ＋';}
}
function newSession() {
  if(!ensureIdle()) return;
  currentReview=null;$('replay').pause();$('replay').removeAttribute('src');turnCameraOff();notice('');
  show('captureView');show('reviewView',false);show('backCapture',false);
  $('pageEyebrow').textContent='START WITH OBSERVATION';$('pageTitle').textContent='See what changes.';
  $('pageSubtitle').textContent='Facial movement, heart rate, and a little curiosity.';
  window.scrollTo({top:0,behavior:'smooth'});
  plot($('liveChart'),[],0,20000,['blink','jaw','brow']);
}

$('prepare').addEventListener('click',prepareCamera);$('cameraOff').addEventListener('click',turnCameraOff);
$('start').addEventListener('click',begin);$('stop').addEventListener('click',()=>finish(false));
$('sessionMode').addEventListener('change',updateStartLabel);
$('recordAudio').addEventListener('change',changeMicrophone);
$('audioInput').addEventListener('change',()=>{if(stream){$('recordAudio').checked=true;changeMicrophone();}});
navigator.mediaDevices?.addEventListener('devicechange',()=>{if(!running&&!finishing)refreshAudioInputs().catch(()=>{});});
$('newSession').addEventListener('click',newSession);$('backCapture').addEventListener('click',newSession);
$('toggleMesh').addEventListener('click',()=>{showMesh=!showMesh;$('toggleMesh').textContent=`Landmarks ${showMesh?'on':'off'}`;$('toggleMesh').setAttribute('aria-pressed',showMesh);});
for(const id of ['helpButton','watchHelp','importHelp']) $(id).addEventListener('click',()=>$('help').showModal());
$('closeHelp').addEventListener('click',()=>$('help').close());
document.querySelectorAll('[data-answer]').forEach(b=>b.addEventListener('click',()=>answer(b.dataset.answer)));
document.addEventListener('keydown',e=>{if(!e.repeat && ['y','n'].includes(e.key.toLowerCase()) && !['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) answer(e.key.toLowerCase()==='y'?'yes':'no');});
$('healthFile').addEventListener('change',importHeart);
$('applyOffset').addEventListener('click',async()=>{if(!currentReview)return;try{renderReview(await post(`/api/sessions/${currentReview.session.id}/offset`,{seconds:Number($('heartOffset').value)}));}catch(e){notice(e.message,true);}});
$('replay').addEventListener('timeupdate',drawReview);
$('dictationEnabled').addEventListener('change',updateDictation);$('retryDictation').addEventListener('click',()=>{$('dictationEnabled').checked=true;updateDictation();});
$('reviewSignal').addEventListener('change',drawReview);
$('sessionTools').addEventListener('click',()=>$('sessionDialog').showModal());
$('closeSessionTools').addEventListener('click',()=>$('sessionDialog').close());
$('segmentForm').addEventListener('submit',e=>{e.preventDefault();saveSegment();});
$('deleteSegment').addEventListener('click',()=>saveSegment(true));
$('newSegment').addEventListener('click',()=>{selectSegment();drawReview();});
$('segmentLabel').addEventListener('change',()=>{const baseline=$('segmentLabel').value==='baseline';$('segmentBaseline').disabled=baseline;if(baseline)$('segmentBaseline').value='';});
$('watchTrace').addEventListener('toggle',drawReview);
$('detailSignal').addEventListener('change',()=>show('centerEyes',$('detailSignal').value.startsWith('iris')));
$('markEvent').addEventListener('click',markEvent);
$('neckSize').addEventListener('input',()=>{if(!neckRegion||running||finishing)return;const w=Number($('neckSize').value)/100,h=w*cameraFrame.width/cameraFrame.height;neckRegion=fitNeckRegion({x:neckRegion.x+(neckRegion.w-w)/2,y:neckRegion.y+(neckRegion.h-h)/2,w,h});neckMotion.reset();});
$('resetNeck').addEventListener('click',()=>{if(ensureIdle()){neckRegion=null;neckMotion.reset();$('neckStatus').textContent='Region reset below chin.';}});
$('trackNeck').addEventListener('change',()=>{neckMotion.reset();if(running)running.measurementConfig.neckEnabled=$('trackNeck').checked;});
$('centerEyes').addEventListener('click',()=>{if(!ensureIdle())return;if(!Number.isFinite(latest?.irisRawX)){notice('Look ahead with both eyes visible to set the center.');return;}eyeCenter={x:latest.irisRawX,y:latest.irisRawY};notice('Eye center set for this preview and its recording.');});
$('cameraStage').addEventListener('click',event=>{if(!stream || !$('trackNeck').checked || running || finishing || event.target.closest('button'))return;const r=$('cameraFrame').getBoundingClientRect(),w=neckRegion?.w??Number($('neckSize').value)/100,h=neckRegion?.h??w*cameraFrame.width/cameraFrame.height;neckRegion=fitNeckRegion({x:(event.clientX-r.left)/r.width-w/2,y:(event.clientY-r.top)/r.height-h/2,w,h});neckMotion.reset();$('neckStatus').textContent='Neck region placed · measuring';});
window.addEventListener('resize',()=>{if(currentReview)drawReview();});
window.addEventListener('beforeunload',e=>{if(running||finishing){e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running&&!finishing)finish(false,'Stopped because the recording tab became hidden.');});
try {
  const config=await api('/api/config');token=config.token;$('dataPath').textContent=config.dataPath;
  await listSessions();plot($('liveChart'),[],0,20000,['blink','jaw','brow']);
}catch(e){notice(`Cannot reach the local server: ${e.message}`,true);$('prepare').disabled=true;}
