// Pixel-space geometry; saved measurements are never multiplied by display gain.
const round = n => Math.round(n * 1e6) / 1e6;
export function measureFace(points, scores, width, height) {
  const result = {};
  if (!points?.length) return result;
  const p = i => ({x:points[i].x*width, y:points[i].y*height});
  const a=p(78), b=p(308), top=p(13), bottom=p(14);
  const dx=b.x-a.x, dy=b.y-a.y, squared=dx*dx+dy*dy;
  if (squared>1) result.lipGap=round(Math.abs(dx*(bottom.y-top.y)-dy*(bottom.x-top.x))/squared);
  if (Number.isFinite(scores.jawOpen)) result.jaw=scores.jawOpen;
  const pairs={blink:['eyeBlinkLeft','eyeBlinkRight'],browOuter:['browOuterUpLeft','browOuterUpRight'],browDown:['browDownLeft','browDownRight'],eyeWide:['eyeWideLeft','eyeWideRight'],lidTight:['eyeSquintLeft','eyeSquintRight'],cheek:['cheekSquintLeft','cheekSquintRight'],smile:['mouthSmileLeft','mouthSmileRight'],lipPress:['mouthPressLeft','mouthPressRight'],nose:['noseSneerLeft','noseSneerRight'],upperLipRaise:['mouthUpperUpLeft','mouthUpperUpRight'],lipCornerDown:['mouthFrownLeft','mouthFrownRight']};
  for(const [key,names] of Object.entries(pairs)) {
    if(Number.isFinite(scores[names[0]]))result[key+'Left']=scores[names[0]];
    if(Number.isFinite(scores[names[1]]))result[key+'Right']=scores[names[1]];
    if(names.every(n=>Number.isFinite(scores[n])))result[key]=round((scores[names[0]]+scores[names[1]])/2);
  }
  if(Number.isFinite(scores.mouthPucker))result.lipPucker=scores.mouthPucker;
  if(Number.isFinite(scores.browInnerUp))result.brow=round(scores.browInnerUp);
  const eyes=[];
  for(const [a,b,upper,lower,ring,blink,name] of [[33,133,159,145,469,'eyeBlinkRight','Right'],[362,263,386,374,474,'eyeBlinkLeft','Left']]) {
    if(!points[ring+3] || !Number.isFinite(scores[blink]) || scores[blink]>.5)continue;
    let first=p(a),last=p(b);if(first.x>last.x)[first,last]=[last,first];
    const dx=last.x-first.x,dy=last.y-first.y,w2=dx*dx+dy*dy;
    if(w2<16)continue;
    const up=p(upper),down=p(lower);
    if(Math.abs(dx*(down.y-up.y)-dy*(down.x-up.x))/w2<.03)continue;
    const center={x:0,y:0};for(let i=ring;i<ring+4;i++){const q=p(i);center.x+=q.x/4;center.y+=q.y/4;}
    const x=center.x-(first.x+last.x)/2,y=center.y-(first.y+last.y)/2;
    const eye={x:round((x*dx+y*dy)/w2),y:round((-x*dy+y*dx)/w2)};
    if(Math.abs(eye.x)>.6 || Math.abs(eye.y)>.3)continue;
    result['iris'+name+'X']=eye.x;result['iris'+name+'Y']=eye.y;eyes.push(eye);
  }
  if(eyes.length===2){result.irisX=round((eyes[0].x+eyes[1].x)/2);result.irisY=round((eyes[0].y+eyes[1].y)/2);}
  return result;
}

export class ClosureEvents {
  sample(frame) {
    let event=null;
    if(this.start!==undefined && (!frame.face || !Number.isFinite(frame.blink) || frame.t-this.last>500 || frame.blink<.3)) {
      const complete=Boolean(frame.face && Number.isFinite(frame.blink) && frame.t-this.last<=500);
      const end=complete?frame.t:this.last;
      event={type:'eyeClosure',start:this.start,end,duration:end-this.start,complete};
      this.start=undefined;
    }
    if(frame.face && frame.blink>=.6 && this.start===undefined)this.start=frame.t;
    this.last=frame.t;return event;
  }
}

export class NeckMotion {
  constructor(){this.canvas=document.createElement('canvas');this.canvas.width=48;this.canvas.height=48;this.context=this.canvas.getContext('2d',{willReadFrequently:true});}
  reset(){this.previous=null;this.last=null;}
  sample(image,region,t){
    if(!region || region.x<0 || region.y<0 || region.x+region.w>1 || region.y+region.h>1){this.reset();return null;}
    this.context.drawImage(image,region.x*image.width,region.y*image.height,region.w*image.width,region.h*image.height,0,0,48,48);
    const rgba=this.context.getImageData(0,0,48,48).data,gray=new Float32Array(48*48);
    let mean=0;for(let i=0;i<gray.length;i++){gray[i]=(rgba[i*4]+rgba[i*4+1]+rgba[i*4+2])/3;mean+=gray[i]/gray.length;}
    let delta=0;for(let i=0;i<gray.length;i++){gray[i]-=mean;if(this.previous)delta+=Math.abs(gray[i]-this.previous[i])/(255*gray.length);}
    const value=this.previous && t-this.last<=500?round(delta):null;this.previous=gray;this.last=t;return value;
  }
}
