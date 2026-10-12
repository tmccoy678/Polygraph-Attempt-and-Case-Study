export class AudioLevel {
  async start(track){
    this.stop();if(!track)return;
    this.context=new AudioContext();await this.context.resume();
    this.source=this.context.createMediaStreamSource(new MediaStream([track]));
    this.analyser=this.context.createAnalyser();this.analyser.fftSize=2048;this.source.connect(this.analyser);
    this.samples=new Float32Array(this.analyser.fftSize);
  }
  read(){
    if(!this.analyser)return null;
    this.analyser.getFloatTimeDomainData(this.samples);
    const rms=Math.sqrt(this.samples.reduce((sum,x)=>sum+x*x,0)/this.samples.length);
    return {rms,db:Math.max(-80,20*Math.log10(Math.max(.0001,rms)))};
  }
  stop(){this.source?.disconnect();this.context?.close();this.source=null;this.context=null;this.analyser=null;}
}
