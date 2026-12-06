import './style.css';
import { createAudio } from './audio.js';
import { drawGrapheme, paintBlockLetter } from './handwriting.js';
import { BASE_DEPTH, BASE_WIDTH, BLOCK_HEIGHT, PATIO_LEVEL, STEP, WORLD_WIDTH, balanceStress, createTowerPhysics } from './physics.js';
import { letters, patterns } from './phonics.js';
import { createRoundSource, pictureMatches } from './rounds.js';

const byId = (id) => document.getElementById(id);
const game = byId('game');
const frame = byId('game-frame');
const stage = byId('stage');
const world = byId('stack-world');
const blocks = byId('stack-blocks');
const tray = byId('tray');
const choices = byId('choices');
const prompt = byId('prompt-block');
const grapheme = byId('grapheme');
const instructions = byId('tray-instructions');
const placement = byId('placement-area');
const dropDock = byId('drop-dock');
const dropButton = byId('drop-button');
const dropInstruction = byId('drop-instruction');
const soundToggle = byId('sound-toggle');
const status = byId('status');
const soundPicker = byId('sound-picker');
const startButton = byId('start-button');
const restartPanel = byId('restart-panel');
const restartButton = byId('restart-button');
const changeLettersButton = byId('change-letters-button');
const settingsDialog = byId('settings-dialog');
const letterDisplayOptions = byId('settings-form').elements.namedItem('letter-display');
const coarsePointer = matchMedia('(pointer: coarse)');
const assetRoot = import.meta.env.BASE_URL;
const asset = (path) => assetRoot + path;
const illustration = ({ sound, word }) => asset(`pictures/${sound}/${word}.webp`);
const spokenName = ({ sound, word }) => asset(`voice/${sound}/${word}.mp3`);
const spokenSound = (sound) => asset(`voice/sounds/${sound}.mp3`);
const feedbackSound = (sound) => asset(`voice/effects/${sound}.mp3`);
const LETTER_DISPLAYS = ['animated', 'lowercase', 'uppercase'];
const WRONG_FEEDBACK_MS = 280;
const BLOCK_ART_HEIGHT = 72;
const HELD_GAP = 40;
const FRAME_WIDTH = WORLD_WIDTH / 0.75;
const SCENE_HEIGHT = FRAME_WIDTH * 1.5;
const ART_ASPECT = 1.5;
const PATIO_DEPTH = SCENE_HEIGHT * 0.09;
const SKY_BOTTOM = SCENE_HEIGHT * 0.8;
const SCENE_RISE = SCENE_HEIGHT * 0.56;
const physics = createTowerPhysics();

function readSetting(key) {
  try {
    return localStorage.getItem(`letter-stacks-${key}`);
  } catch {
    return null;
  }
}

function saveSetting(key, value) {
  try {
    localStorage.setItem(`letter-stacks-${key}`, value);
  } catch {
    // The game still works when storage is disabled.
  }
}

let soundEnabled = readSetting('sound') !== 'off';
const savedLetterDisplay = readSetting('letter-display');
let letterDisplay = LETTER_DISPLAYS.includes(savedLetterDisplay) ? savedLetterDisplay : 'animated';
let needsSoundTap = false;
let matchPlaying = false;
let best = Number(readSetting('best')) || 0;
let testedTower = false;
let stack = [];
let phase = 'setup';
let showInstructions = true;
let firstPlacement = true;
let round;
let nextRound;
let held;
let aimPoint;
let fallView;
let inputMode = coarsePointer.matches ? 'touch' : 'mouse';

const audio = createAudio({
  onBlocked() {
    matchPlaying = false;
    needsSoundTap = true;
    syncSound();
  },
});

function syncSound() {
  soundToggle.setAttribute('aria-pressed', soundEnabled);
  soundToggle.classList.toggle('needs-tap', needsSoundTap);
  soundToggle.title = needsSoundTap ? 'Enable sound' : soundEnabled ? 'Mute sound' : 'Unmute sound';
  for (const button of choices.querySelectorAll('.picture-sound')) {
    button.disabled = !soundEnabled;
  }
}

function stopSpeech() {
  matchPlaying = false;
  audio.stop();
}

function sayPictures() {
  if (!soundEnabled || phase !== 'choose' || matchPlaying) return;
  needsSoundTap = false;
  syncSound();
  audio.play(round.choices.map(spokenName));
}

function sayMatch(item) {
  if (!soundEnabled) return;
  needsSoundTap = false;
  syncSound();
  matchPlaying = true;
  audio.play([feedbackSound('ding'), spokenSound(round.sound), spokenName(item)], {
    onComplete() {
      matchPlaying = false;
      sayPictures();
    },
  });
}

function drawChoices() {
  choices.replaceChildren(...round.choices.map((item) => {
    const card = document.createElement('div');
    card.className = 'choice-card';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.setAttribute('aria-label', item.name);
    const image = new Image();
    image.src = illustration(item);
    image.alt = '';
    image.draggable = false;
    button.append(image);
    button.addEventListener('click', (event) => {
      if (event.pointerType) setInputMode(event.pointerType);
      choose(item, card, event.detail === 0);
    });

    const speaker = document.createElement('button');
    speaker.type = 'button';
    speaker.className = 'picture-sound';
    speaker.setAttribute('aria-label', `Hear ${item.name}`);
    const icon = document.createElement('span');
    icon.className = 'sound-icon';
    icon.setAttribute('aria-hidden', 'true');
    speaker.append(icon);
    speaker.addEventListener('click', () => {
      if (!soundEnabled || phase !== 'choose') return;
      stopSpeech();
      needsSoundTap = false;
      syncSound();
      audio.play([spokenName(item)]);
    });

    card.append(button, speaker);
    return card;
  }));
  syncSound();
}

function showPromptLetter() {
  const text = letterDisplay === 'uppercase' ? round.grapheme.toUpperCase() : round.grapheme;
  prompt.setAttribute('aria-label', `Grapheme ${text}`);
  grapheme.classList.toggle('grapheme-fixed', letterDisplay !== 'animated');
  if (letterDisplay === 'animated') {
    drawGrapheme(grapheme, text);
  } else {
    grapheme.style.setProperty('--grapheme-length', text.length);
    grapheme.textContent = text;
  }
}

function startRound({ keyboard = false } = {}) {
  phase = 'choose';
  fallView = undefined;
  round = nextRound();
  game.dataset.phase = phase;
  placement.hidden = true;
  dropDock.inert = true;
  tray.inert = false;
  tray.removeAttribute('aria-hidden');
  instructions.hidden = !showInstructions;
  prompt.style.setProperty('--prompt-width', `${round.width / 108 * 125}px`);
  showPromptLetter();
  drawChoices();
  updateSway();
  updateView();
  sayPictures();
  if (keyboard) prompt.focus({ preventScroll: true });
}

function clearTower() {
  restartPanel.hidden = true;
  blocks.removeAttribute('data-sway');
  blocks.replaceChildren();
  physics.clear();
  held = null;
  stack = [];
  fallView = undefined;
  testedTower = false;
}

function resetTower(keyboard) {
  clearTower();
  status.textContent = 'A new tower is ready.';
  startRound({ keyboard });
}

function chooseDifferentLetters() {
  clearTower();
  phase = 'setup';
  game.dataset.phase = phase;
  showInstructions = true;
  firstPlacement = true;
  status.textContent = '';
  updateView();
  soundPicker.showModal();
}

function updateSway() {
  const stress = balanceStress(stack.map(({ body }) => body));
  if (stress < 0.68) return;

  const strength = (stress - 0.68) / 0.32;
  for (const { body, element } of stack) {
    const distance = Math.min(7, Math.max(0, -body.position.y) * (0.004 + strength * 0.012));
    element.style.setProperty('--sway-distance', `${distance.toFixed(2)}px`);
  }
  blocks.setAttribute('data-sway', '');
}

function choose(item, card, keyboard) {
  if (phase !== 'choose') return;
  stopSpeech();

  if (!pictureMatches(round.sound, item)) {
    card.inert = true;
    card.dataset.feedback = 'wrong';
    if (soundEnabled) audio.play([feedbackSound('beep')]);
    round.choices = round.choices.filter((choice) => choice !== item);
    status.textContent = 'Try another picture.';
    setTimeout(() => card.classList.add('is-removed'), WRONG_FEEDBACK_MS);
    if (keyboard) choices.querySelector('.choice-card:not([inert]) .choice').focus({ preventScroll: true });
    return;
  }

  showInstructions = false;
  card.dataset.feedback = 'correct';
  phase = 'place';
  game.dataset.phase = phase;
  tray.inert = true;
  tray.setAttribute('aria-hidden', 'true');
  placement.hidden = false;
  dropDock.hidden = false;
  dropDock.inert = false;
  dropInstruction.hidden = !firstPlacement;
  firstPlacement = false;
  queueBlock(item);
  sayMatch(item);
  updateView();
  status.textContent = inputMode === 'touch' ? 'Block ready. Drag and press Drop.' : 'Block ready. Aim and click to drop.';
  if (keyboard) (inputMode === 'touch' ? dropButton : placement).focus({ preventScroll: true });
}

function queueBlock(item) {
  aimPoint = undefined;
  const x = stack.at(-1)?.body.position.x ?? WORLD_WIDTH / 2;
  const top = stack.reduce((height, block) => Math.max(height, -block.body.bounds.min.y), 0);
  held = { x, bottom: top + HELD_GAP, width: round.width, item };
  drawBlock(held, round.grapheme);
}

function towerBounds() {
  let towerHeight = 0;
  let left = Infinity;
  let right = -Infinity;

  for (const { body } of stack) {
    towerHeight = Math.max(towerHeight, -body.bounds.min.y);
    left = Math.min(left, body.bounds.min.x);
    right = Math.max(right, body.bounds.max.x);
  }
  return { towerHeight, left, right };
}

function setWorldScale(scale) {
  stage.style.setProperty('--world-scale', scale);
  stage.style.setProperty('--floor', `${PATIO_DEPTH * scale}px`);
}

function followTowerHeight(towerHeight) {
  const scale = Math.min(fallView.maxScale, fallView.visibleHeight / (towerHeight + 12 + PATIO_DEPTH));
  if (Math.abs(scale - fallView.scale) < scale * 0.008 && scale !== fallView.maxScale) return;
  if (scale === fallView.scale) return;
  fallView.scale = scale;
  setWorldScale(scale);
}

function updateView() {
  const { width, height: frameHeight } = frame.getBoundingClientRect();
  const trayHeight = tray.getBoundingClientRect().height;
  frame.style.setProperty('--tray-height', `${trayHeight}px`);
  const placing = phase === 'place';
  const collapsing = phase === 'collapse' || phase === 'restart';
  const trackingHeight = game.dataset.phase === 'drop' || collapsing;
  const height = frameHeight - (game.dataset.phase === 'choose' ? trayHeight : 0);
  const top = stack.at(-1)?.body;
  const { towerHeight, left, right } = towerBounds();

  let scale = width / FRAME_WIDTH;
  let centre = WORLD_WIDTH / 2;
  if (placing) {
    scale *= 1.2;
    centre = top?.position.x ?? centre;
  } else if (trackingHeight) {
    // Sideways debris can leave the frame. Follow the highest brick and keep the base centred.
    const visibleHeight = height - 62;
    fallView = { maxScale: scale, visibleHeight, scale: Math.min(scale, visibleHeight / (towerHeight + 12 + PATIO_DEPTH)) };
    scale = fallView.scale;
  } else if (top) {
    scale = Math.min(
      scale,
      (height - 62) / (towerHeight + 12 + PATIO_DEPTH),
      (width - 32) / (right - left + 18),
    );
    centre = (left + right) / 2;
  }

  // The artwork and blocks share the same origin on the patio.
  const floor = PATIO_DEPTH * scale;
  const camera = placing ? Math.max(0, towerHeight * scale - (height * 0.56 - floor)) : 0;
  setWorldScale(scale);
  stage.style.setProperty('--shift', `${(WORLD_WIDTH / 2 - centre) * scale}px`);
  stage.style.setProperty('--camera', `${camera}px`);

  const standing = stack.length - Number(phase === 'drop' || collapsing);
  byId('height').textContent = standing;
  byId('block-label').textContent = standing === 1 ? 'block' : 'blocks';
  byId('best').textContent = best;
}

function positionBlock(block, x, bottom, angle = 0) {
  const pose = `translate(${(x + block.width * 0.032).toFixed(1)}px, ${(-bottom).toFixed(1)}px) translateX(-50%) rotate(${angle.toFixed(3)}rad)`;
  if (block.pose === pose) return;
  block.pose = pose;
  block.element.style.transform = pose;
}

function drawBlock(block, letter) {
  const element = document.createElement('div');
  block.element = element;
  element.className = 'wood tower-block held-block';
  const width = block.width / 0.91;
  element.style.setProperty('--block-width', `${width}px`);
  positionBlock(block, block.x, block.bottom);

  // Flatten the markings once so falling blocks only need a transform update.
  const face = document.createElement('canvas');
  face.className = 'block-face';
  face.width = Math.ceil(width * 2);
  face.height = BLOCK_ART_HEIGHT * 2;
  const context = face.getContext('2d');
  context.scale(face.width / width, 2);
  const left = width * 0.05;
  const top = BLOCK_ART_HEIGHT * 0.17;
  const faceWidth = width * 0.84;
  const faceHeight = BLOCK_ART_HEIGHT * 0.77;
  const letterWidth = faceWidth * 0.38;

  context.save();
  context.translate(left + faceWidth / 2, top + faceHeight / 2);
  context.scale(faceWidth / 2, faceHeight / 2);
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, '#fff9e1cc');
  glow.addColorStop(0.6, '#fff4d366');
  glow.addColorStop(1, '#fff4d300');
  context.fillStyle = glow;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
  paintBlockLetter(context, letter, left, top, letterWidth, faceHeight);

  const picture = new Image();
  picture.addEventListener('load', () => {
    if (!element.isConnected) return;
    const pictureWidth = faceWidth - letterWidth;
    const scale = Math.min(pictureWidth / picture.naturalWidth, faceHeight / picture.naturalHeight);
    const drawnWidth = picture.naturalWidth * scale;
    const drawnHeight = picture.naturalHeight * scale;
    context.drawImage(
      picture, left + letterWidth + (pictureWidth - drawnWidth) / 2,
      top + (faceHeight - drawnHeight) / 2, drawnWidth, drawnHeight,
    );
  }, { once: true });
  picture.src = illustration(block.item);
  element.append(face);
  blocks.append(element);
}

function setInputMode(pointerType) {
  const mode = pointerType === 'mouse' ? 'mouse' : 'touch';
  if (game.dataset.input === mode) return;
  inputMode = mode;
  game.dataset.input = mode;
  placement.tabIndex = inputMode === 'mouse' ? 0 : -1;
  placement.setAttribute('aria-hidden', String(inputMode === 'touch'));
  dropInstruction.textContent = inputMode === 'touch'
    ? "Move to position and then click 'Drop'"
    : 'Click to drop';
}

function aimAt(point) {
  if (phase !== 'place') return;
  aimPoint = point;
  const bounds = world.getBoundingClientRect();
  const field = placement.getBoundingClientRect();
  const scale = bounds.width / WORLD_WIDTH;
  const halfWidth = held.width / 0.91 * scale / 2;
  const halfHeight = BLOCK_ART_HEIGHT * scale / 2;
  const x = Math.max(field.left + halfWidth, Math.min(field.right - halfWidth, point.x));
  const y = Math.max(field.top + halfHeight, point.y);
  held.x = (x - bounds.left) / scale;
  held.bottom = Math.max(0, (bounds.top - y) / scale - BLOCK_ART_HEIGHT / 2);
  positionBlock(held, held.x, held.bottom);
}

function watchDrop({ keyboard, speed, onComplete }) {
  let previous;
  let elapsed = 0;
  let remainder = 0;
  let quietFor = 0;
  let fellAt;

  function finishCollapse() {
    phase = 'restart';
    game.dataset.phase = phase;
    restartPanel.hidden = false;
    status.textContent = 'The tower fell. Start again or choose different letters.';
    restartButton.focus({ preventScroll: true });
    onComplete?.();
  }

  function frame(now) {
    remainder += Math.min(now - (previous ?? now), 45) * (fellAt === undefined ? speed : 1);
    previous = now;
    while (remainder >= STEP) {
      physics.step();
      remainder -= STEP;
      elapsed += STEP;

      const quiet = stack.every(({ body }) => (body.speed < 0.24 && body.angularSpeed < 0.0025) ||
        (fellAt !== undefined && body.bounds.min.y > PATIO_LEVEL + BLOCK_HEIGHT));
      quietFor = quiet ? quietFor + STEP : 0;
      if (fellAt === undefined && stack.some(({ body }) => body.position.y > BASE_DEPTH ||
        body.bounds.max.y >= PATIO_LEVEL - 1)) {
        fellAt = elapsed;
        phase = 'collapse';
        game.dataset.phase = phase;
        stopSpeech();
        if (!fallView) updateView();
      }
    }

    let towerHeight = 0;
    for (const block of stack) {
      const { position, angle, bounds } = block.body;
      positionBlock(block, position.x, -position.y - BLOCK_HEIGHT / 2, angle);
      towerHeight = Math.max(towerHeight, -bounds.min.y);
    }
    if (fallView) followTowerHeight(towerHeight);

    if (fellAt !== undefined) {
      const collapseTime = elapsed - fellAt;
      if ((collapseTime >= 1600 && quietFor >= 350) || collapseTime >= 6000) {
        finishCollapse();
        return;
      }
    } else if (elapsed >= 300 && quietFor >= 132) {
      if (!testedTower && stack.length > best) {
        best = stack.length;
        saveSetting('best', best);
      }
      status.textContent = `${stack.length} ${stack.length === 1 ? 'block' : 'blocks'}.`;
      startRound({ keyboard });
      onComplete?.();
      return;
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

function releaseBlock({ keyboard = false, speed = 1, onComplete } = {}) {
  if (!held) return;
  blocks.removeAttribute('data-sway');
  if (aimPoint) aimAt(aimPoint);
  const block = held;
  block.bottom = physics.clearDropBottom(block.x, block.bottom, block.width);
  positionBlock(block, block.x, block.bottom);
  block.body = physics.addBlock(block.x, block.bottom, block.width);
  block.element.classList.remove('held-block');
  stack.push(block);
  held = null;
  if (phase === 'place') game.dataset.phase = 'drop';
  phase = 'drop';
  placement.hidden = true;
  dropDock.inert = true;
  if (game.dataset.phase === 'drop') updateView();
  watchDrop({ keyboard, speed, onComplete });
}

function dropBlock(event) {
  if (phase === 'place') releaseBlock({ keyboard: event.detail === 0 });
}

placement.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  setInputMode(event.pointerType);
  if (inputMode === 'touch') placement.setPointerCapture(event.pointerId);
  aimAt({ x: event.clientX, y: event.clientY });
});
placement.addEventListener('pointermove', (event) => {
  if (event.isPrimary && (event.pointerType === 'mouse' || placement.hasPointerCapture(event.pointerId))) {
    setInputMode(event.pointerType);
    aimAt({ x: event.clientX, y: event.clientY });
  }
});
placement.addEventListener('click', (event) => {
  if (inputMode !== 'mouse' || (event.pointerType && event.pointerType !== 'mouse')) return;
  if (event.detail !== 0) aimPoint = { x: event.clientX, y: event.clientY };
  dropBlock(event);
});
world.addEventListener('transitionend', (event) => {
  if (event.target === world && aimPoint) aimAt(aimPoint);
});
dropButton.addEventListener('click', dropBlock);
const arrowSteps = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] };
stage.addEventListener('keydown', (event) => {
  const step = arrowSteps[event.key];
  if (phase !== 'place' || !step || (event.target !== placement && event.target !== dropButton)) return;
  event.preventDefault();
  const bounds = world.getBoundingClientRect();
  const scale = bounds.width / WORLD_WIDTH;
  aimAt({
    x: bounds.left + held.x * scale + step[0],
    y: bounds.top - (held.bottom + BLOCK_ART_HEIGHT / 2) * scale + step[1],
  });
});
coarsePointer.addEventListener('change', (event) => setInputMode(event.matches ? 'touch' : 'mouse'));
soundToggle.addEventListener('click', () => {
  soundEnabled = needsSoundTap || !soundEnabled;
  needsSoundTap = false;
  saveSetting('sound', soundEnabled ? 'on' : 'off');
  syncSound();
  if (soundEnabled) sayPictures();
  else stopSpeech();
});
if (import.meta.env.DEV) {
  const testButton = document.createElement('button');
  testButton.type = 'button';
  testButton.className = 'sound-toggle test-drop';
  testButton.textContent = '+1';
  testButton.setAttribute('aria-label', 'Test drop');
  testButton.title = 'Test drop';
  soundToggle.before(testButton);

  let testDropping = false;
  let queued = false;
  let leanDirection = 1;

  // Give the small offsets time to accumulate as the tower reaches the planets.
  const planetsHeight = SKY_BOTTOM + 2 * SCENE_RISE + SCENE_HEIGHT * 0.55 - PATIO_DEPTH;
  const leanStart = Math.round(planetsHeight / BLOCK_HEIGHT) - 11;

  function testDrop() {
    if (testDropping) {
      queued = true;
      return;
    }
    if (phase !== 'choose' && phase !== 'place') return;
    if (stack.length === 0) leanDirection = Math.random() < 0.5 ? -1 : 1;
    if (phase === 'choose') {
      showInstructions = false;
      queueBlock(round.choices.find((item) => pictureMatches(round.sound, item)));
    }
    stopSpeech();
    testedTower = true;
    aimPoint = undefined;

    const top = stack.at(-1)?.body;
    const offset = (Math.random() - 0.5) * 3;
    const lean = stack.length >= leanStart ? leanDirection * 6 : 0;
    held.x = (top?.position.x ?? WORLD_WIDTH / 2) + offset + lean;
    held.bottom = stack.reduce((height, block) => Math.max(height, -block.body.bounds.min.y), 0) + 25;
    positionBlock(held, held.x, held.bottom);

    testDropping = true;
    releaseBlock({
      speed: 3,
      onComplete() {
        testDropping = false;
        if (!queued) return;
        queued = false;
        testDrop();
      },
    });
  }

  testButton.addEventListener('click', testDrop);
}

const resizeView = new ResizeObserver(() => {
  updateView();
});
resizeView.observe(frame);
resizeView.observe(tray);

stage.style.setProperty('--base-width', `${BASE_WIDTH}px`);
stage.style.setProperty('--base-depth', `${BASE_DEPTH}px`);
stage.style.setProperty('--art-width', `${SCENE_HEIGHT * ART_ASPECT}px`);
stage.style.setProperty('--patio-depth', `${PATIO_DEPTH}px`);

setInputMode(inputMode);
syncSound();
updateView();
// Apply the starting frame before enabling the camera transition.
world.getBoundingClientRect();
game.dataset.cameraReady = 'true';

const soundOptions = new Map();
function addSoundOptions(container, sounds) {
  for (const sound of sounds) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = sound;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      startButton.disabled = !selectedSounds().length;
    });
    container.append(button);
    soundOptions.set(sound, button);
  }
}

function selectedSounds() {
  return [...soundOptions.keys()].filter((sound) => soundOptions.get(sound).getAttribute('aria-pressed') === 'true');
}

function selectSounds(sounds) {
  for (const [sound, button] of soundOptions) button.setAttribute('aria-pressed', String(sounds.includes(sound)));
  startButton.disabled = !sounds.length;
}

addSoundOptions(byId('letter-options'), letters);
addSoundOptions(byId('pattern-options'), patterns);
selectSounds(letters);
byId('select-all').addEventListener('click', () => selectSounds([...letters, ...patterns]));
byId('select-none').addEventListener('click', () => selectSounds([]));
byId('select-letters').addEventListener('click', () => selectSounds(letters));
byId('practice-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const sounds = selectedSounds();
  if (!sounds.length) return;
  nextRound = createRoundSource(sounds);
  soundPicker.close();
  startRound({ keyboard: true });
});
soundPicker.addEventListener('cancel', (event) => event.preventDefault());
soundPicker.showModal();
restartButton.addEventListener('click', (event) => resetTower(event.detail === 0));
changeLettersButton.addEventListener('click', chooseDifferentLetters);
byId('settings-button').addEventListener('click', () => {
  letterDisplayOptions.value = letterDisplay;
  settingsDialog.showModal();
});
settingsDialog.addEventListener('close', () => {
  const selected = letterDisplayOptions.value;
  if (!LETTER_DISPLAYS.includes(selected) || selected === letterDisplay) return;
  letterDisplay = selected;
  saveSetting('letter-display', selected);
  if (phase === 'choose') showPromptLetter();
});
