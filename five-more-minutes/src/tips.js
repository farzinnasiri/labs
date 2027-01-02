// The only words outside the phone: what to press, for a few seconds, the first time you need it.
const K = (k, c = '') => `<kbd class="${c}">${k}</kbd>`, WASD = `<span class="pad">${K('W', 'w')}${K('A')}${K('S')}${K('D')}</span>`;
const TEXT = {
  start: ['<b>Press any key</b>', '<b>Tap the phone</b>'],
  snake: [`${WASD}<i></i>${K('Space')}<b>Exit</b>`, '<b>Tap left or right to turn</b><i></i><b>Two fingers to exit</b>'],
  bricks: [`${K('A')}${K('D')}<b>or mouse</b><i></i>${K('Space')}<b>Exit</b>`, '<b>Drag to move</b><i></i><b>Two fingers to exit</b>'],
  back: [`${K('Space')}<b>Back in</b>`, '<b>Tap the screen to go back in</b>'],
  call: [`${K('C', 'no')}<b>Decline</b><i></i>${K('Enter', 'yes')}<b>Answer</b>`, '<b>Press the red key or the green one</b>'],
};
let el, timer;
export function tip(name, touch, secs = 5) { el ??= document.querySelector('#tip'); clearTimeout(timer); if (!name) return el.classList.remove('on'); el.innerHTML = TEXT[name][touch ? 1 : 0]; el.classList.toggle('up', name === 'snake' || name === 'bricks'); el.classList.add('on'); timer = setTimeout(() => el.classList.remove('on'), secs * 1000); }
