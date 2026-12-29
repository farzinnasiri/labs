// The three shapes a god can take. '#' is outline, 'o' fill, 'x' sand, '.' nothing. These bitmaps drive the cursor itself,
// the stone monuments and the crowd formations, so what people build is exactly what they saw.
// Drawn for this project in the tradition of 1-bit system pointers.

const ARROW = `
#..........
##.........
#o#........
#oo#.......
#ooo#......
#oooo#.....
#ooooo#....
#oooooo#...
#ooooooo#..
#oooooooo#.
#ooooooooo#
#oooooo####
#ooo#oo#...
#oo##oo#...
#o#..#oo#..
##...#oo#..
#.....#oo#.
......#oo#.
.......##..`;

const HAND = `
.....##........
....#oo#.......
....#oo#.......
....#oo#.......
....#oo#.......
....#oo###.....
....#oo#oo###..
....#oo#oo#oo##
.##.#oo#oo#oo#o#
#oo##oo#oo#oo#o#
#ooo#oooooooooo#
.#oo#oooooooooo#
..#oooooooooooo#
..#oooooooooooo#
...#ooooooooooo#
...#oooooooooo#.
....#ooooooooo#.
....#oooooooo#..
.....#ooooooo#..
.....#########..`;

const GLASS = `
#############
#ooooooooooo#
#############
.#ooooooooo#.
.#ooooooooo#.
.#oxoxoxoxo#.
.#ooxoxoxoo#.
..#ooxoxoo#..
...#ooxoo#...
....#oxo#....
....#oxo#....
...#ooxoo#...
..#oooxooo#..
.#ooooxoooo#.
.#ooooxoooo#.
.#oooxxxooo#.
.#ooxxxxxoo#.
#############
#ooooooooooo#
#############`;

function parse(s) {
  const rows = s.trim().split('\n');
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length, cells = [];
  rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (c !== '.') cells.push({ x, y, ink: c === '#' ? 1 : c === 'x' ? 2 : 0 });
  }));
  return { w, h, cells };
}

export const ICONS = [parse(ARROW), parse(HAND), parse(GLASS)];
export const ICON_NAMES = ['Arrow', 'Hand', 'Hourglass'];
