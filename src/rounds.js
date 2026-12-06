import catalogue from './catalogue.json';
import { getPictureTargets } from './phonics.js';

const anywhere = new Set(['ai', 'ar', 'ear', 'ee', 'igh', 'ng', 'oa', 'oi', 'oo', 'or', 'ow', 'ur', 'x']);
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
const confusableSounds = { s: 'sh', sh: 's', ch: 'sh', p: 'b', b: 'p' };

const pictures = Object.entries(catalogue).flatMap(([sound, words]) => words.map((word) => ({
  sound, word, name: word.replaceAll('_', ' '), targets: getPictureTargets(word),
})));
const picture = (sound, word) => pictures.find((item) => item.sound === sound && item.word === word);
const safeShortWords = [
  ['b', 'bat'], ['b', 'bus'], ['c', 'cat'], ['c', 'cup'], ['d', 'dog'],
  ['d', 'duck'], ['e', 'egg'], ['f', 'fish'], ['h', 'hat'], ['m', 'map'],
  ['m', 'milk_carton'], ['p', 'pig'], ['sh', 'ship'], ['s', 'socks'], ['s', 'sun'],
].map(([sound, word]) => picture(sound, word));
const coreDistractors = pictures.filter(({ sound, targets }) => !anywhere.has(sound) && sound !== 'q' && targets.has(sound));

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const next = Math.floor(Math.random() * (index + 1));
    [result[index], result[next]] = [result[next], result[index]];
  }
  return result;
}

export function pictureMatches(sound, picture) {
  return picture.targets.has(sound);
}

function newChoices(sound) {
  const matches = pictures.filter((item) => pictureMatches(sound, item));
  const primary = matches.filter((item) => item.sound === sound);
  const correct = shuffle(primary.length ? primary : matches)[0];
  const distractors = anywhere.has(sound) ? safeShortWords : coreDistractors;
  const excluded = companionSounds[sound] ?? [];
  const eligible = distractors.filter((item) => !pictureMatches(sound, item) &&
    !excluded.some((other) => item.targets.has(other)) && !(sound === 'x' && item.word === 'socks'));

  const selected = new Map([[correct.word, correct]]);
  const confusable = confusableSounds[sound];
  if (confusable && Math.random() < 0.35) {
    const close = shuffle(eligible.filter((item) => item.sound === confusable))[0];
    if (close) selected.set(close.word, close);
  }
  // Fill with non-matches first. If the catalogue is too small, another valid answer is fair.
  for (const item of [...shuffle(eligible), ...shuffle(matches)]) {
    if (selected.size === 3) break;
    if (!selected.has(item.word)) selected.set(item.word, item);
  }
  return shuffle(selected.values());
}

export function createRoundSource(selectedSounds) {
  let played = 0;
  let upcoming = shuffle(selectedSounds);
  if (upcoming.includes('m')) upcoming = [...upcoming.filter((sound) => sound !== 'm'), 'm'];
  let lastSound;

  return function nextRound() {
    if (!upcoming.length) {
      upcoming = shuffle(selectedSounds);
      if (upcoming.length > 1 && upcoming.at(-1) === lastSound) upcoming.unshift(upcoming.pop());
    }
    const sound = upcoming.pop();
    lastSound = sound;
    const choices = played === 0 && sound === 'm' ? [
      picture('e', 'egg'), picture('m', 'milk_carton'), picture('sh', 'ship'),
    ] : newChoices(sound);
    const widths = [108, 108, 122, 108, 94, 108, 126, 108, 96];
    return { sound, grapheme: sound === 'q' ? 'qu' : sound, width: widths[played++ % widths.length], choices };
  };
}
