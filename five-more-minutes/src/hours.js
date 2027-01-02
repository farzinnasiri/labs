// The three hours of the evening. Sun directions point towards the sun, in room space.
// amb and desk are the average light from above and below, measured from the pictures. Leave them out and the page measures and logs them.
export const PHONE_CROP = [0.35995, 0.09979, 0.239, 0.59602];   // where the phone's own picture sits in the close-up, as tools/room.py prints it
export const HOURS = [
  { name: 'day', clock: '16:52', sun: [.47, .66, -.60], sunC: [14.3, 12.3, 9.4], amb: [.111, .125, .134], desk: [.510, .206, .091], back: .34, exposure: 1 },
  { name: 'dusk', clock: '19:36', sun: [.32, .46, -.80], sunC: [17.2, 7.8, 2.8], amb: [.108, .058, .057], desk: [.370, .100, .033], back: .62, exposure: 1 },
  { name: 'night', clock: '21:08', sun: [.50, .52, -.69], sunC: [3.3, 2.05, .92], amb: [.014, .009, .016], desk: [.072, .023, .011], lamp: 1, back: .9, exposure: 1 },
];
