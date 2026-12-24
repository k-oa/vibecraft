// Colours of the debug view "Colour the land by" (field.worker.js paints them, the ⚙ menu shows them as a legend).
export const FIELDS = ['Off', 'Temperature', 'Humidity', 'Continentalness', 'Erosion', 'Weirdness', 'Height', 'Biome', 'Mountains'];
export const FIELD_RAMPS = {
  temperature: [[40, 60, 200], [60, 170, 230], [90, 200, 120], [240, 220, 70], [235, 90, 40]],   // cold .. hot
  humidity: [[170, 120, 60], [220, 200, 110], [110, 190, 90], [40, 140, 150]],                    // dry .. wet
  continent: [[10, 20, 90], [30, 70, 180], [90, 160, 230], [235, 220, 140], [110, 190, 90], [30, 110, 50]],   // deep sea .. coast .. far inland
  erosion: [[120, 30, 120], [220, 70, 60], [245, 170, 60], [250, 245, 200]],                       // low (rugged) .. high (flat)
  weirdness: [[120, 60, 180], [200, 200, 200], [60, 170, 90]],
  height: [[90, 160, 80], [200, 190, 120], [150, 130, 110], [245, 245, 250]],
  depth: [[90, 170, 230], [20, 40, 130]],
  mountains: [[60, 60, 70], [160, 120, 90], [250, 250, 250]],
};
/** what the ends of each ramp mean (legend) */
export const FIELD_ENDS = { 1: ['cold', 'hot'], 2: ['dry', 'wet'], 3: ['deep sea', 'far inland'], 4: ['rugged', 'flat'], 5: ['low', 'high'], 6: ['sea', 'peaks'], 8: ['none', 'all'] };
export const FIELD_RAMP_OF = { 1: 'temperature', 2: 'humidity', 3: 'continent', 4: 'erosion', 5: 'weirdness', 6: 'height', 8: 'mountains' };
/** a distinct colour per biome index (golden-angle hues) */
export function biomeColour(i) {
  const h = (i * .618034 + .1) % 1, s = .65, v = .9, k = n => { const q = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(q, 4 - q, 1)); };
  return [k(5) * 255, k(3) * 255, k(1) * 255];
}
