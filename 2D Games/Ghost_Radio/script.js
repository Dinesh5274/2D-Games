(()=>{
const c=document.getElementById('game'),ctx=c.getContext('2d');
const $=id=>document.getElementById(id);
const W=800,H=600, TILE=40;
let state='menu',level=0,score=0,time=180,battery=100,health=3,last=0,radio=false,frequency=88,scanned=false,signal='STATIC',hint='',levelClock=0;
let phase=0,calibrationProgress=0,locked=false,audioCtx=null,lastStep=0,lastWhisper=0,lastGrowl=0,lastHeartbeat=0,ambientOsc=null,ambientGain=null,stepCount=0,lastTuneAt=0;
const player={x:90,y:500,r:11,speed:190,invuln:0};
let walls=[],ghosts=[],clue=null,exit=null,interference=[],safeKnown=false,fragments=0,keys={};
const levels=[
 {name:'THE FIRST SIGNAL',target:91.5,seconds:180,ghosts:1,clue:'A maintenance note: “The shelter hums at ninety-one point five.”',layout:0},
 {name:'THE DISTORTED SIGNAL',target:96.2,seconds:165,ghosts:2,clue:'A torn log: “Ignore the carrier at 94.0. The real pulse is 96.2.”',layout:1},
 {name:'THE FINAL BROADCAST',target:103.4,seconds:150,ghosts:2,clue:'Three relay marks read 101.0 · 102.2 · 103.4. The last one is the key.',layout:2}
];

function ensureAudio(){
 if(!audioCtx){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return;
  audioCtx=new AC();
 }
 if(audioCtx.state==='suspended')audioCtx.resume();
}
function startAmbience(){
 ensureAudio();if(!audioCtx||ambientOsc)return;
 ambientOsc=audioCtx.createOscillator();ambientGain=audioCtx.createGain();
 const filter=audioCtx.createBiquadFilter();
 ambientOsc.type='sawtooth';ambientOsc.frequency.value=level===2?43:level===1?49:55;
 filter.type='lowpass';filter.frequency.value=150;
 ambientGain.gain.value=0.012;
 ambientOsc.connect(filter);filter.connect(ambientGain);ambientGain.connect(audioCtx.destination);
 ambientOsc.start();
}

function tone(freq,duration,type='sine',volume=.035,slide=0){
 if(!audioCtx)return;
 const o=audioCtx.createOscillator(),g=audioCtx.createGain(),now=audioCtx.currentTime;
 o.type=type;o.frequency.setValueAtTime(freq,now);
 if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(25,freq+slide),now+duration);
 g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(volume,now+.025);
 g.gain.exponentialRampToValueAtTime(.0001,now+duration);
 o.connect(g);g.connect(audioCtx.destination);o.start(now);o.stop(now+duration+.03);
}
function noiseBurst(duration=.35,volume=.025,lowpass=1800){
 if(!audioCtx)return;
 const n=Math.floor(audioCtx.sampleRate*duration),buf=audioCtx.createBuffer(1,n,audioCtx.sampleRate),data=buf.getChannelData(0);
 for(let i=0;i<n;i++)data[i]=(Math.random()*2-1)*(1-i/n);
 const src=audioCtx.createBufferSource(),filter=audioCtx.createBiquadFilter(),g=audioCtx.createGain();
 filter.type='lowpass';filter.frequency.value=lowpass;g.gain.value=volume;
 src.buffer=buf;src.connect(filter);filter.connect(g);g.connect(audioCtx.destination);src.start();
}
function sound(name){
 ensureAudio();if(!audioCtx)return;
 if(name==='step'){
  const pitch=stepCount++%2?78:96;
  tone(pitch,.085,'triangle',.025,-28);noiseBurst(.07,.012,620);
 }
 if(name==='static'){noiseBurst(.22,.026,2800);tone(145,.16,'sawtooth',.012,-65);}
 if(name==='tune'){
  const pitch=250+(frequency-88)*38;
  tone(pitch,.075,'square',.018,90);noiseBurst(.055,.012,3400);
 }
 if(name==='phase'){tone(310+Math.abs(phase)*80,.055,'sine',.018,65);}
 if(name==='whisper'){noiseBurst(.95,.032,1050);tone(430,.85,'sine',.022,-205);}
 if(name==='growl'){tone(76,.95,'sawtooth',.065,-58);noiseBurst(.72,.03,720);}
 if(name==='heartbeat'){
  tone(58,.12,'sine',.035,-12);
  setTimeout(()=>tone(48,.14,'sine',.03,-10),170);
 }
 if(name==='scream'){tone(520,.8,'sawtooth',.05,-390);tone(760,.55,'triangle',.03,-500);noiseBurst(.7,.03,3200);}
 if(name==='lock'){tone(660,.12,'sine',.04,180);setTimeout(()=>tone(990,.2,'sine',.035,100),130);}
}
function resetCalibration(){phase=0.72;calibrationProgress=0;locked=false;}
function aligned(){
 const freqOK=Math.abs(frequency-levels[level].target)<.16;
 return freqOK && Math.abs(Math.atan2(Math.sin(phase),Math.cos(phase)))<.22;
}
function finishCalibration(){
 if(locked)return;
 locked=true;safeKnown=true;scanned=true;score+=100;signal='SAFE ROOM LOCATED';
 $('signal').textContent=signal;$('message').textContent='The signal locks in. The green exit marker is real — reach it!';
 sound('lock');
}

function buildLevel(){
 const L=levels[level];
 if(ambientOsc)ambientOsc.frequency.setTargetAtTime(level===2?43:level===1?49:55,audioCtx.currentTime,.8);time=L.seconds;battery=100;radio=false;frequency=88;scanned=false;signal='STATIC';safeKnown=false;fragments=0;levelClock=0;resetCalibration();
 player.x=90;player.y=500;player.invuln=0;
 walls=[{x:0,y:0,w:800,h:24},{x:0,y:576,w:800,h:24},{x:0,y:0,w:24,h:600},{x:776,y:0,w:24,h:600},
 {x:170,y:24,w:28,h:170},
 ...(level===2?[{x:170,y:194,w:95,h:26},{x:325,y:194,w:35,h:26}]:[{x:170,y:194,w:190,h:26}]),
 {x:360,y:24,w:26,h:196},{x:500,y:210,w:26,h:170},
 {x:250,y:350,w:220,h:26},{x:560,y:24,w:26,h:130},{x:24,y:250,w:120,h:26}];
 if(level>0)walls.push({x:420,y:410,w:190,h:24},{x:650,y:330,w:26,h:170});
 if(level>1)walls.push({x:90,y:80,w:26,h:110},{x:680,y:80,w:26,h:120});
 clue={x:level===0?300:level===1?680:300,y:level===0?290:level===1?490:90,found:false};
 exit={x:700,y:75,r:22};
 ghosts=[];
 for(let i=0;i<L.ghosts;i++)ghosts.push({x:level===0?650-i*45:600-i*100,y:level===0?470-i*90:130+i*140,r:13,speed:level===0?55:level===1?67:78,phase:Math.random()*6});
 interference=level===0?[]:[{x:390,y:300,r:48},{x:690,y:450,r:42}];
 $('level').textContent=(level+1)+'/3';$('message').textContent='Find the maintenance note. Press E near it to read the clue.';
}
function start(){state='playing';level=0;score=0;health=3;buildLevel();$('start').textContent='RESUME';}
function near(a,b,d){return Math.hypot(a.x-b.x,a.y-b.y)<d}
function collides(x,y,r){return walls.some(w=>x+r>w.x&&x-r<w.x+w.w&&y+r>w.y&&y-r<w.y+w.h)}
function move(dt){
 let dx=0,dy=0;if(keys.ArrowLeft||keys.a)dx--;if(keys.ArrowRight||keys.d)dx++;if(keys.ArrowUp||keys.w)dy--;if(keys.ArrowDown||keys.s)dy++;
 const n=Math.hypot(dx,dy)||1;dx=dx/n*player.speed*dt;dy=dy/n*player.speed*dt;
 if(!collides(player.x+dx,player.y,player.r))player.x+=dx;
 if(!collides(player.x,player.y+dy,player.r))player.y+=dy;
}

function tune(dir){
 frequency=Math.max(88,Math.min(108,Math.round((frequency+dir*.1)*10)/10));
 calibrationProgress=0;locked=false;updateSignal();sound('tune');
}
function updateSignal(){
 const diff=Math.abs(frequency-levels[level].target);
 const inNoise=interference.some(z=>near(player,z,z.r));
 signal=diff<.16?'FREQUENCY FOUND':diff<.8?'WEAK SIGNAL':diff<2?'DISTORTED':'STATIC';
 if(inNoise&&signal!=='FREQUENCY FOUND')signal='INTERFERENCE';
 $('freq').textContent=frequency.toFixed(1)+' MHz';$('signal').textContent=signal;
}
function scan(){
 if(!radio||battery<=0||locked)return;
 if(clue&&!clue.found){$('message').textContent='The radio is missing its clue. Find and inspect the yellow note first (press E).';sound('static');return;}
 if(aligned()){
  $('message').textContent='Waves aligned! Keep holding SPACE for one second to lock the signal.';
 }else{
  calibrationProgress=0;
  $('message').textContent='Not aligned yet. Use A/D for frequency and W/S to move the green wave onto the gold wave.';
  sound('static');
 }
}
function interact(){
 if(clue&&!clue.found&&near(player,clue,42)){clue.found=true;score+=50;$('message').textContent=levels[level].clue+' Tune the radio to the frequency hidden in the clue.';return;}
 if(near(player,exit,48)&&safeKnown){score+=250;level++;if(level>=3){state='win';$('message').textContent='You escaped Facility 09. The final broadcast is silent.';}else{buildLevel();$('message').textContent='Level cleared. The next floor is worse.';}return;}
 if(near(player,exit,48)&&!safeKnown)$('message').textContent='The exit is sealed. Find the correct safe-room frequency first.';
}
function update(dt){
 if(state!=='playing')return;
 levelClock+=dt;time-=dt;battery-=dt*(radio?1.6:.18);player.invuln=Math.max(0,player.invuln-dt);
  if(radio && keys[' ']){if(aligned()){calibrationProgress=Math.min(1,calibrationProgress+dt);if(calibrationProgress>=1)finishCalibration();}else calibrationProgress=0;}
  if(!radio && (keys.ArrowLeft||keys.ArrowRight||keys.ArrowUp||keys.ArrowDown||keys.a||keys.d||keys.w||keys.s)){if(levelClock-lastStep>.34){sound('step');lastStep=levelClock;}}
  const nearest=ghosts.reduce((m,g)=>Math.min(m,Math.hypot(player.x-g.x,player.y-g.y)),Infinity);
  if(nearest<260 && levelClock-lastWhisper>(level===2?4.8:6.5)){sound('whisper');lastWhisper=levelClock;}
  if(nearest<150 && levelClock-lastGrowl>(level===2?2.8:4.2)){sound('growl');lastGrowl=levelClock;}
  if(nearest<92 && levelClock-lastHeartbeat>1.25){sound('heartbeat');lastHeartbeat=levelClock;}
 if(time<=0||battery<=0){state='lose';$('message').textContent='The signal died before you escaped. Restart and try another route.';return;}
 if(!radio)move(dt);
 ghosts.forEach(g=>{
  const dx=player.x-g.x,dy=player.y-g.y,d=Math.hypot(dx,dy)||1;
  const sp=g.speed*(radio?1.12:1);
  let nx=g.x+dx/d*sp*dt,ny=g.y+dy/d*sp*dt;
  if(!collides(nx,g.y,g.r))g.x=nx;if(!collides(g.x,ny,g.r))g.y=ny;
  if(d<player.r+g.r+2&&player.invuln===0){health--;player.invuln=1.5;player.x=90;player.y=500;$('message').textContent='A ghost found you. Keep moving!';sound('scream');if(health<=0)state='lose';}
 });
 $('time').textContent=Math.ceil(time)+'s';$('battery').textContent=Math.ceil(battery)+'%';$('score').textContent=score;$('health').textContent='♥ '.repeat(Math.max(0,health));
}
function draw(){
 ctx.fillStyle='#080f14';ctx.fillRect(0,0,W,H);
 // floor grid
 for(let y=24;y<H-24;y+=40)for(let x=24;x<W-24;x+=40){ctx.fillStyle=((x+y)/40)%2?'#111d22':'#132126';ctx.fillRect(x,y,39,39);}
 // subtle floor lighting
 ctx.fillStyle='#1a2a2d';ctx.fillRect(24,24,752,552);
 walls.forEach(w=>{ctx.fillStyle='#354148';ctx.fillRect(w.x,w.y,w.w,w.h);ctx.fillStyle='#536169';ctx.fillRect(w.x,w.y,w.w,4);});
 // interference fields
 interference.forEach(z=>{ctx.fillStyle='rgba(157,65,177,.13)';ctx.beginPath();ctx.arc(z.x,z.y,z.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='rgba(196,113,220,.35)';ctx.stroke();});
 // clue
 if(clue&&!clue.found){ctx.fillStyle='#e8d28a';ctx.fillRect(clue.x-7,clue.y-9,14,18);ctx.fillStyle='#473d27';ctx.fillRect(clue.x-4,clue.y-5,8,2);}
 // exit
 if(exit){ctx.strokeStyle=safeKnown?'#8dff9c':'#6d777a';ctx.lineWidth=4;ctx.beginPath();ctx.arc(exit.x,exit.y,exit.r,0,Math.PI*2);ctx.stroke();ctx.fillStyle=safeKnown?'rgba(91,255,126,.25)':'rgba(100,110,115,.12)';ctx.beginPath();ctx.arc(exit.x,exit.y,exit.r-4,0,Math.PI*2);ctx.fill();}
 // Smooth floating ghosts with layered glow, drifting wisps and subtle flicker
 ghosts.forEach((g,i)=>{
  const t=levelClock+g.phase+i*.73;
  const bob=Math.sin(t*2.15)*7+Math.sin(t*4.1)*1.6;
  const sway=Math.sin(t*1.35)*3.2;
  const pulse=.5+.5*Math.sin(t*5.4);
  const flicker= .78 + .18*Math.sin(t*11.7) + .04*Math.sin(t*23.1);
  const gx=g.x+sway, gy=g.y+bob;
  ctx.save();
  ctx.globalAlpha=Math.max(.48,Math.min(1,flicker));
  // cold aura
  const aura=ctx.createRadialGradient(gx,gy,2,gx,gy,g.r*2.7);
  aura.addColorStop(0,'rgba(190,235,239,.22)');aura.addColorStop(1,'rgba(130,205,220,0)');
  ctx.fillStyle=aura;ctx.beginPath();ctx.arc(gx,gy,g.r*2.7,0,Math.PI*2);ctx.fill();
  // drifting lower wisps
  for(let w=0;w<3;w++){
   const wx=gx+Math.sin(t*2+w*2.1)*g.r*.65;
   const wy=gy+g.r+5+w*5+Math.sin(t*3+w)*2;
   ctx.globalAlpha=Math.max(.08,.22-w*.045);
   ctx.fillStyle='#b9d9dd';ctx.beginPath();ctx.ellipse(wx,wy,g.r*.36,3.2,Math.sin(t+w)*.18,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=Math.max(.55,Math.min(1,flicker));
  ctx.fillStyle='rgba(190,220,226,.18)';ctx.beginPath();ctx.ellipse(gx,gy+g.r+10,g.r*1.2,5,0,0,Math.PI*2);ctx.fill();
  const body=ctx.createLinearGradient(gx,gy-g.r,gx,gy+g.r+g.r);
  body.addColorStop(0,'#f0fbf7');body.addColorStop(.55,'#c7dfe0');body.addColorStop(1,'#8baeb5');
  ctx.fillStyle=body;ctx.beginPath();ctx.arc(gx,gy,g.r,Math.PI,0);
  ctx.lineTo(gx+g.r,gy+g.r);ctx.quadraticCurveTo(gx+g.r*.55,gy+g.r*.72,gx+g.r*.28,gy+g.r);
  ctx.quadraticCurveTo(gx,gy+g.r*.65,gx-g.r*.28,gy+g.r);
  ctx.quadraticCurveTo(gx-g.r*.65,gy+g.r*.72,gx-g.r,gy+g.r);ctx.closePath();ctx.fill();
  ctx.globalAlpha=.72+.28*pulse;ctx.fillStyle='#ff5268';
  ctx.shadowColor='#ff263f';ctx.shadowBlur=8+8*pulse;
  ctx.fillRect(gx-6,gy-2,4,4);ctx.fillRect(gx+3,gy-2,4,4);
  ctx.restore();
 });
 // player + flashlight
 ctx.save();ctx.globalCompositeOperation='lighter';let glow=ctx.createRadialGradient(player.x,player.y,5,player.x,player.y,145);glow.addColorStop(0,'rgba(190,230,170,.22)');glow.addColorStop(1,'rgba(120,170,130,0)');ctx.fillStyle=glow;ctx.beginPath();ctx.arc(player.x,player.y,145,0,Math.PI*2);ctx.fill();ctx.restore();
 const isMoving=!radio&&(keys.ArrowLeft||keys.ArrowRight||keys.ArrowUp||keys.ArrowDown||keys.a||keys.d||keys.w||keys.s);
 const walkPhase=isMoving?levelClock*13:0;
 const legSwing=isMoving?Math.sin(walkPhase)*3.2:0;
 const armSwing=isMoving?Math.sin(walkPhase+Math.PI)*2.2:0;
 // Human-shaped survivor sprite: head, shoulders, torso, arms, legs and boots.
 // Keep the collision circle unchanged so the existing level geometry remains fair.
 let faceX=0,faceY=-1;
 if(keys.ArrowLeft||keys.a)faceX=-1,faceY=0;
 if(keys.ArrowRight||keys.d)faceX=1,faceY=0;
 if(keys.ArrowUp||keys.w)faceX=0,faceY=-1;
 if(keys.ArrowDown||keys.s)faceX=0,faceY=1;
 ctx.save();ctx.translate(player.x,player.y+(isMoving?Math.sin(walkPhase*2)*.8:0));
 ctx.rotate(Math.atan2(faceY,faceX)+Math.PI/2);
 const skin=player.invuln>0?'#ff8990':'#d9c6a7';
 const coat=player.invuln>0?'#9c3846':'#344d49';
 // ground shadow
 ctx.fillStyle='rgba(0,0,0,.48)';ctx.beginPath();ctx.ellipse(0,5,10,14,0,0,Math.PI*2);ctx.fill();
 // legs and boots
 ctx.strokeStyle='#263a39';ctx.lineWidth=4.2;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(-3,3);ctx.lineTo(-4-legSwing*.55,9);ctx.moveTo(3,3);ctx.lineTo(4+legSwing*.55,9);ctx.stroke();
 ctx.strokeStyle='#151f22';ctx.lineWidth=4.8;ctx.beginPath();ctx.moveTo(-4-legSwing*.55,9);ctx.lineTo(-4-legSwing*.55,12);ctx.moveTo(4+legSwing*.55,9);ctx.lineTo(4+legSwing*.55,12);ctx.stroke();
 // arms, slightly separated from the torso
 ctx.strokeStyle=skin;ctx.lineWidth=3.2;ctx.beginPath();ctx.moveTo(-5,-5);ctx.lineTo(-8-armSwing,-1);ctx.moveTo(5,-5);ctx.lineTo(8+armSwing,-1);ctx.stroke();
 // torso / jacket
 const jacket=ctx.createLinearGradient(-6,0,6,0);jacket.addColorStop(0,'#243b38');jacket.addColorStop(.5,coat);jacket.addColorStop(1,'#1d302f');
 ctx.fillStyle=jacket;ctx.beginPath();ctx.roundRect(-5.5,-7,11,13,3);ctx.fill();
 ctx.fillStyle='#b7c4b6';ctx.fillRect(-.7,-5,1.4,9);ctx.fillStyle='#b58b59';ctx.fillRect(-1.5,0,3,2);
 // neck and distinct head (not a round blob body)
 ctx.fillStyle=skin;ctx.fillRect(-1.8,-9,3.6,3);
 ctx.fillStyle=skin;ctx.beginPath();ctx.ellipse(0,-12,4.1,4.8,0,0,Math.PI*2);ctx.fill();
 // hair and face direction marker
 ctx.fillStyle='#29302d';ctx.beginPath();ctx.arc(0,-13,4.2,Math.PI,Math.PI*2);ctx.fill();
 ctx.fillStyle='#dce8df';ctx.fillRect(-2,-12,1.2,1);ctx.fillRect(.8,-12,1.2,1);
 ctx.restore();
 // compact objective marker
 if(state==='playing'&&!radio){ctx.fillStyle='rgba(5,12,15,.72)';ctx.fillRect(34,34,310,30);ctx.fillStyle='#c7d8ce';ctx.font='12px monospace';ctx.fillText(clue&&!clue.found?'OBJECTIVE: FIND THE YELLOW NOTE':!safeKnown?'OBJECTIVE: CALIBRATE THE RADIO':'OBJECTIVE: REACH THE GREEN EXIT',46,54);}
 // vignette
 let v=ctx.createRadialGradient(player.x,player.y,110,player.x,player.y,500);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.78)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);
 if(radio){
  ctx.fillStyle='rgba(3,8,10,.9)';ctx.fillRect(0,0,W,H);ctx.strokeStyle='#4f8b65';ctx.lineWidth=2;ctx.strokeRect(105,105,590,390);
  if(signal!=='FREQUENCY FOUND'&&signal!=='SAFE ROOM LOCATED'){
   ctx.save();ctx.globalAlpha=.08+Math.random()*.08;ctx.fillStyle='#b8d8cf';
   for(let n=0;n<9;n++)ctx.fillRect(118,165+Math.random()*265,564,1+Math.random()*2);
   ctx.restore();
  }
  ctx.fillStyle='#a7ffad';ctx.font='bold 20px monospace';ctx.fillText('GHOST RADIO // SIGNAL CALIBRATION',140,145);
  ctx.font='bold 42px monospace';ctx.fillText(frequency.toFixed(1)+' MHz',140,205);
  ctx.fillStyle='#e1d18d';ctx.font='13px monospace';ctx.fillText('REFERENCE',140,242);
  ctx.fillStyle='#9aff9f';ctx.fillText('TUNED SIGNAL',425,242);
  for(let i=0;i<2;i++){
   ctx.beginPath();ctx.lineWidth=2;ctx.strokeStyle=i===0?'#e7c879':'#8dff9c';
   for(let x=0;x<=480;x+=3){
    const y=300-Math.sin(x/480*Math.PI*8+(i===0?0:phase))*24;
    if(x===0)ctx.moveTo(160+x,y);else ctx.lineTo(160+x,y);
   }ctx.stroke();
  }
  ctx.fillStyle='#60746a';ctx.fillRect(160,365,480,9);ctx.fillStyle='#9aff9f';ctx.fillRect(160,365,480*calibrationProgress,9);
  ctx.fillStyle='#d3dfd7';ctx.font='14px monospace';
  ctx.fillText(locked?'SIGNAL LOCKED':aligned()?'HOLD SPACE — '+Math.floor(calibrationProgress*100)+'%':'USE W/S TO ALIGN WAVES',160,410);
  ctx.fillText('A/D FREQUENCY   W/S ALIGN WAVES   HOLD SPACE 1s   ESC CLOSE',140,455);
 }
 if(state==='menu'||state==='win'||state==='lose'){ctx.fillStyle='rgba(2,6,9,.82)';ctx.fillRect(0,0,W,H);ctx.textAlign='center';ctx.fillStyle='#a3ffad';ctx.font='bold 38px monospace';ctx.fillText(state==='menu'?'GHOST RADIO':state==='win'?'BROADCAST COMPLETE':'SIGNAL LOST',400,230);ctx.fillStyle='#dce7e1';ctx.font='17px monospace';ctx.fillText(state==='menu'?'A three-floor survival transmission':state==='win'?'You escaped Facility 09.':'The entities consumed the signal.',400,270);ctx.font='14px monospace';ctx.fillText(state==='menu'?'Press START GAME below': 'Press RESTART to try again',400,315);ctx.textAlign='left';}
}
function frame(t){let dt=Math.min(.04,(t-last)/1000||0);last=t;update(dt);draw();requestAnimationFrame(frame);}
window.addEventListener('keydown',e=>{let k=e.key.toLowerCase();keys[e.key]=true;keys[k]=true;if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();
 if(state!=='playing')return;
 if(k===' '&&!radio){radio=true;resetCalibration();$('radioPanel').style.display='block';updateSignal();sound('static');}
 if(k===' '&&radio&&!e.repeat)scan();
 if(k==='escape'){radio=false;keys[' ']=false;$('radioPanel').style.display='none';}
 if(radio&&(k==='a'||k==='arrowleft'))tune(-1);if(radio&&(k==='d'||k==='arrowright'))tune(1);
 if(radio&&k==='w'){phase-=.12;calibrationProgress=0;locked=false;sound('phase');}
 if(radio&&k==='s'){phase+=.12;calibrationProgress=0;locked=false;sound('phase');}
 if(radio&&(k==='w'||k==='s'))$('message').textContent='Adjusting wave phase — line up the green wave with the gold reference wave.';
 if(k==='r'&&radio){frequency=88;resetCalibration();updateSignal();}
 if(k==='e'&&!radio)interact();
});
window.addEventListener('keyup',e=>{keys[e.key]=false;keys[e.key.toLowerCase()]=false;});
window.addEventListener('blur',()=>{keys={};});
$('start').onclick=()=>{ensureAudio();startAmbience();if(state==='menu'||state==='win'||state==='lose')start();else state='playing';};
$('restart').onclick=()=>{ensureAudio();startAmbience();start();};
buildLevel();state='menu';$('level').textContent='—';$('time').textContent='—';$('battery').textContent='—';$('health').textContent='♥ ♥ ♥';requestAnimationFrame(frame);
})();
