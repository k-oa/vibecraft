// Ledge climb (mantle). Trigger: after a ground jump, press jump again while the MODEL faces a wall whose top is exactly 2 blocks above take-off.
// Component climb{O,fx,fz,yaw,keys,t,dur}. Everything is keyed in a 2D "ledge frame": u = height above the ledge top, f = distance past
// the wall face (negative = in front of the wall). keys = hip position, torso pitch, head pitch, and hand/foot contact points.
// The movement system is skipped while climbing; this system drives the player position (root motion) and climbPose() drives the rig with IK.
// Pose breakdown (after classic ledge-climb references): reach & grab -> catch the weight (dip) -> feet find the wall ->
// walk the feet up while pulling (elbows back) -> chest over the edge, switch from pulling to pressing down -> knee onto the top -> stand up.
import { THREE } from '../../../client/lib/three.js';
import { PX, SEG, solveLimb } from '../../../client/render/models/character.js';
import { wrapAngle as wrap } from '../../../shared/util/math.js';

const HIP=12*PX,SHOULDER=12*PX;   // reference hip height / shoulder distance (12-px body): the climb path is planned with it;
// smaller characters follow the same path (same collision box) with their own limb lengths (model.dims, IK reaches as far as it can)
// Key poses. hip=[u,f], th=torso pitch (+ leans forward), head=pitch (- looks up), hL/hR/fL/fR = hand/foot targets [u,f].
function climbKeys(S0,E,full){
  const shoulder=(h,th)=>[h[0]+SHOULDER*Math.cos(th),h[1]+SHOULDER*Math.sin(th)];
  const armsDown=(h,th)=>{const s=shoulder(h,th);return [s[0]-2*SEG+.02,s[1]+.04]},feetDown=h=>[h[0]-HIP,h[1]];
  const k=(t,hip,th,head,hand,fL,fR)=>({t,hip,th,head,hL:hand,hR:hand,fL,fR});
  // Contacts sit a few cm off the block faces (no z-fighting, no clipping): GRIP = hands curled over the edge from the front,
  // PRESS = palms flat on the top, WALL = soles against the wall face.
  const GRIP=[.05,-.08],PRESS=[.12,.13],WALL=-.15;
  const keys=[k(0,S0,0,0,armsDown(S0,0),feetDown(S0),feetDown(S0))];
  let t=0;
  // reach: hands swing forward and up in an arc (straight arms out in front at shoulder height) before they catch the edge
  {const h=[S0[0]+.06,Math.max(S0[1],-.44)],s=shoulder(h,0);keys.push(k(t+=.12,h,0,-.1,[s[0]+.2,Math.min(s[1]+.45,-.2)],[h[0]-HIP+.02,h[1]+.02],[h[0]-HIP,h[1]-.02]))}
  if(full){                                                           // 2-block wall: hang, walk the feet up, pull
    const hu=Math.min(-1.0,S0[0]-.12),m=(a,b,k)=>a+(b-a)*k;
    const p1=m(hu,-.55,.45);
    keys.push(k(t+=.16,[hu+.1,-.44],-.06,-.18,GRIP,[hu-.6,-.42],[hu-.62,-.46]));          // reach & grab, legs trail
    keys.push(k(t+=.26,[hu-.1,-.46],-.04,-.2,GRIP,[hu-.62,WALL],[hu-.68,WALL]));        // catch the weight, braced: straight legs on the wall
    keys.push(k(t+=.32,[p1,-.46],.06,-.12,GRIP,[p1-.42,WALL],[hu-.66,WALL]));           // left knee comes up, right leg pushes
    keys.push(k(t+=.3,[-.55,-.44],.22,-.05,GRIP,[p1-.44,WALL],[-.95,WALL]));            // right knee comes up, chest reaches the edge
  }else keys.push(k(t+=.12,[S0[0]+.08,Math.max(S0[1],-.44)],.15,-.25,GRIP,[S0[0]-.62,-.32],[S0[0]-.6,-.38]));  // low ledge: grab, legs dangle
  keys.push(k(t+=.32,[.06,-.27],.78,-.42,PRESS,[-.58,-.47],[.09,.15]));   // hips above the edge, lean over, press down, knee up; trailing leg hangs straight, away from the wall
  keys.push(k(t+=.3,[.36,.2],.42,-.28,[.07,.42],[-.28,-.42],[.08,.24]));                // weight onto the knee, hands push off, trailing leg still clear of the edge
  keys.push(k(t+=.32,E,0,0,armsDown(E,0),feetDown(E),feetDown(E)));                   // stand up
  return keys;
}
// Sample keys at time t: body (hip, pitch, head) uses Catmull-Rom for flowing motion; contacts use smoothstep so hands/feet stay planted.
function sampleClimb(keys,t){
  let i=0;while(i<keys.length-2&&t>keys[i+1].t)i++;
  const a=keys[Math.max(0,i-1)],b=keys[i],c=keys[i+1],d=keys[Math.min(keys.length-1,i+2)];
  const s=Math.min(1,Math.max(0,(t-b.t)/(c.t-b.t))),e0=s*s*(3-2*s);
  const cr=(p0,p1,p2,p3)=>.5*(2*p1+(p2-p0)*s+(2*p0-5*p1+4*p2-p3)*s*s+(3*p1-p0-3*p2+p3)*s*s*s);
  const out={th:cr(a.th,b.th,c.th,d.th),head:cr(a.head,b.head,c.head,d.head),hip:[0,1].map(j=>cr(a.hip[j],b.hip[j],c.hip[j],d.hip[j]))};
  const step=Math.min(1,s/.55),es=step*step*(3-2*step);   // feet move in the first half of a segment, then stay planted
  for(const n of ['hL','hR','fL','fR']){
    const p=b[n],q=c[n],e=n[0]=='f'?es:e0;
    if(p[0]<.05&&q[1]>-.05){                         // wall -> top: lift above the edge first, then move over it (never cut the corner)
      const up=Math.min(1,e/.6),ov=Math.max(0,(e-.6)/.4);
      out[n]=[p[0]+(Math.max(q[0],.06)+.08-p[0])*up-.08*ov,p[1]+(q[1]-p[1])*ov];
    }else if(n[0]=='h'&&(p[0]!=q[0]||p[1]!=q[1])){     // moving hand: swing in an arc around the shoulder (no folding through the chest)
      const sh=k2=>[k2.hip[0]+SHOULDER*Math.cos(k2.th),k2.hip[1]+SHOULDER*Math.sin(k2.th)],s0=sh(b),s1=sh(c),sn=sh(out);
      const a0=Math.atan2(p[1]-s0[1],p[0]-s0[0]),a1=Math.atan2(q[1]-s1[1],q[0]-s1[0]),r0=Math.hypot(p[1]-s0[1],p[0]-s0[0]),r1=Math.hypot(q[1]-s1[1],q[0]-s1[0]);
      const a=a0+wrap(a1-a0)*e,r=r0+(r1-r0)*e;
      out[n]=Math.abs(r1-r0)<.15?[sn[0]+r*Math.cos(a),sn[1]+r*Math.sin(a)]:[0,1].map(j=>p[j]+(q[j]-p[j])*e);   // big reach change: straight line (stays off the wall)
    }else out[n]=[0,1].map(j=>p[j]+(q[j]-p[j])*e);
  }
  return out;
}
const ledgeToWorld=(cl,u,f)=>new THREE.Vector3(cl.O.x+cl.fx*f,cl.O.y+u,cl.O.z+cl.fz*f);
// Rig: model root sits at the feet under the hip, so in root space hip = (HIP,0) and a ledge point (u,f) = (u-hipU+HIP, f-hipF).
function climbPose(m,cl){
  const c=cl.pose||sampleClimb(cl.keys,0),P=m.P,th=c.th,L=p=>[p[0]-c.hip[0]+HIP,p[1]-c.hip[1]];
  m.upper.rotation.x=th;P.head.rotation.x=c.head;
  const H=m.dims?m.dims.hip:HIP,SH=m.dims?m.dims.shoulder:SHOULDER;
  const sy=H+SH*Math.cos(th),sz=SH*Math.sin(th),ELBOW=-1,KNEE=1;
  const hl=L(c.hL),hr=L(c.hR),fl=L(c.fL),fr=L(c.fR);
  solveLimb(P.armL,th,sy,sz,hl[0],hl[1],ELBOW);solveLimb(P.armR,th,sy,sz,hr[0],hr[1],ELBOW);
  solveLimb(P.legL,0,H,0,fl[0],fl[1],KNEE);solveLimb(P.legR,0,H,0,fr[0],fr[1],KNEE);
}

export default {
  name: 'climb', order: 19, deps: ['ecs', 'player', 'physics', 'movement'],
  create({ ecs, player, physics, movement }) {
    const c = ecs.c;
    function tryClimb(p){
      const tr=c.transform.get(player);let fx=Math.sin(tr.yaw),fz=Math.cos(tr.yaw);
      if(Math.abs(fx)>Math.abs(fz)){fx=Math.sign(fx);fz=0}else{fz=Math.sign(fz);fx=0}    // snap to the wall's axis
      const q=p.clone();let s=0;
      for(;s<=.5;s+=.05){q.set(p.x+fx*s,p.y,p.z+fz*s);if(movement.hits(q))break}
      if(s>.5)return false;
      const cx=Math.floor(p.x+fx*(s+.32)),cz=Math.floor(p.z+fz*(s+.32)),base=c.body.get(player).baseY;
      for(let y=Math.floor(p.y);y<=Math.floor(p.y)+3;y++){
        if(physics.solidCell(cx,y,cz)||physics.solidCell(cx,y+1,cz)||!physics.solidCell(cx,y-1,cz))continue;
        const face=fx>0?cx:fx<0?cx+1:fz>0?cz:cz+1,O=new THREE.Vector3(fx?face:p.x,y,fz?face:p.z);
        const to=O.clone().add(new THREE.Vector3(fx*.5,0,fz*.5));
        if(y-base>2.05||y-base<1.5||movement.hits(to))return false;   // only 2-block walls (1 block = normal jump / auto-step)
        const f0=fx?(p.x-face)*fx:(p.z-face)*fz;
        const keys=climbKeys([p.y+HIP-y,f0],[HIP,.5],true);
        c.climb.set(player,{O,fx,fz,yaw:Math.atan2(fx,fz),keys,t:0,dur:keys[keys.length-1].t});
        return true;
      }
      return false;
    }
    return {
      tryClimb, climbPose,
      update(dt){
        const cl=c.climb.get(player);if(!cl)return;
        cl.t=Math.min(cl.dur,cl.t+dt);cl.pose=sampleClimb(cl.keys,cl.t);
        const b=c.body.get(player),h=cl.pose.hip;
        c.transform.get(player).pos.copy(ledgeToWorld(cl,h[0]-HIP,h[1]));b.vx=b.vz=b.vy=0;
        if(cl.t>=cl.dur){c.climb.delete(player);b.ground=true}
      },
    };
  },
};
