// PCM sample offsets determine transcript timing; network delivery does not.
export class LocalDictation {
  constructor({clock,api,onchange,onstatus}){Object.assign(this,{clock,api,onchange,onstatus});this.segments=[];this.generation=0;}
  clear(){this.segments=[];this.onchange(this.segments);}
  update(state,result){
    if(this.active!==state || state.origin===undefined)return;
    this.segments=result.segments.map(s=>({...s,start:state.origin+s.start*1000,end:state.origin+s.end*1000,
      words:s.words.map(w=>({...w,start:state.origin+w.start*1000,end:state.origin+w.end*1000}))}));
    this.onchange(this.segments);
  }
  async start(track){
    const request=++this.generation;
    await this.closeCurrent();
    if(request!==this.generation || !track || track.readyState!=='live')return;
    this.onstatus('Starting local English dictation…');
    let session;
    try{
      session=await this.api('/api/speech',{method:'POST'});
      if(request!==this.generation || track.readyState!=='live'){await this.api(`/api/speech/${session.id}/finish?seq=0`,{method:'POST'});return;}
      const context=new AudioContext({sampleRate:16000});
      const state={context,id:session.id,seq:0,queue:Promise.resolve(),segments:[],request};this.active=state;
      await context.audioWorklet.addModule('/pcm-worklet.js');
      if(request!==this.generation || this.active!==state){await this.closeCurrent();return;}
      const node=new AudioWorkletNode(context,'signal-pcm');state.node=node;
      state.flushed=new Promise(resolve=>state.resolveFlush=resolve);
      node.port.onmessage=({data})=>{
        if(data.flushed){state.resolveFlush();return;}
        if(state.closed)return;
        if(state.origin===undefined)state.origin=state.epoch+data.audioTime*1000;
        const seq=state.seq++;
        state.queue=state.queue.then(()=>this.api(`/api/speech/${state.id}/audio?seq=${seq}`,{method:'POST',body:data.pcm})).then(result=>this.update(state,result)).catch(error=>{state.error=error;if(this.active===state){this.onstatus(`Dictation paused: ${error.message}`);this.stop();}});
      };
      await context.resume();
      if(request!==this.generation || this.active!==state){await this.closeCurrent();return;}
      state.epoch=this.clock()-context.currentTime*1000;
      state.source=context.createMediaStreamSource(new MediaStream([track]));state.source.connect(node);node.connect(context.destination);
      this.onstatus('Listening · local English dictation');
    }catch(error){if(request===this.generation)this.onstatus(error.message);await this.closeCurrent();}
  }
  stop(){this.generation++;return this.closeCurrent();}
  closeCurrent(){
    if(this.closing)return this.closing;
    const state=this.active;if(!state)return Promise.resolve();
    this.closing=(async()=>{
      if(state.node){state.node.port.postMessage('flush');await Promise.race([state.flushed,new Promise(resolve=>setTimeout(resolve,500))]);}
      state.closed=true;state.source?.disconnect();state.node?.disconnect();await state.context.close();
      await state.queue;
      try{const result=await this.api(`/api/speech/${state.id}/finish?seq=${state.seq}`,{method:'POST'});this.update(state,result);}catch(error){if(!state.error)this.onstatus(`Dictation ended: ${error.message}`);}
      if(this.active===state)this.active=null;
    })().finally(()=>{this.closing=null;});return this.closing;
  }
  snapshot(start,end){return this.segments.filter(s=>s.text && s.end>=start && s.start<=end).map(s=>({...s,start:Math.max(start,s.start),end:Math.min(end,s.end),words:s.words.filter(w=>w.end>=start && w.start<=end).map(w=>({...w,start:Math.max(start,w.start),end:Math.min(end,w.end)}))}));}
}
