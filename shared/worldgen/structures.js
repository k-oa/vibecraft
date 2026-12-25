// Structures (landmarks) placed by the generator. Worldgen v2 keeps only the goblin camp (shared/worldgen/goblincamp.js);
// y = 0 is the ground block, y = 1 stands on it; radius at most 16. down: true = the lowest pieces reach down to the ground on a slope.
import { goblin_camp } from './goblincamp.js';
import { mermaid_rock } from './mermaidrock.js';

export const STRUCTURES = { goblin_camp, mermaid_rock };
