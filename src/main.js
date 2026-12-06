import './style.css';
import { createAudio } from './audio.js';
import { BLOCK_HEIGHT, STEP, WORLD_WIDTH, createTowerPhysics } from './physics.js';
import { createRoundSource } from './rounds.js';

const byId = (id) => document.getElementById(id);
const game = byId('game');
const stage = byId('stage');
const world = byId('stack-world');
const blocks = byId('stack-blocks');
const tray = byId('tray');
const choices = byId('choices');
const prompt = byId('prompt-block');
const grapheme = byId('grapheme');
const glyphMetrics = document.createElement('canvas').getContext('2d');
const livesDisplay = byId('lives');
const placement = byId('placement-area');
const dropDock = byId('drop-dock');
const dropButton = byId('drop-button');
const soundToggle = byId('sound-toggle');
const status = byId('status');
const coarsePointer = matchMedia('(pointer: coarse)');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const assetRoot = import.meta.env.BASE_URL;
const asset = (path) => assetRoot + path;
const illustration = ({ sound, word }) => asset(`pictures/${sound}/${word}.webp`);
const spokenName = ({ sound, word }) => asset(`voice/${sound}/${word}.mp3`);
const spokenSound = (sound) => asset(`voice/sounds/${sound}.mp3`);
const LIVES_PER_RUN = 3;
const BLOCK_ART_HEIGHT = 72;
const HELD_GAP = 40;
const TRAY_SPACE = 234;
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

const nextRound = createRoundSource();
let soundEnabled = readSetting('sound') !== 'off';
let needsSoundTap = false;
let matchPlaying = false;
let best = Number(readSetting('best')) || 0;
let testedTower = false;
let lives = LIVES_PER_RUN;
let stack = [];
let phase = 'choose';
let round;
let held;
let aimPoint;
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

function sayPictures(delay = 0) {
  if (!soundEnabled || phase !== 'choose' || matchPlaying) return;
  needsSoundTap = false;
  syncSound();
  audio.play(round.choices.map(spokenName), { delay });
}

function sayMatch(item) {
  if (!soundEnabled) return;
  needsSoundTap = false;
  syncSound();
  matchPlaying = true;
  audio.play([spokenSound(round.sound), spokenName(item)], {
    onComplete() {
      matchPlaying = false;
      sayPictures();
    },
  });
}

function centrePrompt() {
  const { fontFamily, fontSize, fontWeight } = getComputedStyle(grapheme);
  glyphMetrics.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  glyphMetrics.textAlign = 'center';
  const { actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent,
    fontBoundingBoxAscent, fontBoundingBoxDescent } = glyphMetrics.measureText(grapheme.textContent);
  const x = (actualBoundingBoxLeft - actualBoundingBoxRight) / 2;
  const baseline = (fontBoundingBoxAscent - fontBoundingBoxDescent) / 2;
  const y = (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2 - baseline;
  grapheme.style.translate = `${x || 0}px ${y || 0}px`;
}

function updateLives() {
  livesDisplay.setAttribute('aria-label', `${lives} ${lives === 1 ? 'life' : 'lives'} remaining`);
  Array.from(livesDisplay.children).forEach((heart, index) => {
    heart.classList.toggle('spent', index >= lives);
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

function startRound({ delay = 0, keyboard = false, announce = true } = {}) {
  phase = 'choose';
  round = nextRound();
  game.dataset.phase = phase;
  placement.hidden = true;
  dropDock.inert = true;
  tray.inert = false;
  tray.removeAttribute('aria-hidden');
  prompt.style.setProperty('--prompt-width', `${round.width / 108 * 100}px`);
  prompt.setAttribute('aria-label', `Grapheme ${round.grapheme}`);
  grapheme.textContent = round.grapheme;
  centrePrompt();
  drawChoices();
  updateView();
  if (announce) sayPictures(delay);
  if (keyboard) prompt.focus({ preventScroll: true });
}

function resetTower(keyboard, announce = true) {
  blocks.replaceChildren();
  physics.clear();
  held = null;
  stack = [];
  testedTower = false;
  lives = LIVES_PER_RUN;
  updateLives();
  status.textContent = 'A new tower. Three lives remaining.';
  startRound({ keyboard, announce });
}

function choose(item, card, keyboard) {
  if (phase !== 'choose') return;
  stopSpeech();

  if (!item.correct) {
    card.inert = true;
    card.classList.add('is-removed');
    round.choices = round.choices.filter((choice) => choice !== item);
    lives -= 1;
    updateLives();
    status.textContent = livesDisplay.getAttribute('aria-label');

    if (lives === 0) {
      phase = 'reset';
      setTimeout(() => resetTower(keyboard, false), 200);
      return;
    }

    if (keyboard) choices.querySelector('.choice-card:not([inert]) .choice').focus({ preventScroll: true });
    return;
  }

  phase = 'place';
  game.dataset.phase = phase;
  tray.inert = true;
  tray.setAttribute('aria-hidden', 'true');
  placement.hidden = false;
  dropDock.hidden = false;
  dropDock.inert = false;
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

function fullStageHeight() {
  const padding = getComputedStyle(game);
  return game.clientHeight - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom);
}

function updateView() {
  const { width } = stage.getBoundingClientRect();
  const placing = game.dataset.phase === 'place' || game.dataset.phase === 'drop';
  const height = fullStageHeight() - (placing ? 0 : TRAY_SPACE);
  const top = stack.at(-1)?.body;
  let towerHeight = 0;
  let left = Infinity;
  let right = -Infinity;

  for (const { body } of stack) {
    towerHeight = Math.max(towerHeight, -body.bounds.min.y);
    left = Math.min(left, body.bounds.min.x);
    right = Math.max(right, body.bounds.max.x);
  }

  let scale = width / FRAME_WIDTH;
  let centre = WORLD_WIDTH / 2;
  if (placing) {
    scale *= 1.2;
    centre = top?.position.x ?? centre;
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
  stage.style.setProperty('--world-scale', scale);
  stage.style.setProperty('--shift', `${(WORLD_WIDTH / 2 - centre) * scale}px`);
  stage.style.setProperty('--floor', `${floor}px`);
  stage.style.setProperty('--camera', `${camera}px`);

  const standing = stack.length - Number(phase === 'drop');
  byId('height').textContent = standing;
  byId('block-label').textContent = standing === 1 ? 'block' : 'blocks';
  byId('best').textContent = best;
}

function positionBlock({ element, width }, x, bottom, angle = 0) {
  element.style.left = `${x + width * 0.032}px`;
  element.style.bottom = `${bottom}px`;
  element.style.setProperty('--block-angle', `${angle}rad`);
}

function drawBlock(block, letter) {
  const element = document.createElement('div');
  block.element = element;
  element.className = 'wood tower-block held-block';
  element.style.setProperty('--block-width', `${block.width / 0.91}px`);
  positionBlock(block, block.x, block.bottom);
  const image = new Image();
  image.src = illustration(block.item);
  image.alt = '';
  image.draggable = false;
  const mark = document.createElement('span');
  mark.className = 'block-letter';
  mark.textContent = letter;
  mark.style.fontSize = `${[0, 26, 20, 16][letter.length]}px`;
  const face = document.createElement('div');
  face.className = 'block-face';
  face.append(mark, image);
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
  let floorContactAt;

  function finishCollapse() {
    resetTower(keyboard);
    onComplete?.();
  }

  function frame(now) {
    remainder += Math.min(now - (previous ?? now), 45) * speed;
    previous = now;
    while (remainder >= STEP) {
      physics.step();
      remainder -= STEP;
      elapsed += STEP;

      const quiet = stack.every(({ body }) => body.speed < 0.24 && body.angularSpeed < 0.0025);
      quietFor = quiet ? quietFor + STEP : 0;
      if (floorContactAt === undefined && stack.some(({ body }, index) => (
        index > 0 && body.vertices.some(({ y }) => y >= -0.75)
      ))) floorContactAt = elapsed;
    }

    for (const block of stack) {
      const { position, angle } = block.body;
      positionBlock(block, position.x, -position.y - BLOCK_HEIGHT / 2, angle);
    }

    if (floorContactAt !== undefined) {
      if (elapsed - floorContactAt >= 380) {
        if (motion.matches) finishCollapse();
        else blocks.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 155 }).finished
          .then(finishCollapse);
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
    if (phase === 'choose') queueBlock(round.choices.find((item) => item.correct));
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

new ResizeObserver(() => {
  centrePrompt();
  if (phase !== 'reset') updateView();
}).observe(game);

stage.style.setProperty('--art-width', `${SCENE_HEIGHT * ART_ASPECT}px`);
stage.style.setProperty('--scene-height', `${SCENE_HEIGHT}px`);
stage.style.setProperty('--patio-depth', `${PATIO_DEPTH}px`);
stage.style.setProperty('--sky-bottom', `${SKY_BOTTOM}px`);
stage.style.setProperty('--scene-rise', `${SCENE_RISE}px`);

setInputMode(inputMode);
updateLives();
syncSound();
startRound({ delay: 180 });
// Apply the starting frame before enabling the camera transition.
world.getBoundingClientRect();
game.dataset.cameraReady = 'true';
