// The AudioContext resamples the selected input to 16 kHz before this processor.
class SignalPCM extends AudioWorkletProcessor {
  constructor(){super();this.buffer=new Int16Array(8000);this.used=0;this.start=0;this.stopped=false;this.port.onmessage=()=>{this.stopped=true;this.flush();this.port.postMessage({flushed:true});};}
  flush(){if(this.used){const pcm=this.buffer.slice(0,this.used);this.port.postMessage({pcm:pcm.buffer,audioTime:this.start},[pcm.buffer]);this.used=0;}}
  process(inputs){
    if(this.stopped)return false;
    const channels=inputs[0];if(!channels?.length)return true;
    for(let i=0;i<channels[0].length;i++){
      if(this.used===0)this.start=currentTime+i/sampleRate;
      let value=0;for(const channel of channels)value+=channel[i]/channels.length;
      this.buffer[this.used++]=Math.round(Math.max(-1,Math.min(1,value))*32767);
      if(this.used===this.buffer.length)this.flush();
    }
    return true;
  }
}
registerProcessor('signal-pcm',SignalPCM);
