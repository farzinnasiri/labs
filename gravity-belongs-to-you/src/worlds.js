// The rooms one can come back to. The same furniture, another light, another colour, and the duck somewhere else.
const G = { wall: [.043, .108, .083], join: [.030, .075, .058], curt: [.17, .011, .016], rug: [1, 1, 1], sun: [1, 1, 1], day: [1, 1, 1], sky: [1, 1, 1], star: 0, fire: 1, lamp: 1, age: 0, snow: 0, mirror: 0, ducks: 0, duck: null };
export const WORLDS = [
  { ...G, name: 'home' },
  { ...G, name: 'night', wall: [.020, .040, .120], join: [.015, .028, .080], curt: [.23, .125, .026], rug: [.7, .85, 1.5], sun: [.085, .20, .62], day: [.075, .12, .27], sky: [.02, .03, .07], star: 1, fire: 1.7, lamp: 1.5, duck: [0, -2.62, 0] },
  { ...G, name: 'mirror', wall: [.150, .020, .018], join: [.082, .015, .012], curt: [.020, .085, .070], rug: [.75, 1.15, 1.2], sun: [1.15, .66, .30], day: [1.05, .74, .52], sky: [1.2, .72, .42], mirror: 1, duck: [-1.6, -.62, 80] },
  { ...G, name: 'overgrown', wall: [.135, .125, .098], join: [.105, .092, .070], curt: [.10, .060, .034], rug: [.66, .66, .56], sun: [1.02, 1.12, .90], day: [.92, 1.02, .84], sky: [.80, 1.0, .66], fire: 0, lamp: 0, age: 1, duck: [1.70, -1.22, -62] },
  { ...G, name: 'winter', wall: [.30, .37, .42], join: [.40, .42, .42], curt: [.045, .075, .17], rug: [.55, .8, 1.7], sun: [.62, .92, 1.75], day: [1.0, 1.22, 1.6], sky: [1.0, 1.12, 1.3], fire: 1.15, snow: 1, duck: [.30, -.66, 10] },
  { ...G, name: 'ducks', wall: [.46, .27, .028], join: [.30, .165, .018], curt: [.33, .085, .012], rug: [1.5, 1.05, .35], sun: [1.05, 1, .9], day: [1.1, 1, .8], ducks: 1, duck: [.42, .52, 24] },
];
