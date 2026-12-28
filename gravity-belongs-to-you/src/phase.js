// What a given amount of held energy E (seconds of holding at normal strength) does to the world.
import { smooth } from './math.js';
export const BAKE = 11.2, COLLAPSE = 14.45, OPEN = 15, END = 27.4;
const bump = (x, a, b, c, d) => smooth(a, b, x) * (1 - smooth(c, d, x));
export const phase = E => { const cr = smooth(COLLAPSE, OPEN, E); return { heat: smooth(9, 14.2, E) * (1 - smooth(OPEN, 15.6, E)), crush: cr * cr, col: smooth(15, 16.6, E), hole: .15 * smooth(15, 15.12, E) + .17 * smooth(15.2, 18, E), disk: smooth(15, 16.3, E), void: smooth(7.6, 10.4, E), wide: smooth(4.6, 8.8, E), far: smooth(8.4, 12, E), ring: 1 - .24 * cr * cr * (1 - smooth(OPEN, 15.12, E)) + .22 * bump(E, OPEN, 15.14, 15.2, 16), grain: smooth(9, 12.4, E), swell: 1 + .30 * smooth(10.6, 13, E) }; };
// time itself hesitates at the moment of collapse, and energy builds a little faster once the floor has started to go
export const dilate = E => 1 - .74 * bump(E, 14.4, 14.62, 15.02, 15.35);
export const hurry = E => 1 + .42 * smooth(4, 6, E);
// things worth recognising, in the order in which the hole takes them. The duck goes last, and it alone crosses in front of the hole. [name, orbit, height, enlargement, crosses]
export const HEROES = [['ottoman', 2.9, .10, 1], ['coffeetable', 2.75, .22, 1], ['sofa', 2.6, .26, 1], ['greenchair', 2.35, .34, 1], ['painting1', 2.1, .24, 1], ['candelabra', 1.9, .44, 1.3], ['bust', 2.3, .34, 1.25], ['tv', 1.9, .22, 1.1], ['cup', 2.1, .42, 2.3], ['plant', 2.5, .30, 1], ['ukulele', 1.95, .34, 1.6], ['football', 2.35, .40, 1.5], ['armchair', 2.45, .30, 1], ['chandelier', 2.15, .44, 1], ['teapot', 2.1, .34, 2], ['clock', 2.45, .30, 1], ['duck', 1.42, .40, 2.6, 1]];
export const fallsAt = k => 16.5 + k * .56;
