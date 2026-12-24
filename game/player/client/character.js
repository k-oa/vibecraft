// Character animation (Project 2): Minecraft "Steve" rig (render/models/character.js) animated in layers every frame:
// locomotion (idle/walk/run/air/land) -> held item -> use swing -> emote or climb override -> registered poses
// (addPose(fn(e, m, t, b, dt)): other systems blend their own pose in, e.g. the paraglider).
// Runs for every entity with a `model` component (local player and remote players).
// Held item: item views build an Object3D for the right hand; item.pose = arm angle (default -.55 when holding).
import { THREE } from '../../../client/lib/three.js';
import { PX, SEG, solveLimb, updateJoint } from '../../../client/render/models/character.js';
import { settle, clear, turnOf, turnBy } from '../../../client/render/models/arms.js';
import { SIT } from './emote.js';
import { lerp, smooth, wrapAngle as wrap } from '../../../shared/util/math.js';


// ---- Layer 1: locomotion. One cycle u in [0,1) = two steps; the phase advances with the distance travelled so that feet do not slide. Thigh and knee
// follow closed soft curves through key poses (contact, down, passing, push-off, the heel swinging up behind, the knee coming through); walking, running
// and sprinting are three sets of keys, blended by speed. The hips then sink exactly so far that the lower foot stands on the ground, and leave it for a
// moment between two running steps. Hips and shoulders turn against each other, elbows bend more in front than behind. The head nods, tips and turns a little with
// every step, a moment before the trunk, and the shoulders ride up and forward with the arms (`shift`): that is what makes a walk look like weight. Degrees (D).
const D=Math.PI/180;
/** a closed smooth curve through [time 0..1, value] keys */
export function cyc(K,u){u-=Math.floor(u);const n=K.length;let i=n-1;while(i>0&&K[i][0]>u)i--;const at=j=>{const w=Math.floor(j/n),k=K[j-w*n];return [k[0]+w,k[1]]},[t0,a]=at(i),[t1,b]=at(i+1),[tp,p]=at(i-1),[tn,q]=at(i+2),h=t1-t0,x=(u-t0)/h,ma=(b-p)/(t1-tp)*h,mb=(q-a)/(tn-t0)*h,x2=x*x,x3=x2*x;return a*(2*x3-3*x2+1)+ma*(x3-2*x2+x)+b*(3*x2-2*x3)+mb*(x3-x2)}
/** a bump in time: up from a to b, down again from c to d */
const hump=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t));
/** moves the root of a limb by pixels: a shoulder that goes with the arm */
const shift=(l,x,y,z)=>{l.position.x+=x*PX;l.position.y+=y*PX;l.position.z+=z*PX};
const TH={walk:[[0,-25],[.14,-17],[.32,3],[.5,25],[.6,24],[.74,-6],[.88,-31]],run:[[0,-36],[.1,-27],[.24,8],[.37,38],[.47,36],[.62,-8],[.78,-53],[.9,-49]],sprint:[[0,-40],[.09,-30],[.22,10],[.34,45],[.45,47],[.6,-5],[.76,-66],[.89,-58]]};
const KN={walk:[[0,4],[.14,15],[.32,5],[.5,12],[.6,38],[.74,60],[.88,18]],run:[[0,16],[.1,34],[.24,24],[.37,10],[.47,54],[.62,98],[.78,78],[.9,32]],sprint:[[0,20],[.09,38],[.22,26],[.34,8],[.45,58],[.6,108],[.76,90],[.89,40]]};
export function locomotion(m,b,dt){
  const P=m.P,run=smooth(2.6,4.4,m.sp),fast=m.fast=(m.fast||0)+((b.sprinting?1:0)-(m.fast||0))*Math.min(1,dt*7),move=smooth(.1,.9,m.sp),stride=(lerp(.68,1.12,run)+.36*fast)*(m.strideK||1),G=(w,r,s=r)=>lerp(lerp(w,r,run),s,fast*run);
  // going sideways or backwards while the body faces somewhere else (locked on, first person): the hips turn towards the way, the legs may run in reverse
  const rel=m.yawNow!==undefined&&Math.hypot(b.vx,b.vz)>.4?wrap(Math.atan2(b.vx,b.vz)-m.yawNow):0,rev=Math.abs(rel)>1.95,side=Math.max(-1.05,Math.min(1.05,rev?wrap(rel-Math.PI):rel));m.strafe=(m.strafe||0)+(side*move-(m.strafe||0))*Math.min(1,dt*9);
  m.phase+=(rev?-1:1)*m.sp*dt/stride*Math.PI;
  const u=m.phase/(2*Math.PI),c=Math.cos(2*Math.PI*u),s1=Math.sin(2*Math.PI*u),c2=Math.cos(4*Math.PI*(u-.08)),idle=1-move,ls=m.legSwing??1,seg=m.dims.seg||SEG,br=Math.sin(m.time*2.1);
  // idle: the weight rests on one leg, the other knee is loose, feet a little apart
  let low=0;for(const [leg,o,sd] of [[P.legL,0,1],[P.legR,.5,-1]]){
    const th=G(cyc(TH.walk,u+o),cyc(TH.run,u+o),cyc(TH.sprint,u+o))*D*ls,kn=Math.max(.02,G(cyc(KN.walk,u+o),cyc(KN.run,u+o),cyc(KN.sprint,u+o))*D*(.35+.65*ls));
    leg.rotation.x=th*move+(sd>0?-.11:.05)*idle;leg.lower.rotation.x=kn*move+(sd>0?.17:.01)*idle;leg.rotation.z=sd*(.055*idle+.02*move);leg.position.y=leg.userData.y;
    low=Math.max(low,seg*(Math.cos(leg.rotation.x)+Math.cos(leg.rotation.x+leg.lower.rotation.x)))}
  const flight=Math.max(0,-Math.cos(4*Math.PI*(u-.2)))*G(0,.045,.075)*move;
  m.hips.position.set(-s1*G(.022,.012)*move+.02*idle,low-2*seg+flight,0);m.hips.rotation.set(0,-c*G(6,11,14)*D*move+m.strafe*.85,s1*G(3.1,4)*D*move-.02*idle);
  // arms: opposite to the legs, a little late; the elbow closes in front
  const lag=2*Math.PI*(u-.05),swing=x=>-Math.cos(x)*move;for(const [arm,sd,x] of [[P.armR,-1,swing(lag)],[P.armL,1,-swing(lag)]]){   // x: -1 in front .. 1 behind
    arm.rotation.x=x*G(29,47,60)*D+G(1,-7,-4)*D*move+.04*idle;arm.lower.rotation.x=-(G(.24,1.32,1.5)-x*G(.16,.3,.34))*move-.14*idle-br*.02*idle;
    arm.rotation.z=sd*(.075*idle+G(.05,.1,.08)*move+br*.014*idle)-sd*Math.max(0,-x)*G(.04,.2,.16)*move;arm.lower.rotation.z=0;shift(arm,0,.38*Math.cos(4*Math.PI*(u-G(.3,.42)))*G(.7,1)*move+br*.12*idle,-x*G(.55,.8))}
  const push=Math.max(-.16,Math.min(.22,(Math.hypot(b.vx,b.vz)-m.sp)*.055))*(b.ground?1:0);   // leans into a start, back into a stop
  const cl=Math.cos(2*Math.PI*(u-.05)),nod=Math.cos(4*Math.PI*(u-G(.2,.33)));   // the shoulders come after the hips, the nod before the body has risen
  m.upper.rotation.set(G(2.5,9,16)*D*move+c2*G(1.1,2.2)*D*move+push+(.015+br*.014)*idle,cl*G(9.5,17,19)*D*move+.05*idle-m.strafe*.75,-s1*G(3.2,4.4)*D*move+.03*idle);
  P.head.rotation.set(-m.upper.rotation.x*.75+nod*G(3,3.8,4.2)*D*move-br*.016*idle,-(m.upper.rotation.y+m.hips.rotation.y-m.strafe*.1)*.72,Math.sin(2*Math.PI*(u-.06))*G(3.4,4)*D*move-.02*idle);
  // in the air: arms drift out, legs loosely apart (life.js makes jumping and falling of it)
  const a=m.air;
  if(a>0){
    P.armL.rotation.z=lerp(P.armL.rotation.z,18*D,a);P.armR.rotation.z=lerp(P.armR.rotation.z,-18*D,a);
    P.armL.rotation.x=lerp(P.armL.rotation.x,-12*D,a);P.armR.rotation.x=lerp(P.armR.rotation.x,-12*D,a);
    P.armL.lower.rotation.x=lerp(P.armL.lower.rotation.x,-.4,a);P.armR.lower.rotation.x=lerp(P.armR.lower.rotation.x,-.4,a);
    P.legL.rotation.x=lerp(P.legL.rotation.x,-14*D,a);P.legR.rotation.x=lerp(P.legR.rotation.x,8*D,a);
    P.legL.lower.rotation.x=lerp(P.legL.lower.rotation.x,.25,a);P.legR.lower.rotation.x=lerp(P.legR.lower.rotation.x,.12,a);
    P.head.rotation.x=lerp(P.head.rotation.x,-6*D,a);m.hips.position.multiplyScalar(1-a);m.hips.rotation.y*=1-a;m.hips.rotation.z*=1-a;
  }
  // take-off: the head dips first, the shoulders drop and are thrown up after it; a small squash, a small stretch
  const tk=m.tk;if(tk<.6){const k=m.tkK,d=hump(tk,0,.09,.13,.34),up=hump(tk,.09,.2,.34,.56);P.head.rotation.x+=(15*d-5*up)*D*k;m.upper.rotation.x+=(5*d-2*up)*D*k;for(const g of [P.armL,P.armR])shift(g,0,-.7*hump(tk,0,.07,.09,.17)+.9*up,0)}
  // landing (m.lt: seconds since, m.ll: how hard, 1 = a jump on the spot): the knees give and carry the body up again, the trunk bows a little, the head looks down after
  // the body, and the arms, out for balance, swing forward last. Walking on, only the knees and the head tell
  const lt=m.lt,ll=m.ll||0;
  if(lt<.8&&ll>0){const w=1-.45*move,h=hump(lt,0,.1,.22,.48),drop=Math.min(seg*1.1,2.9*PX*ll*w*h),bend=Math.acos(1-drop/(2*seg)),out=hump(lt,0,.09,.13,.3)*ll*w,fw=hump(lt,.13,.29,.42,.72)*ll*w;m.hips.position.y-=drop;
    for(const g of [P.legL,P.legR]){g.rotation.x-=bend;g.lower.rotation.x+=2*bend}
    m.upper.rotation.x+=9*D*ll*w*hump(lt,.02,.15,.33,.6);P.head.rotation.x+=(-5*hump(lt,0,.08,.1,.2)+13*hump(lt,.13,.27,.38,.62)*(.6+.4*w))*D*Math.min(1.3,ll)-bend*.15;shift(P.head,0,-.6*h*ll,0);
    for(const [g,sd] of [[P.armL,1],[P.armR,-1]]){g.rotation.z+=sd*(11*out-3*fw)*D;g.rotation.x-=15*D*fw;shift(g,0,-.6*h*ll,.5*fw)}}
  // coming to a halt: the body goes on for a moment, the head after it, both swing back past the middle and settle
  const st=m.st,sk=(m.stK||0)*(b.ground?1:0);
  if(st<1&&sk>.02){m.upper.rotation.x+=(8*hump(st,0,.14,.18,.4)-2.2*hump(st,.3,.42,.46,.7))*D*sk;P.head.rotation.x+=(-3*hump(st,0,.06,.08,.18)+10*hump(st,.12,.27,.32,.5)-3*hump(st,.42,.54,.58,.8))*D*sk;m.hips.position.y-=.5*PX*hump(st,0,.1,.14,.3)*sk;
    for(const g of [P.armL,P.armR])g.rotation.x+=(10*hump(st,0,.1,.12,.24)-15*hump(st,.14,.29,.33,.52)+4*hump(st,.44,.58,.62,.85))*D*sk}
  const q1=hump(tk,0,.04,.05,.13)*(m.tkK||0),q2=hump(tk,.07,.16,.2,.36)*(m.tkK||0),q3=hump(lt,0,.07,.1,.26)*Math.min(1.2,ll);m.root.scale.set(1+.03*q1-.018*q2+.02*q3,1-.05*q1+.035*q2-.04*q3,1+.03*q1-.018*q2+.02*q3);
  m.hips.rotation.z+=m.bank;m.upper.rotation.z-=m.bank*.35;                                                      // leans into turns
}
// ---- Layer 2: held item + use swing on the right arm
function itemLayer(m){
  const P=m.P,hold=m.armPose;
  if(Math.abs(hold)>.01){const x=P.armR.rotation.x,l=P.armR.lower.rotation.x;P.armR.rotation.x=lerp(x,hold+x*.45,.9);P.armR.lower.rotation.x=lerp(l,-.38+l*.35,.9);P.armR.rotation.z-=.05}   // carried: the arm still swings, only less
  // use (s: seconds since; .52 long, the next one may come after .4): a short pull back, the head dips, the arm whips forward with its shoulder and the trunk behind it,
  // stays there for a moment, and comes home a little too far
  if(m.swing>0){const s=(1-m.swing)*.52,w=hump(s,0,.06,.07,.15),h=hump(s,.07,.15,.22,.44),o=hump(s,.36,.43,.45,.52),t=hump(s,.06,.18,.25,.48);
    P.armR.rotation.x=lerp(lerp(P.armR.rotation.x,-2.1,w),-1.05,h)+.1*o;P.armR.lower.rotation.x=lerp(lerp(P.armR.lower.rotation.x,-1.2,w),-.14,h)-.12*o;P.armR.rotation.z+=.16*h-.1*w;shift(P.armR,.3*h,.5*w-.3*h,1.9*h-.7*w);
    m.upper.rotation.y+=.3*t-.17*w;m.upper.rotation.x+=.13*t-.04*w;P.head.rotation.x+=.15*hump(s,.02,.13,.17,.36)-.05*w-.08*t;P.head.rotation.y-=.23*t-.12*w;P.armL.rotation.x+=.28*t;P.armL.lower.rotation.x-=.25*t;shift(P.armL,0,0,-.7*t)}
}
// Head follows where the camera looks (third person), fading out when looking back at the player.
function headLook(m,t,v){
  const rel=wrap(v.yaw+Math.PI-t.yaw),k=1-smooth(1.2,1.9,Math.abs(rel));
  m.P.head.rotation.y+=Math.max(-1,Math.min(1,rel))*.8*k;m.P.head.rotation.x+=-v.pitch*.5*k;
}
// ---- Layer 3: crouching (double tap on the stick: input.js sets b.crouch). Only a look so far: knees bent, back low, small steps.
function crouchPose(m,k){
  const P=m.P,s=m.dims.size/12,L=(o,a,to)=>{o[a]=lerp(o[a],to,k)};
  for(const [leg,th,kn] of [[P.legL,-1.15,1.75],[P.legR,-.7,1.65]]){leg.rotation.x=lerp(leg.rotation.x,th+leg.rotation.x*.55,k);L(leg.lower.rotation,'x',kn);}
  m.hips.position.y-=.25*s*k;m.hips.position.z-=.05*k;m.upper.rotation.x+=.5*k;P.head.rotation.x-=.42*k;
  P.armL.rotation.x-=.45*k;P.armR.rotation.x-=.3*k;P.armL.lower.rotation.x-=.5*k;P.armR.lower.rotation.x-=.3*k;
}
// ---- Last layer: flow. Movements come out as they were made. Only when a pose is replaced by another one from one frame to the next (a gesture that is broken
// off, an item taken out) the difference is remembered and melts away: quickly at first, gone after a third of a second. (Filtering every frame, as before,
// took a third off every quick movement.) A very short lag stays, so that hands trail a hair behind the shoulders. Not over sword moves: m.noFlow.
const MELT=.34;
const DV=new THREE.Vector3(),QT=new THREE.Quaternion();
/** the same for the turn of an upper arm, which may point anywhere: worked out with turns instead of angles */
function armFlow(a,dt,skip,lim){
  let s=a.userData.flow;const q=a.quaternion;if(!Number.isFinite(q.x+q.y+q.z+q.w)){a.rotation.set(0,0,0)}
  if(!s||skip){if(!s)s=a.userData.flow={out:new THREE.Quaternion(),was:new THREE.Quaternion(),v:new THREE.Vector3(),off:new THREE.Vector3(),t:1,know:false};s.out.copy(q);s.was.copy(q);s.t=1;s.know=false;s.v.set(0,0,0);return}
  const d=turnOf(q,s.was,DV),n=d.length();if(s.know===false)s.v.set(0,0,0);d.sub(s.v);
  if(d.length()>(s.know?lim:3*lim)&&n>lim){s.off.multiplyScalar(s.t<1?(1-s.t)**3:0).sub(d);s.t=0;s.know=false}else{s.v.add(d);s.know=true}
  s.was.copy(q);QT.copy(q);if(s.t<1){s.t=Math.min(1,s.t+dt/MELT);turnBy(QT,s.off,(1-s.t)**3)}
  s.out.slerp(QT,1-Math.exp(-dt*55));q.copy(s.out);
}
function flow(m,dt){
  const P=m.P,F=m.fl||(m.fl=[]),skip=m.noFlow||dt<=0,lim=.07+480*dt*dt;let n=0;
  // F[id] = [target last frame, its change then, what is left of an old pose, age of that, output]
  const f=(o,k,rate,angle=true)=>{let v=o[k],q=F[n++];if(!Number.isFinite(v))v=o[k]=q?q[0]:0;   // a pose that is not a number must not stay
    if(!q||skip){F[n-1]=[v,NaN,0,1,v];return}const w=angle?wrap:x=>x,d=w(v-q[0]),L=angle?lim:lim*.35;
    const was=q[1]===q[1]?q[1]:0;if(Math.abs(d-was)>(was===q[1]?L:3*L)&&Math.abs(d)>L){const left=q[3]<1?q[2]*(1-q[3])**3:0;q[2]=left-w(d-was);q[3]=0;q[1]=NaN}else q[1]=d;   // (NaN: the speed after it is not known yet, only a much bigger step is another jump)
    q[0]=v;
    let y=v;if(q[3]<1){q[3]=Math.min(1,q[3]+dt/MELT);y=v+q[2]*(1-q[3])**3}q[4]+=w(y-q[4])*(1-Math.exp(-dt*rate));o[k]=q[4]};
  for(const a of [P.armR,P.armL]){armFlow(a,dt,skip,lim);f(a.lower.rotation,'x',42);f(a.lower.rotation,'z',42)}
  for(const l of [P.legR,P.legL]){f(l.rotation,'x',90);f(l.rotation,'z',80);f(l.lower.rotation,'x',90)}
  const u=m.upper.rotation,h=P.head.rotation,q=m.hips;f(u,'x',60);f(u,'y',55);f(u,'z',55);f(h,'x',48);f(h,'y',34);f(h,'z',44);f(q.rotation,'y',50);f(q.rotation,'z',50);f(q.position,'x',50,false);f(q.position,'y',90,false);f(q.position,'z',60,false);
}
const UP=new THREE.Vector3(),QQ=new THREE.Quaternion();
/** the held thing leaves the hand: tossed up (m.toss, blocks) while it turns over, or spun round the finger (m.twirl; the sword's: game/combat/poses.js) */
function play(m){
  const it=m.item;if(!it)return;const u=it.userData,sword=m.heldKind==='sword',on=m.toss>0||!sword&&m.twirl;if(!on&&!u.away)return;
  if(!u.away){u.p0=it.position.clone();u.r0=it.rotation.clone()}it.position.copy(u.p0);it.rotation.copy(u.r0);u.away=on;if(!on)return;
  if(m.toss>0){m.hand.getWorldQuaternion(QQ).invert();UP.set(0,m.toss,0).applyQuaternion(QQ);m.hand.getWorldScale(SCL);it.position.add(UP.divide(SCL));it.rotation.x+=(m.tossT-.35)*7.4;it.rotation.z+=(m.tossT-.35)*3.7}else it.rotation.x+=m.twirl;
}
const SCL=new THREE.Vector3();
export default {
  name: 'character', order: 70, deps: ['ecs', 'events', 'player', 'hotbar', 'itemViews', 'system:emote', 'system:climb', 'renderer', 'carry'],
  create({ ecs, events, player, hotbar, itemViews, 'system:emote': emotes, 'system:climb': climb, renderer, carry }) {
    const band = { x: 0, y: 0, z: 0, top: 0 };   // a belt under the feet: legs move by the speed over the ground they stand on
    const c = ecs.c, climbPose = climb.climbPose, poses = [];
    events.on('use', () => { const m = c.model.get(player); if (m) m.swing = 1; });
    function equip() {
      const m = c.model.get(player), it = hotbar.current();
      if (m.item) { m.hand.remove(m.item); m.item = null; }
      m.heldKind = it.kind === 'block' ? 'block' : it.name; const held = itemViews.held(it); if (held) { m.item = held; m.hand.add(held); }
      m.pose = it.pose ?? (held ? -.55 : 0);
      if (held && held.userData.setLevel) held.userData.setLevel((c.inventory.get(player).bucket || 0) / 30);   // bucket holds 240 units = 8 eighths
    }
    events.on('tool', equip);
    events.on('atlas', equip);
    events.on('replica:inventory', e => { if (e === player) equip(); });
    return {
      equip,
      addPose(fn) { poses.push(fn); },
      update(dt) {
        for (const [e, m] of c.model) {
    const t=c.transform.get(e),b=c.body.get(e),v=c.view.get(e),on=b.ground&&!b.wet&&carry.under(t.pos.x,t.pos.y,t.pos.z,band),wx=b.vx-(on?band.x:0),wz=b.vz-(on?band.z:0),sp=Math.hypot(wx,wz)+(m.wx=wx,m.wz=wz,0),k=Math.min(1,dt*12);
    const em=c.emote.get(e),cl=c.climb.get(e),turn=(to,r)=>{t.yaw+=wrap(to-t.yaw)*Math.min(1,dt*r)};
    if(cl)turn(cl.yaw,12);else if(b.face!=null&&!em)turn(b.face,26);else if(!em&&v&&v.first&&v.cur<.8)turn(v.yaw+Math.PI,18);else if(!em&&sp>.1)turn(Math.atan2(wx,wz),lerp(14,8,smooth(2,5,sp)));   // emotes keep the facing
    const yawRate=wrap(t.yaw-m.lastYaw)/Math.max(dt,1e-3);m.lastYaw=t.yaw;
    m.yawNow=t.yaw;m.turnRate=yawRate;if(!m.dead)m.spin=0;m.toss=0;m.time+=dt;m.sp+=(sp-m.sp)*Math.min(1,dt*10);
    const grounded=b.ground||b.wet||!!cl;
    if(grounded&&!m.wasGround&&m.fallV<-2.5){m.land=Math.min(1,(-m.fallV-4)/8+.35);if(!b.wet&&!cl){m.lt=0;m.ll=Math.min(1.35,.25+Math.max(0,-m.fallV-2.5)*.13)}}
    if(!grounded&&m.wasGround&&b.vy>2){m.tk=0;m.tkK=b.fly?0:1}m.tk=(m.tk??9)+dt;m.lt=(m.lt??9)+dt;if(!grounded)m.lt=9;
    m.spPk=Math.max(m.sp,(m.spPk||0)-dt*5);if(sp<.35&&m.sp0>=.35){m.st=0;m.stK=smooth(.8,4.4,m.spPk)}m.st=(m.st??9)+dt;if(sp>.5)m.st=9;m.sp0=sp;
    m.wasGround=grounded;m.fallV=b.vy;
    m.air+=((grounded?0:1)-m.air)*Math.min(1,dt*(grounded?16:6));m.land=Math.max(0,m.land-dt*3.2);
    m.bank+=(Math.max(-.24,Math.min(.24,-yawRate*.05*smooth(1,5,m.sp)))-m.bank)*Math.min(1,dt*6);
    m.swing=Math.max(0,m.swing-dt/.52);m.armPose+=(m.pose-m.armPose)*k;
    for(const a of [m.P.armL,m.P.armR,m.P.armL.lower,m.P.armR.lower,m.P.legL,m.P.legR,m.P.legL.lower,m.P.legR.lower])a.rotation.z=a.rotation.y=0;
    m.hips.position.set(0,0,0);m.hips.rotation.set(0,0,0);for(const g of [m.P.legL,m.P.legR,m.P.armL,m.P.armR,m.P.head])g.position.copy(g.userData.p0||(g.userData.p0=g.position.clone()));
    locomotion(m,b,dt);itemLayer(m);
    m.crouch=(m.crouch||0)+((b.crouch&&grounded&&!b.wet&&!cl&&!em?1:0)-(m.crouch||0))*Math.min(1,dt*14);if(m.crouch>.01)crouchPose(m,m.crouch);
    if(!em&&!cl&&v)headLook(m,t,v);
    m.hand.visible=!cl&&!(em&&em.id!==SIT);
    if(cl){m.hips.position.y=0;m.hips.rotation.z=0;m.root.scale.set(1,1,1);for(const g of [m.P.legL,m.P.legR])g.position.y=g.userData.y;m.upper.rotation.set(0,0,0);m.P.head.rotation.set(0,0,0);
      for(const a of [m.P.armL,m.P.armR,m.P.legL,m.P.legR])a.rotation.z=0;climbPose(m,cl)}
    else if(em)emotes.list[em.id].pose(m,em.t,em.dur);
    for(const f of poses)f(e,m,t,b,dt);
    settle(m);flow(m,dt);if(!cl&&!b.cling)clear(m);
    if(m.shiver){const j=Math.sin(m.time*46)*.035;m.upper.rotation.z+=j;m.P.head.rotation.z-=j*1.4;m.P.armL.rotation.x=lerp(m.P.armL.rotation.x,-.7,.7);m.P.armR.rotation.x=lerp(m.P.armR.rotation.x,-.7,.7);m.P.armL.rotation.z=-.25+j;m.P.armR.rotation.z=.25-j}   // cold: hugging itself
    for(const k of ['armL','armR','legL','legR'])updateJoint(m.P[k]);play(m);
    m.root.position.copy(t.pos);m.root.position.y+=t.stepOffset||0;m.root.rotation.y=t.yaw+(m.spin||0);m.root.visible=v?v.cur>.8:true;
        }
        renderer.bump();
      },
    };
  },
};
