// Everything about how bodies move. docs/ANIMATION.md is the guide: how it works, how to add a clip, the style.
import './clips/move.js';
import './clips/gestures.js';
import './clips/hands.js';
import './clips/camp.js';
import './clips/mime.js';
import './clips/succubus.js';
import './clips/mermaid.js';
export { CLIPS, LAYERS, partsOf, demoOf } from './clip.js';
export { Animator } from './animator.js';
export { Eye, FPS, fpOf } from './fp.js';
export { humanoid, describe } from './body.js';
/** what the face does t seconds into a clip: a feeling, or '' */
export function feelAt(f, t) { return !f ? '' : typeof f === 'string' ? f : f.reduce((r, x) => t >= x[0] ? x[1] : r, ''); }
