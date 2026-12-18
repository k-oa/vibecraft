// Terrain shader (Project 1) for the packed vertex format of render/workers/lib/buffers.js:
// one Int16x4 attribute pk = (x*8, y*8, z*8, tile | axis<<9 | positive<<11). UV = position projected on the face plane,
// face shade = Project 2's per-face light (top 1, sides .9/.8/.7/.65, bottom .5). Distance texture smoothing and fog from
// Project 1, fog colour = Project 2's sky. The transparent variant (water, glass) is the same shader with alpha.
import { THREE } from '../../lib/three.js';

export const SKY = 0x8cc8ee;
const sky = new THREE.Color(SKY);
const vertexShader = `in vec4 pk;out vec2 v;flat out float l;out mediump float s;out float d;
void main(){int w=int(pk.w),ax=(w>>9)&3;bool pos=(w&2048)!=0;l=float(w&511);vec3 P=pk.xyz*.125;
v=ax==0?P.zy:ax==1?P.zx:P.xy;
s=ax==1?(pos?1.:.5):ax==0?(pos?.8:.7):(pos?.9:.65);
vec4 p=modelViewMatrix*vec4(P,1.);d=length(p.xyz);gl_Position=projectionMatrix*p;}`;
const fragmentShader = `precision highp sampler2DArray;uniform sampler2DArray t;uniform mediump float k;uniform mediump float alpha;uniform vec3 fogCol;
in vec2 v;flat in float l;in mediump float s;in float d;out vec4 o;
void main(){mediump float m=smoothstep(150.,600.,d)*k;vec3 tc=vec3(v,l);mediump vec3 c;
if(m<=0.)c=texture(t,tc).rgb;else if(m>=1.)c=textureLod(t,tc,4.).rgb;else c=mix(texture(t,tc).rgb,textureLod(t,tc,4.).rgb,m);
c*=mix(s,.85,smoothstep(300.,1500.,d)*k);o=vec4(mix(c,fogCol,smoothstep(3000.,5200.,d)),alpha);}`;

export function createTerrainMaterials(arrayTex) {
  const make = (alpha, transparent) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader, fragmentShader, transparent, depthWrite: !transparent,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide,
    // liquids: a block face in the same plane as a liquid face must win (blocks standing in water)
    polygonOffset: transparent, polygonOffsetFactor: transparent ? 1 : 0, polygonOffsetUnits: transparent ? 2 : 0,
    uniforms: { t: { value: arrayTex }, k: { value: 1 }, alpha: { value: alpha }, fogCol: { value: new THREE.Vector3(sky.r, sky.g, sky.b) } },
  });
  return { opaque: make(1, false), transparent: make(.65, true) };
}
