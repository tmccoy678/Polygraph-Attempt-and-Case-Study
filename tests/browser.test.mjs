// Public seams: camera/microphone controls, rendered video and landmarks, saved media.
// Fake only the browser's hardware boundary; use the real model, app, and HTTP server.
import assert from 'node:assert/strict';
import {test, before, after} from 'node:test';
import {spawn,execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let server, directory, base, token;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check, message, timeout=15000) {
  const end=Date.now()+timeout;
  while(Date.now()<end) {const result=await check();if(result)return result;await delay(80);}
  throw new Error(message);
}
class Browser {
  constructor(socket) {
    this.socket=socket;this.next=0;this.pending=new Map();this.failedRequests=[];
    socket.addEventListener('message',({data})=>{
      const message=JSON.parse(data),pending=this.pending.get(message.id);
      if(pending){this.pending.delete(message.id);message.error?pending.reject(message.error):pending.resolve(message.result);}
      if(message.method==='Network.responseReceived'&&message.params.response.status>=400)this.failedRequests.push({id:message.params.requestId,url:message.params.response.url,status:message.params.response.status});
    });
  }
  static async connect(url) {
    const socket=new WebSocket(url);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
    return new Browser(socket);
  }
  send(method,params={}) {return new Promise((resolve,reject)=>{const id=++this.next;this.pending.set(id,{resolve,reject});this.socket.send(JSON.stringify({id,method,params}));});}
  async evaluate(expression) {
    const result=await this.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
  }
  close(){this.socket.close();}
}
before(async()=>{
  directory=await fs.mkdtemp(path.join(os.tmpdir(),'signal-tests-'));
  const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  base=`http://127.0.0.1:${port}`;
  const python=process.env.SIGNAL_TEST_PYTHON||path.join(root,'.venv/bin/python');
  const nativeArm=process.platform==='darwin'&&execFileSync('/usr/sbin/sysctl',['-n','hw.optional.arm64'],{encoding:'utf8'}).trim()==='1';
  server=spawn(nativeArm?'/usr/bin/arch':python,[...(nativeArm?['-arm64',python]:[]),'server.py','--port',String(port),'--data',directory],{cwd:root,stdio:['ignore','ignore','pipe']});
  server.stderr.on('data',data=>{const message=data.toString();if(message.includes('Traceback')||message.includes('Error'))console.error(message);});
  await until(async()=>{try{return (await fetch(base+'/api/status')).ok;}catch{return false;}},'Test server did not start');
  token=(await(await fetch(base+'/api/config')).json()).token;
});
after(async()=>{server?.kill();if(directory)await fs.rm(directory,{recursive:true,force:true});});

async function page(run,{microphoneDenied=false,speechAudio=false}={}) {
  const version=await(await fetch('http://127.0.0.1:9223/json/version')).json();
  const browser=await Browser.connect(version.webSocketDebuggerUrl);
  const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',background:true});
  const targets=await(await fetch('http://127.0.0.1:9223/json/list')).json();
  const tab=await Browser.connect(targets.find(t=>t.id===targetId).webSocketDebuggerUrl);
  try {
    await tab.send('Page.enable');
    await tab.send('Network.enable');
    await tab.send('Emulation.setFocusEmulationEnabled',{enabled:true});
    await tab.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    const fixture=(await fs.readFile(path.join(root,'tests/fixtures/portrait.jpg'))).toString('base64');
    const spoken=(await fs.readFile(path.join(root,'tests/fixtures/speech.wav'))).toString('base64');
    await tab.send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
      const image=new Image();image.src='data:image/jpeg;base64,${fixture}';
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
      window.fixtureAudioTracks=[];
      const context=canvas.getContext('2d');let frame=0,audio;
      const draw=()=>{context.fillStyle='#182e28';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,80+Math.sin(frame++/10),window.fixtureYOffset||0,480,600);if(window.obscureFixtureFace){context.fillRect(0,0,canvas.width,330);context.fillStyle='#e5ddc5';context.fillRect(300+Math.sin(frame/3)*25,330,25,150);}};
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async constraints=>{
        if(constraints.audio&&${microphoneDenied})throw new DOMException('Microphone denied for test','NotAllowedError');
        const result=new MediaStream();
        if(constraints.video){await image.decode();draw();const interval=setInterval(draw,33);const track=canvas.captureStream(30).getVideoTracks()[0];const stop=track.stop.bind(track);track.stop=()=>{clearInterval(interval);stop();};result.addTrack(track);}
        if(constraints.audio){audio ||= new AudioContext();await audio.resume();const destination=audio.createMediaStreamDestination();if(${speechAudio}){const bytes=Uint8Array.from(atob('${spoken}'),c=>c.charCodeAt(0));const decoded=await audio.decodeAudioData(bytes.buffer);window.playSpeechFixture=()=>{window.fixtureVoice?.stop();const source=audio.createBufferSource();window.fixtureVoice=source;source.buffer=decoded;source.connect(destination);source.start();};}else{const oscillator=audio.createOscillator();oscillator.frequency.value=440;oscillator.connect(destination);oscillator.start();}const mic=destination.stream.getAudioTracks()[0];window.fixtureAudioTracks.push(mic);result.addTrack(mic);}
        return result;
      }});
      Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{value:async()=>[{kind:'audioinput',deviceId:'mac-test',label:'Mac test mic'},{kind:'audioinput',deviceId:'airpods-test',label:'AirPods test mic'}]});
      // Hardware fixture control: imitate a source changing resolution after preparation.
      window.resizeFixture=()=>{canvas.width=960;canvas.height=480;draw();};
    })();`});
    await tab.send('Page.navigate',{url:base+'/'});
    await until(()=>tab.evaluate("!!document.querySelector('#dataPath')?.textContent && !document.querySelector('#prepare').disabled"),'App not ready');
    await run(tab);
  } catch(error) {
    console.error('Browser failure state:',await tab.evaluate(`({notice:document.querySelector('#notice')?.textContent,tracking:document.querySelector('#trackingBadge')?.textContent,startDisabled:document.querySelector('#start')?.disabled,replayError:document.querySelector('#replay')?.error?.message,visibility:document.visibilityState,dictation:document.querySelector('#dictationStatus')?.textContent})`));
    for(const request of tab.failedRequests)console.error('Request failure:',request,await tab.send('Network.getResponseBody',{requestId:request.id}).catch(()=>({})));
    throw error;
  } finally {await browser.send('Target.closeTarget',{targetId});tab.close();browser.close();}
}
async function prepare(tab) {
  await tab.evaluate("document.querySelector('#prepare').click()");
  await until(()=>tab.evaluate("document.querySelector('#trackingBadge').textContent.startsWith('Face tracked')"),'Face preview not ready');
}
async function post(url,body) {
  const response=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json','X-Signal-Token':token},body:JSON.stringify(body)});
  const data=await response.json();assert.equal(response.ok,true,JSON.stringify(data));return data;
}

test('compact recording settings keep video and live traces visible together while recording',async()=>{
  await page(async tab=>{
    await tab.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    assert.equal(await tab.evaluate("document.querySelector('#recordingSettings')?.open"),false);
    await tab.evaluate("document.querySelector('#recordingSettings summary').click()");
    assert.equal(await tab.evaluate("document.querySelector('#recordAudio').getBoundingClientRect().height>0"),true);
    await tab.evaluate("document.querySelector('#recordingSettings summary').click()");
    await prepare(tab);
    await tab.evaluate("document.querySelector('#start').click()");
    await until(()=>tab.evaluate("!document.querySelector('#liveBadge').classList.contains('hidden')"),'Recording missing');
    for(const [width,height] of [[1280,800],[1043,617]]) {
      await tab.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const visible=await tab.evaluate(`['cameraStage','liveChart','stop'].every(id=>{const r=document.getElementById(id).getBoundingClientRect();return r.width>0&&r.top>=0&&r.bottom<=innerHeight;})`);
      assert.equal(visible,true,`Video, live chart, and Stop must fit together at ${width} × ${height}`);
    }
    await tab.evaluate("document.querySelector('#stop').click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Recording did not save');
  });
});

test('microphone can be enabled after camera preparation and is audible in the saved clip',async()=>{
  await page(async tab=>{
    await prepare(tab);
    assert.equal(await tab.evaluate("document.querySelector('#recordAudio').disabled"),false,'Microphone must remain selectable during preview');
    await tab.evaluate("document.querySelector('#recordAudio').click()");
    await until(()=>tab.evaluate("document.querySelector('#preview').srcObject.getAudioTracks().length===1"),'Microphone was not attached');
    await tab.evaluate("document.querySelector('#start').click()");
    await until(()=>tab.evaluate("!document.querySelector('#liveBadge').classList.contains('hidden')"),'Recording did not start');
    await delay(1800);
    await tab.evaluate("document.querySelector('#stop').click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Recording was not saved');
    const rms=await tab.evaluate(`(async()=>{const video=document.querySelector('#replay');const audio=new AudioContext();await audio.resume();const source=audio.createMediaElementSource(video),analyser=audio.createAnalyser(),mute=audio.createGain();mute.gain.value=0;source.connect(analyser);analyser.connect(mute);mute.connect(audio.destination);await video.play();await new Promise(r=>setTimeout(r,400));const samples=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((sum,x)=>sum+x*x,0)/samples.length);video.pause();await audio.close();return rms;})()`);
    assert.ok(rms>.01,`Saved clip should contain the 440 Hz microphone fixture; RMS was ${rms}`);
  });
});

test('facial landmarks stay over the displayed face after the camera changes resolution',async()=>{
  await page(async tab=>{
    await prepare(tab);
    // This regression isolates the face overlay; the neck box is independently positioned.
    await tab.evaluate("document.querySelector('#trackNeck').click();window.resizeFixture()");
    await until(()=>tab.evaluate("document.querySelector('#preview').videoWidth===960"),'Fixture resolution did not change');
    await delay(300);
    const error=await tab.evaluate(`(()=>{
      const video=document.querySelector('#preview'),overlay=document.querySelector('#overlay');
      const rect=overlay.getBoundingClientRect(),v=video.getBoundingClientRect();
      const pixels=overlay.getContext('2d').getImageData(0,0,overlay.width,overlay.height).data;
      let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
      for(let y=0;y<overlay.height;y++)for(let x=0;x<overlay.width;x++)if(pixels[(y*overlay.width+x)*4+3]>100){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
      const center={x:rect.x+(x0+x1)/2/overlay.width*rect.width,y:rect.y+(y0+y1)/2/overlay.height*rect.height};
      // Independent, manually located face center in the public portrait fixture: (320, 130).
      const scale=Math.max(v.width/video.videoWidth,v.height/video.videoHeight);
      const face={x:v.x+(v.width-video.videoWidth*scale)/2+320*scale,y:v.y+(v.height-video.videoHeight*scale)/2+130*scale};
      return {x:Math.abs(center.x-face.x),y:Math.abs(center.y-face.y)};
    })()`);
    assert.ok(error.x<15&&error.y<15,`Landmarks must coincide with the visible face, drift was ${JSON.stringify(error)} CSS pixels`);
  });
});

test('Watch sample count follows the clock correction shown in the timeline',async()=>{
  const start=Date.now(),session=await post('/api/sessions',{mode:'check',name:'Clock correction test'});
  await post(`/api/sessions/${session.id}/finish`,{started:start,ended:start+30000,frames:[],trials:[],complete:true});
  const csv='timestamp,bpm\n'+[1,3,6,9].map(seconds=>`${new Date(start-90000+seconds*1000).toISOString()},72`).join('\n');
  const imported=await fetch(`${base}/api/sessions/${session.id}/heart?name=fixture.csv`,{method:'POST',headers:{'X-Signal-Token':token},body:csv});
  assert.equal(imported.ok,true);
  await page(async tab=>{
    await tab.evaluate("[...document.querySelectorAll('.session-item')].find(b=>b.textContent.includes('Clock correction test')).click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Session review did not open');
    await tab.evaluate("document.querySelector('#heartOffset').value='90';document.querySelector('#applyOffset').click()");
    await until(async()=>{const data=await(await fetch(`${base}/api/sessions/${session.id}`)).json();return data.session.heartOffsetSeconds===90;},'Clock correction did not save');
    await delay(100);
    assert.match(await tab.evaluate("document.querySelector('#heartImportStatus').textContent"),/^4 samples during the recording/);
  });
});

test('saved segment labels validate ratings, preserve source data, and clear deleted baselines',async()=>{
  const started=Date.now(),s=await post('/api/sessions',{mode:'check',name:'Annotation API check'});
  const frames=Array.from({length:30},(_,i)=>({t:started+i*100,face:true,lipGap:.1}));
  await post(`/api/sessions/${s.id}/finish`,{started,ended:started+3000,frames,trials:[],complete:true});
  const path=`/api/sessions/${s.id}/segments`;
  const baseResult=await post(path,{start:started,end:started+1000,label:'baseline',context:'speaking'});
  const baseline=baseResult.session.segments[0].id;
  const result=await post(path,{start:started+1500,end:started+2500,label:'truth',context:'speaking',baselineId:baseline,valence:7,arousal:3});
  const segment=result.session.segments[1];
  assert.equal(segment.source,'participant');assert.equal(segment.valence,7);
  assert.deepEqual(result.session.frames,frames);
  assert.equal(result.analysis.segments[1].values.lipGap.baselineDelta,0);
  for(const invalid of [{...segment,arousal:10},{...segment,valence:true},{...segment,end:started+4000}]){
    const response=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','X-Signal-Token':token},body:JSON.stringify(invalid)});
    assert.equal(response.status,400,'Invalid annotation must be rejected');
  }
  const updated=await post(path,{...segment,label:'false',valence:null});
  assert.equal(updated.session.segments.length,2);assert.equal(updated.session.segments[1].label,'false');
  assert.equal(updated.session.segments[1].valence,null);
  const deleted=await post(path,{id:baseline,remove:true});
  assert.equal(deleted.session.segments.length,1);assert.equal(deleted.session.segments[0].baselineId,null);
  assert.deepEqual(deleted.session.frames,frames);
});

test('lean review keeps dictation with signals and saves participant annotations through tools',async()=>{
  const started=Date.now(),s=await post('/api/sessions',{mode:'check',name:'Lean annotated review'});
  await post(`/api/sessions/${s.id}/finish`,{started,ended:started+3000,frames:Array.from({length:30},(_,i)=>({t:started+i*100,face:true,lipGap:.2})),trials:[],complete:true,transcript:[{start:started+500,end:started+1500,text:'sample spoken phrase',words:[],final:true}]});
  await page(async tab=>{
    await tab.evaluate("[...document.querySelectorAll('.session-item')].find(b=>b.textContent.includes('Lean annotated review')).click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Review missing');
    assert.equal(await tab.evaluate("!!document.querySelector('#reviewTranscript').closest('#timelineCard')"),true);
    assert.equal(await tab.evaluate("!!document.querySelector('#reviewSummary') || !!document.querySelector('#reviewView .comparison-card')"),false);
    await tab.evaluate("document.querySelector('#reviewTranscript button').click();document.querySelector('#sessionTools').click()");
    assert.equal(await tab.evaluate("document.querySelector('#sessionDialog').open"),true);
    assert.equal(await tab.evaluate("Number(document.querySelector('#segmentStart').value)"),.5);
    assert.equal(await tab.evaluate("Number(document.querySelector('#segmentEnd').value)"),1.5);
    await tab.evaluate("document.querySelector('#segmentLabel').value='truth';document.querySelector('#segmentValence').value='7';document.querySelector('#segmentArousal').value='4';document.querySelector('#saveSegment').click()");
    await until(()=>tab.evaluate("document.querySelector('#segmentStatus').textContent==='Saved locally.'"),'Annotation did not save');
    const result=await(await fetch(`${base}/api/sessions/${s.id}`)).json();
    assert.equal(result.session.segments[0].label,'truth');assert.equal(result.session.segments[0].arousal,4);
    assert.match(await tab.evaluate("document.querySelector('#reviewDetailSummary').textContent"),/Peak 20.0%/);
    await tab.evaluate("document.querySelector('#closeSessionTools').click()");
    assert.equal(await tab.evaluate("document.querySelector('#sessionDialog').open"),false);
  });
});

test('the default whole-recording segment saves after a fractional-millisecond stop',async()=>{
  const started=Date.now(),s=await post('/api/sessions',{mode:'check',name:'Fractional stop'});
  await post(`/api/sessions/${s.id}/finish`,{started,ended:started+3000.7,frames:[],trials:[],complete:true});
  await page(async tab=>{
    await tab.evaluate("[...document.querySelectorAll('.session-item')].find(b=>b.textContent.includes('Fractional stop')).click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Review missing');
    await tab.evaluate("document.querySelector('#sessionTools').click();document.querySelector('#saveSegment').click()");
    await until(()=>tab.evaluate("document.querySelector('#segmentStatus').textContent==='Saved locally.'"),'Default bounds rejected the actual recording end',2000);
  });
});

test('a recorder error still saves its final video chunk for playback',async()=>{
  await page(async tab=>{
    await prepare(tab);
    await tab.evaluate("document.querySelector('#start').click()");
    await until(()=>tab.evaluate("!document.querySelector('#liveBadge').classList.contains('hidden')"),'Recording did not start');
    await delay(1200);
    // Removing a source while recording produces a real MediaRecorder error and final data event.
    await tab.evaluate("(()=>{const s=document.querySelector('#preview').srcObject;const t=s.getVideoTracks()[0];s.removeTrack(t);t.stop();})()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Interrupted recording was not saved');
    const saved=await tab.evaluate("(async()=>{const response=await fetch(document.querySelector('#downloadVideo').href);return {status:response.status,bytes:(await response.arrayBuffer()).byteLength};})()");
    assert.equal(saved.status,200,'Final video chunk must be stored before session completion');
    assert.ok(saved.bytes>1000,'Saved video should contain recorded frames');
  });
});

test('live measurements expose small lip gaps, eye coordinates, and a movable neck region',async()=>{
  await page(async tab=>{
    await prepare(tab);
    assert.match(await tab.evaluate("document.querySelector('#lipGapValue')?.textContent||''"),/%/);
    assert.ok(await tab.evaluate("document.querySelector('#detailSignal option[value=irisX]')"));
    await tab.evaluate("document.querySelector('#cameraStage').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:400,clientY:450}))");
    assert.match(await tab.evaluate("document.querySelector('#neckStatus')?.textContent||''"),/placed/);
  });
});

test('selected microphone has a live level, stays single-track, and is locked while recording',async()=>{
  await page(async tab=>{
    await prepare(tab);await tab.evaluate("document.querySelector('#recordAudio').click()");
    await until(()=>tab.evaluate("Number(document.querySelector('#audioMeter')?.value)>.01"),'Audio level missing');
    await tab.evaluate("const select=document.querySelector('#audioInput');select.value='airpods-test';select.dispatchEvent(new Event('change'))");
    await until(()=>tab.evaluate("!document.querySelector('#audioInput').disabled"),'Microphone switch stuck');
    assert.equal(await tab.evaluate("document.querySelector('#preview').srcObject.getAudioTracks().length"),1);
    await tab.evaluate("document.querySelector('#start').click()");
    await until(()=>tab.evaluate("!document.querySelector('#liveBadge').classList.contains('hidden')"),'Recording did not start');
    assert.equal(await tab.evaluate("document.querySelector('#audioInput').disabled"),true);
    await delay(500);await tab.evaluate("document.querySelector('#stop').click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Recording did not save');
    const sessions=await (await fetch(base+'/api/sessions')).json();const saved=await (await fetch(base+'/api/sessions/'+sessions[0].id)).json();
    assert.ok(saved.session.frames.some(f=>Number.isFinite(f.audio)));
    assert.equal(saved.session.measurementConfig.audio.requestedDeviceId,'airpods-test');
  });
});

test('placing and enlarging the neck region near a frame edge keeps measurements available',async()=>{
  await page(async tab=>{
    await prepare(tab);
    await tab.evaluate(`(()=>{
      const select=document.querySelector('#detailSignal');select.value='neck';select.dispatchEvent(new Event('change'));
      const frame=document.querySelector('#cameraFrame'),r=frame.getBoundingClientRect();
      frame.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+r.width*.5,clientY:r.top+r.height*.99}));
    })()`);
    await delay(250);
    await until(()=>tab.evaluate("document.querySelector('#detailValue').textContent!=='—'"),'Edge placement silently lost the neck measurement',3000);
    await tab.evaluate("document.querySelector('#neckSize').value='35';document.querySelector('#neckSize').dispatchEvent(new Event('input'))");
    await delay(300);
    assert.match(await tab.evaluate("document.querySelector('#detailValue').textContent"),/^\d+\.\d+$/,'Enlarging the box must keep it inside the frame');
  });
});

test('a placed neck region keeps measuring when the face turns out of view',async()=>{
  await page(async tab=>{
    await prepare(tab);
    await tab.evaluate(`(()=>{
      document.querySelector('#detailSignal').value='neck';
      const frame=document.querySelector('#cameraFrame'),r=frame.getBoundingClientRect();
      frame.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+r.width*.5,clientY:r.top+r.height*.85}));
      window.obscureFixtureFace=true;
    })()`);
    await until(()=>tab.evaluate("document.querySelector('#trackingBadge').textContent.startsWith('No face')"),'Fixture face remained visible');
    await until(()=>tab.evaluate("Number(document.querySelector('#detailValue').textContent)>0"),'Neck motion was incorrectly gated on face detection',2000);
  });
});

test('a recording started without a neck region keeps that placement missing',async()=>{
  await page(async tab=>{
    await prepare(tab);
    await tab.evaluate("window.fixtureYOffset=260");await delay(250);
    await tab.evaluate("document.querySelector('#resetNeck').click()");
    await until(()=>tab.evaluate("document.querySelector('#trackingBadge').textContent.startsWith('Face tracked') && document.querySelector('#neckStatus').textContent.startsWith('Bring your neck')"),'Fixture did not leave the neck outside the image');
    await tab.evaluate("document.querySelector('#start').click()");
    await until(()=>tab.evaluate("!document.querySelector('#liveBadge').classList.contains('hidden')"),'Recording did not start');
    await tab.evaluate("window.fixtureYOffset=0");await delay(500);
    await tab.evaluate("document.querySelector('#stop').click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Recording did not save');
    const {session:saved}=await tab.evaluate("(async()=>{const response=await fetch(document.querySelector('#exportSession').href);return response.json();})()");
    assert.equal(saved.measurementConfig.neckRegion,null);
    assert.ok(saved.frames.every(f=>f.neck===undefined),'Automatic placement changed during recording without saved region metadata');
  });
});

test('lip openings above twenty percent stay visible with headroom in both charts',async()=>{
  const started=Date.now(),session=await post('/api/sessions',{mode:'check',name:'Large lip opening'});
  await post(`/api/sessions/${session.id}/finish`,{started,ended:started+4000,frames:Array.from({length:41},(_,i)=>({t:started+i*100,face:true,lipGap:.35})),trials:[],complete:true});
  await page(async tab=>{
    await tab.evaluate("[...document.querySelectorAll('.session-item')].find(b=>b.textContent.includes('Large lip opening')).click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Session review did not open');
    for(const id of ['reviewChart','reviewDetailChart']){
      const trace=await tab.evaluate(`(()=>{
        const c=document.getElementById('${id}'),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let count=0,top=c.height;
        for(let y=0;y<c.height;y++)for(let x=c.width*.2|0;x<c.width*.8;x++){const i=(y*c.width+x)*4;if(Math.abs(p[i]-170)<4&&Math.abs(p[i+1]-144)<4&&Math.abs(p[i+2]-96)<4){count++;top=Math.min(top,y);}}
        return {count,top};
      })()`);
      assert.ok(trace.count>100 && trace.top>15,`${id} clipped the 35% lip trace: ${JSON.stringify(trace)}`);
    }
  });
});

test('the rolling graph and dictation share elapsed preview time',async()=>{
  await page(async tab=>{
    await prepare(tab);
    // Move the public wall clock forward without waiting through a whole preview window.
    await tab.evaluate("const now=Date.now;Date.now=()=>now()+30000");
    await delay(250);
    assert.match(await tab.evaluate("document.querySelector('#liveChart').getAttribute('aria-label')"),/Time 00:1\d to 00:3\d/);
    await tab.evaluate("document.querySelector('#recordAudio').click()");
    await until(()=>tab.evaluate("!document.querySelector('#recordAudio').disabled && document.querySelector('#preview').srcObject.getAudioTracks().length===1"),'Mic missing');
    await tab.evaluate("document.querySelector('#dictationEnabled').click()");
    await until(()=>tab.evaluate("document.querySelector('#dictationStatus').textContent.includes('Listening')"),'Dictation missing');
    await tab.evaluate("window.playSpeechFixture()");
    await until(()=>tab.evaluate("document.querySelector('#liveTranscript').textContent.includes('green camera')"),'Speech was not transcribed',20000);
    const stamp=await tab.evaluate("document.querySelector('#liveTranscript .phrase').textContent.slice(0,5)");
    assert.ok(Number(stamp.slice(0,2))*60+Number(stamp.slice(3))>=30,`Preview transcript reset its clock: ${stamp}`);
  },{speechAudio:true});
});

test('local dictation transcribes real streamed speech and saves clickable audio timing',async()=>{
  await page(async tab=>{
    await prepare(tab);
    await tab.evaluate("document.querySelector('#recordAudio').click()");
    await until(()=>tab.evaluate("document.querySelector('#preview').srcObject.getAudioTracks().length===1 && !document.querySelector('#recordAudio').disabled"),'Mic missing');
    await tab.evaluate("document.querySelector('#dictationEnabled').click()");
    await until(()=>tab.evaluate("document.querySelector('#dictationStatus').textContent.includes('Listening')"),'Dictation did not listen');
    await tab.evaluate("document.querySelector('#start').click()");
    await until(()=>tab.evaluate("!document.querySelector('#liveBadge').classList.contains('hidden') && document.querySelector('#dictationStatus').textContent.includes('Listening')"),'Recording/dictation did not start');
    await tab.evaluate("window.playSpeechFixture()");
    await until(()=>tab.evaluate("document.querySelector('#liveTranscript').textContent.includes('green camera')"),'Actual speech not transcribed',20000);
    await tab.evaluate("document.querySelector('#retryDictation').click()");
    await until(()=>tab.evaluate("document.querySelector('#dictationStatus').textContent.includes('Listening')"),'Dictation restart failed');
    await tab.evaluate("window.playSpeechFixture()");
    await until(()=>tab.evaluate("(document.querySelector('#liveTranscript').textContent.match(/green camera/g)||[]).length===2"),'Restart discarded earlier phrases',20000);
    await tab.evaluate("document.querySelector('#stop').click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Recording did not save');
    const sessions=await (await fetch(base+'/api/sessions')).json();const {session:s}=await (await fetch(base+'/api/sessions/'+sessions[0].id)).json();
    assert.match(s.transcript.map(p=>p.text).join(' '),/green camera/);
    assert.ok(s.transcript.every(p=>p.start>=s.started && p.end<=s.ended));
    assert.ok(s.transcript.some(p=>p.words.length>2));
    assert.equal(s.measurementConfig.dictation.length,2);assert.ok(s.measurementConfig.dictation.every(d=>d.samples>0 && Number.isFinite(d.origin)));
    assert.equal((s.transcript.map(p=>p.text).join(' ').match(/green camera/g)||[]).length,2);
    const time=await tab.evaluate("document.querySelector('#reviewTranscript button').click();document.querySelector('#replay').currentTime");
    assert.ok(Math.abs(time-(s.transcript[0].start-s.started)/1000)<.05);
  },{speechAudio:true});
});

test('camera off during a microphone switch ends every acquired input and clears its level',async()=>{
  await page(async tab=>{
    await prepare(tab);await tab.evaluate("document.querySelector('#recordAudio').click()");
    await until(()=>tab.evaluate("!document.querySelector('#recordAudio').disabled && document.querySelector('#preview').srcObject.getAudioTracks().length===1"),'Mic missing');
    await tab.evaluate("document.querySelector('#dictationEnabled').click()");
    await until(()=>tab.evaluate("document.querySelector('#dictationStatus').textContent.includes('Listening')"),'Dictation missing');
    await tab.send('Network.emulateNetworkConditions',{offline:false,latency:350,downloadThroughput:-1,uploadThroughput:-1});
    await tab.evaluate("const input=document.querySelector('#audioInput');input.value='airpods-test';input.dispatchEvent(new Event('change'))");
    await until(()=>tab.evaluate("window.fixtureAudioTracks.length===2"),'Second input was not acquired');
    await tab.evaluate("document.querySelector('#cameraOff').click()");
    await until(()=>tab.evaluate("window.fixtureAudioTracks.every(t=>t.readyState==='ended')"),'An input survived camera off');
    assert.equal(await tab.evaluate("document.querySelector('#preview').srcObject"),null);
    assert.equal(await tab.evaluate("document.querySelector('#audioLevel').textContent"),'Off');
    assert.equal(await tab.evaluate("Number(document.querySelector('#audioMeter').value)"),0);
  });
});
