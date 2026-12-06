import catalogue from './catalogue.json';

// Sound order and additional word matches from Bee Letters' mixed phonics rounds.
export const letters = [
  's', 'a', 't', 'p', 'i', 'n', 'm', 'd', 'g', 'o', 'c', 'k', 'e',
  'u', 'r', 'h', 'b', 'f', 'l', 'j', 'v', 'w', 'x', 'y', 'z', 'q',
];
export const patterns = [
  'ch', 'sh', 'th', 'ng', 'ai', 'ee', 'igh', 'oa', 'oo', 'ar', 'or', 'ur', 'ow', 'oi', 'ear',
];

const additionalWords = {
  ai: ['nail', 'quail', 'rainbow', 'sailboat'],
  ar: ['aardvark', 'car', 'garden', 'guitar', 'jar', 'milk_carton', 'shark', 'star'],
  ch: ['arch', 'armchair', 'beachball', 'orchard', 'ostrich', 'urchin'],
  ee: ['needle', 'queen', 'sheep', 'three'],
  ng: ['earring', 'orangutan'],
  oa: ['coat', 'sailboat'],
  oo: ['igloo', 'kangaroo', 'mushroom', 'zoo', 'zoom'],
  or: ['accordion', 'acorn', 'fork', 'horse', 'scorpion', 'thorn'],
  sh: ['fish', 'goldfish', 'jellyfish', 'mushroom', 'radishes', 'sheep'],
  th: ['earth', 'sloth'],
  x: ['fox', 'ox'],
};

// Some catalogue items spell the grapheme but use a different sound.
const omit = {
  a: ['aardvark', 'accordion', 'acorn'],
  e: ['eagle', 'ear', 'earth', 'easel', 'envelope', 'eraser'],
  o: ['opera', 'orangutan'],
  s: ['sheep'],
  u: ['unidentified_object', 'urchin'],
  x: ['x-ray', 'xylophone'],
};

const groupsByWord = new Map();
for (const source of [catalogue, additionalWords]) {
  for (const [sound, words] of Object.entries(source)) {
    for (const word of words) {
      if (omit[sound]?.includes(word)) continue;
      if (!groupsByWord.has(word)) groupsByWord.set(word, new Set());
      groupsByWord.get(word).add(sound);
    }
  }
}

const singleLetters = new Set(letters);
const silentInitials = new Set(['knight']);

export function getPictureTargets(word) {
  const targets = new Set(groupsByWord.get(word));
  const initial = word[0];
  const hasStartingGroup = [...targets].some((sound) => sound.length > 1 && word.startsWith(sound));
  if (singleLetters.has(initial) && !hasStartingGroup && !silentInitials.has(word) && !omit[initial]?.includes(word)) {
    targets.add(initial);
  }
  return targets;
}
