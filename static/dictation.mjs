// Web Speech supplies phrase text and speech events, not word-aligned timestamps.
// Always request local processing and pass the same selected audio track as recording.
export class LocalDictation {
  constructor({clock,onchange,onstatus}){this.clock=clock;this.onchange=onchange;this.onstatus=onstatus;this.segments=[];this.generation=0;}
  clear(){this.segments=[];this.onchange(this.segments);}
  async start(track){
    await this.stop();if(!track)return;
    const generation=++this.generation;this.wanted=true;
    const S=window.SpeechRecognition||window.webkitSpeechRecognition;
    try{
      if(!S || !('processLocally' in S.prototype) || !S.available)throw new Error('Local dictation is unavailable in this browser.');
      const options={langs:['en-US'],processLocally:true};
      let availability=await S.available(options);
      if(availability==='downloadable'||availability==='downloading'){
        this.onstatus('Downloading the local English language pack…');
        const installed=await Promise.race([S.install(options),new Promise(resolve=>setTimeout(()=>resolve(false),30000))]);
        availability=installed?await S.available(options):availability;
      }
      if(generation!==this.generation||!this.wanted)return;
      if(availability!=='available')throw new Error(availability==='unavailable'?'Local English dictation is unavailable.':'Language pack is still installing. Try again shortly.');
      const listen=()=>{
        if(generation!==this.generation||!this.wanted||track.readyState!=='live')return;
        const r=new S();this.recognizer=r;r.lang='en-US';r.processLocally=true;r.continuous=true;r.interimResults=true;
        const base=this.segments.length;let speechStart=null,speechEnd=null,failed=false;
        this.ended=new Promise(resolve=>{this.resolveEnd=resolve;});
        r.onstart=()=>this.onstatus('Listening · local English dictation');
        r.onspeechstart=()=>{speechStart=this.clock();speechEnd=null;};
        r.onspeechend=()=>{speechEnd=this.clock();const last=this.segments.at(-1);if(last && this.segments.length>base){last.end=Math.max(last.start,speechEnd);this.onchange(this.segments);}};
        r.onresult=event=>{
          const now=this.clock();
          // Replacement and removal semantics follow SpeechRecognitionResultList.
          for(let i=event.resultIndex;i<event.results.length;i++){
            const result=event.results[i],old=this.segments[base+i],previous=this.segments[base+i-1];
            const start=old?.start??Math.max(speechStart??now,previous?.end??0);
            this.segments[base+i]={start,end:Math.max(start,speechEnd??now),text:result[0].transcript.trim(),final:result.isFinal,confidence:result[0].confidence,timing:'speech-event-estimate'};
          }
          this.segments.length=base+event.results.length;this.onchange(this.segments);
        };
        r.onerror=event=>{failed=event.error!=='no-speech';if(failed){this.wanted=false;this.onstatus(`Dictation paused: ${event.error}. Try again.`);}};
        r.onend=()=>{this.resolveEnd?.();if(this.recognizer===r)this.recognizer=null;if(this.wanted&&!failed&&generation===this.generation)setTimeout(listen,250);};
        r.start(track);
      };listen();
    }catch(error){if(generation===this.generation){this.wanted=false;this.onstatus(error.message);}}
  }
  async stop(){
    this.wanted=false;this.generation++;
    const r=this.recognizer;
    if(r){try{r.stop();}catch{}await Promise.race([this.ended,new Promise(resolve=>setTimeout(resolve,1500))]);if(this.recognizer===r){r.onresult=null;r.onend=null;r.onerror=null;r.onspeechend=null;r.abort();this.recognizer=null;}}
  }
  snapshot(start,end){return this.segments.filter(s=>s.text && s.end>=start && s.start<=end).map(s=>({...s,start:Math.max(start,s.start),end:Math.min(end,s.end)}));}
}
