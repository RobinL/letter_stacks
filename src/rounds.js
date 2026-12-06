import catalogue from './catalogue.json';

const early = ['m', 's', 'a', 't', 'p', 'i', 'n', 'sh', 'd', 'e', 'ch', 'c'];
const anywhere = new Set(['ai', 'ar', 'ear', 'ee', 'igh', 'ng', 'oa', 'oi', 'oo', 'or', 'ow', 'ur', 'x']);

// The source catalogue also contains spelling examples with a different sound.
const omit = {
  a: ['aardvark', 'accordion', 'acorn'],
  e: ['eagle', 'ear', 'earth', 'easel', 'envelope', 'eraser'],
  o: ['opera', 'orangutan'],
  s: ['sheep'],
  u: ['unidentified_object', 'urchin'],
  x: ['x-ray', 'xylophone'],
};

const companionSounds = {
  c: ['k', 'q', 'x'],
  k: ['c', 'q', 'x'],
  q: ['c', 'k'],
  s: ['z', 'x'],
  z: ['s', 'x'],
  a: ['ar', 'ai'],
  e: ['ear', 'ee'],
  o: ['oa', 'or', 'ow', 'oo'],
};

const pictures = Object.fromEntries(Object.entries(catalogue).map(([sound, words]) => [
  sound,
  words.map((word) => ({ sound, word, name: word.replaceAll('_', ' ') })),
]));

const picture = (sound, word) => pictures[sound].find((item) => item.word === word);
const safeShortWords = [
  ['b', 'bat'], ['b', 'bus'], ['c', 'cat'], ['c', 'cup'], ['d', 'dog'],
  ['d', 'duck'], ['e', 'egg'], ['f', 'fish'], ['h', 'hat'], ['m', 'map'],
  ['m', 'milk_carton'], ['p', 'pig'], ['sh', 'ship'], ['s', 'socks'], ['s', 'sun'],
].map(([sound, word]) => picture(sound, word));
const novel = Object.keys(catalogue).filter((sound) => !early.includes(sound));
const coreDistractors = Object.entries(pictures)
  .filter(([sound]) => !anywhere.has(sound) && sound !== 'q')
  .flatMap(([sound, items]) => items.filter(({ word }) => !omit[sound]?.includes(word)));

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const next = Math.floor(Math.random() * (index + 1));
    [result[index], result[next]] = [result[next], result[index]];
  }
  return result;
}

function correctPictures(sound) {
  if (sound === 'x') return [picture('f', 'fox'), picture('o', 'ox')];
  return pictures[sound].filter(({ word }) => !omit[sound]?.includes(word));
}

export function newChoices(round, previous = []) {
  const seen = new Set(previous.map(({ word }) => word));
  const right = correctPictures(round.sound);
  const correct = shuffle(right.filter(({ word }) => !seen.has(word)))[0] ?? shuffle(right)[0];
  const distractors = round.anywhere ? safeShortWords : coreDistractors;
  const excluded = new Set([round.sound, ...(companionSounds[round.sound] ?? [])]);
  const uniqueWords = new Set(right.map(({ word }) => word));
  const eligible = distractors.filter((item) => (
    !excluded.has(item.sound) && !seen.has(item.word) &&
    !uniqueWords.has(item.word) && !(round.sound === 'x' && item.word === 'socks')
  ));
  const selected = [{ ...correct, correct: true }];
  const confusable = { s: 'sh', sh: 's', ch: 'sh', p: 'b', b: 'p' }[round.sound];
  if (confusable && Math.random() < 0.35) {
    const close = shuffle(eligible.filter((item) => item.sound === confusable))[0];
    if (close) selected.push(close);
  }
  for (const item of shuffle(eligible)) {
    if (selected.length === 3) break;
    if (selected.every(({ word }) => word !== item.word)) selected.push(item);
  }
  return shuffle(selected);
}

export function createRoundSource() {
  let played = 0;
  let nextEarly = shuffle(early.filter((sound) => sound !== 'm'));
  let nextNovel = shuffle(novel);
  let lastSound = '';

  return function nextRound() {
    if (!nextEarly.length) nextEarly = shuffle(early.filter((sound) => sound !== lastSound));
    if (!nextNovel.length) nextNovel = shuffle(novel.filter((sound) => sound !== lastSound));
    const sound = played === 0 ? 'm' : played >= 6 && played % 2 === 0
      ? nextNovel.pop()
      : nextEarly.pop();
    const first = played === 0;
    played += 1;
    lastSound = sound;

    const round = {
      sound,
      grapheme: sound === 'q' ? 'qu' : sound,
      anywhere: anywhere.has(sound),
      width: [108, 108, 122, 108, 94, 108, 126, 108, 96][(played - 1) % 9],
    };
    round.choices = first ? [
      picture('e', 'egg'),
      { ...picture('m', 'milk_carton'), correct: true },
      picture('sh', 'ship'),
    ] : newChoices(round);
    return round;
  };
}
