// The three hours of the evening. Sun directions point towards the sun, in room space.
const f = h => ({ plate: `./${h}-plate.avif`, pano: `./${h}-pano.avif`, bare: `./${h}-bare.avif` });
export const CROP = [.25, 0, .52, .72];
export const HOURS = [
  { ...f('day'), clock: '16:52', sun: [.47, .66, -.60], sunC: [14.3, 12.3, 9.4], back: .34, exposure: 1 },
  { ...f('dusk'), clock: '19:36', sun: [.32, .46, -.80], sunC: [17.2, 7.8, 2.8], back: .62, exposure: 1 },
  { ...f('night'), clock: '21:08', sun: [.50, .52, -.69], sunC: [3.3, 2.05, .92], lamp: 1, back: .9, exposure: 1 },
];
