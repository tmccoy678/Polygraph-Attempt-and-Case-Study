// Public seams: camera/microphone controls, rendered video and landmarks, saved media.
// Fake only the browser's hardware boundary; use the real model, app, and HTTP server.
import assert from 'node:assert/strict';
import {test, before, after} from 'node:test';
import {spawn} from 'node:child_process';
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
  server=spawn('python3',['server.py','--port',String(port),'--data',directory],{cwd:root,stdio:'ignore'});
  await until(async()=>{try{return (await fetch(base+'/api/status')).ok;}catch{return false;}},'Test server did not start');
  token=(await(await fetch(base+'/api/config')).json()).token;
});
after(async()=>{server?.kill();if(directory)await fs.rm(directory,{recursive:true,force:true});});

async function page(run,{microphoneDenied=false}={}) {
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
    await tab.send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
      const image=new Image();image.src='data:image/jpeg;base64,${fixture}';
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
      const context=canvas.getContext('2d');let frame=0,audio;
      const draw=()=>{context.fillStyle='#182e28';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,80+Math.sin(frame++/10),0,480,600);};
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async constraints=>{
        if(constraints.audio&&${microphoneDenied})throw new DOMException('Microphone denied for test','NotAllowedError');
        const result=new MediaStream();
        if(constraints.video){await image.decode();draw();const interval=setInterval(draw,33);const track=canvas.captureStream(30).getVideoTracks()[0];const stop=track.stop.bind(track);track.stop=()=>{clearInterval(interval);stop();};result.addTrack(track);}
        if(constraints.audio){audio ||= new AudioContext();await audio.resume();const destination=audio.createMediaStreamDestination();const oscillator=audio.createOscillator();oscillator.frequency.value=440;oscillator.connect(destination);oscillator.start();result.addTrack(destination.stream.getAudioTracks()[0]);}
        return result;
      }});
      Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{value:async()=>[{kind:'audioinput',deviceId:'mac-test',label:'Mac test mic'},{kind:'audioinput',deviceId:'airpods-test',label:'AirPods test mic'}]});
      class TestSpeech {
        static async available(){return 'available';}static async install(){return true;}
        processLocally=false;
        start(track){if(!this.processLocally||track?.kind!=='audio')throw new Error('Local selected audio required');window.speechFixture=this;queueMicrotask(()=>this.onstart?.());}
        stop(){queueMicrotask(()=>this.onend?.());}abort(){this.stop();}
      }
      TestSpeech.prototype.processLocally=false;window.SpeechRecognition=TestSpeech;
      window.emitSpeech=(text,final=false)=>{const r=window.speechFixture;if(!r)return false;if(!r.began){r.began=true;r.onspeechstart?.();}const result=[{transcript:text,confidence:.9}];result.isFinal=final;r.onresult?.({resultIndex:0,results:[result]});if(final)r.onspeechend?.();return true;};
      // Hardware fixture control: imitate a source changing resolution after preparation.
      window.resizeFixture=()=>{canvas.width=960;canvas.height=480;draw();};
    })();`});
    await tab.send('Page.navigate',{url:base+'/'});
    await until(()=>tab.evaluate("!!document.querySelector('#dataPath')?.textContent && !document.querySelector('#prepare').disabled"),'App not ready');
    await run(tab);
  } catch(error) {
    console.error('Browser failure state:',await tab.evaluate(`({notice:document.querySelector('#notice')?.textContent,tracking:document.querySelector('#trackingBadge')?.textContent,startDisabled:document.querySelector('#start')?.disabled,replayError:document.querySelector('#replay')?.error?.message,visibility:document.visibilityState})`));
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

test('local dictation revises a phrase once and saves clickable speech timing with measurements',async()=>{
  await page(async tab=>{
    await prepare(tab);assert.ok(await tab.evaluate("!!document.querySelector('#dictationEnabled')"));
    await tab.evaluate("document.querySelector('#recordAudio').click()");
    await until(()=>tab.evaluate("document.querySelector('#preview').srcObject.getAudioTracks().length===1 && !document.querySelector('#recordAudio').disabled"),'Mic missing');
    await tab.evaluate("document.querySelector('#dictationEnabled').click()");
    await until(()=>tab.evaluate("document.querySelector('#dictationStatus').textContent.includes('Listening')"),'Dictation did not listen');
    await tab.evaluate("document.querySelector('#start').click()");
    await until(()=>tab.evaluate("!document.querySelector('#liveBadge').classList.contains('hidden')"),'Recording did not start');
    await tab.evaluate("window.emitSpeech('hello')");await delay(300);await tab.evaluate("window.emitSpeech('hello signal',true)");
    assert.match(await tab.evaluate("document.querySelector('#liveTranscript').textContent"),/hello signal/);
    await delay(300);await tab.evaluate("document.querySelector('#stop').click()");
    await until(()=>tab.evaluate("!document.querySelector('#reviewView').classList.contains('hidden')"),'Recording did not save');
    const sessions=await (await fetch(base+'/api/sessions')).json();const {session:s}=await (await fetch(base+'/api/sessions/'+sessions[0].id)).json();
    assert.equal(s.transcript.length,1);assert.equal(s.transcript[0].text,'hello signal');assert.equal(s.transcript[0].final,true);
    assert.ok(s.transcript[0].start>=s.started && s.transcript[0].end<=s.ended);
    const time=await tab.evaluate("document.querySelector('#reviewTranscript button').click();document.querySelector('#replay').currentTime");
    assert.ok(Math.abs(time-(s.transcript[0].start-s.started)/1000)<.05);
  });
});
