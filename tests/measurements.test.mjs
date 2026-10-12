import assert from 'node:assert/strict';
import {test} from 'node:test';
import {measureFace} from '../static/measurements.mjs';
test('small front lip separation is preserved independently of jaw opening and video aspect ratio',()=>{
  const p=Array.from({length:478},()=>({x:.5,y:.5,z:0}));
  p[78]={x:.4,y:.5};p[308]={x:.6,y:.5};
  p[13]={x:.5,y:.5};p[14]={x:.5,y:.51};
  const m=measureFace(p,{jawOpen:0},500,200);
  assert.equal(m.lipGap,.02);assert.equal(m.jaw,0);
});
test('eye position uses a consistent image axis and omits closed eyes',()=>{
  const p=Array.from({length:478},()=>({x:.5,y:.5,z:0}));
  for(const [a,b,top,bottom,ring] of [[33,133,159,145,469],[362,263,386,374,474]]) {
    p[a]={x:.2,y:.5};p[b]={x:.4,y:.5};p[top]={x:.3,y:.48};p[bottom]={x:.3,y:.52};
    for(let i=ring;i<ring+4;i++)p[i]={x:.325,y:.5};
  }
  const m=measureFace(p,{eyeBlinkLeft:0,eyeBlinkRight:0},1000,500);
  assert.equal(m.irisX,.125);assert.equal(m.irisY,0);
  assert.equal(measureFace(p,{eyeBlinkLeft:.9,eyeBlinkRight:.9},1000,500).irisX,undefined);
});

test('lip components preserve bilateral differences and missing model inputs',()=>{
  const points=Array.from({length:478},()=>({x:.5,y:.5}));
  const m=measureFace(points,{mouthUpperUpLeft:.2,mouthUpperUpRight:.8,mouthFrownLeft:.4,mouthPucker:.6},640,480);
  assert.equal(m.upperLipRaise,.5);assert.equal(m.upperLipRaiseLeft,.2);assert.equal(m.upperLipRaiseRight,.8);
  assert.equal(m.lipCornerDownLeft,.4);assert.equal(m.lipCornerDown,undefined);assert.equal(m.lipCornerDownRight,undefined);
  assert.equal(m.lipPucker,.6);
});
test('closure events retain duration and terminate on missing coverage',async()=>{
  const {ClosureEvents}=await import('../static/measurements.mjs');
  const events=new ClosureEvents();
  events.sample({t:1000,face:true,blink:.7});events.sample({t:1100,face:true,blink:.8});
  assert.deepEqual(events.sample({t:1200,face:true,blink:.2}),{type:'eyeClosure',start:1000,end:1200,duration:200,complete:true});
  events.sample({t:1500,face:true,blink:.8});
  assert.deepEqual(events.sample({t:1600,face:false}),{type:'eyeClosure',start:1500,end:1500,duration:0,complete:false});
});
