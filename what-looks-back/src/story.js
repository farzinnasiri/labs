// Everything the mirror says, and what each answer changes in the glass.
export const INSCRIPTION = 'WHAT YOU MOST DESIRE LOOKS BACK';
export const ASK = {
  see: { q: ['It cannot see', 'your face.'], a: [['hood', 'Lower my hood'], ['camera', 'Use my camera'], ['stay', 'Stay hooded']] },
  me: { q: ['Is this you?'], a: [['yes', 'Yes'], ['other', 'Someone else']] },
  place: { q: ['The night is over.', 'Where are you?'], need: 'place', a: [['umhlanga', 'By|the sea'], ['spruit', 'In a|meadow'], ['stierberg', 'In fresh|snow'], ['kiara', 'High in|the hills']] },
  who: { q: ['There is a knock.', 'Who do you hope it is?'], need: 'who', a: [['love', 'Someone|I love'], ['miss', 'Someone|I miss'], ['all', 'All|my people'], ['none', 'No one.|I was leaving.']] },
  them: { q: ['Is this them?'], a: [['yes', 'Yes'], ['other', 'Someone else']] },
  thing: { q: ['One of these', 'has your name on it.'], need: 'thing', a: [['cup', 'A golden|cup'], ['key', 'The key to|a house'], ['ship', 'A ticket for|a ship']] },
  out: { q: ['It is all there,', 'in the dark.'], a: [['blow', 'Put out my lantern']] },
  after: { q: ['A mirror can', 'only show it.'], a: [['again', 'Ask it again']] },
};
const PLACE = { umhlanga: 'Morning by the sea.', spruit: 'Morning in the meadow.', stierberg: 'Morning on fresh snow.', kiara: 'Morning in the hills.' };
const WHO = { love: 'The one you love, beside you.', all: 'All of them, together.', miss: 'The one you miss, here again.', none: 'No one to answer to.' };
export function tell({ place, who, thing }) {
  const last = thing === 'cup' ? (who === 'none' ? 'The thing you worked for, in your hand.' : 'And everyone saw what you did.') : thing === 'key' ? (who === 'none' ? 'A house of your own, with the lights on.' : 'And a house with the lights on.') : who === 'none' ? 'A ship, and the whole world.' : 'And a ship that waited for you.';
  return [PLACE[place], WHO[who], last];
}
export const LOVE = ['woman', 'man', 'friend'], MISS = ['oldwoman', 'oldman', 'woman', 'man', 'girl', 'boy', 'friend'], ALL = ['oldman', 'woman', 'girl', 'friend'];
