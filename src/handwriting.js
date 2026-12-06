import { buildHandwritingPath, compileAnimation, CubicBezier } from 'letterpaths';

const svgNamespace = 'http://www.w3.org/2000/svg';
const printGuides = { xHeight: 0, baseline: 100 };
const graphemeGap = 20;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function drawableStrokes(writing) {
  return writing.strokes.filter((stroke) => stroke.type !== 'lift' && stroke.curves.length);
}

function printGrapheme(text) {
  const strokes = [];
  let right = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const letter of text) {
    const writing = buildHandwritingPath(letter, { style: 'print', targetGuides: printGuides });
    const { minX, maxX, minY: top, maxY: bottom } = writing.bounds;
    const shift = (point) => ({ x: point.x + right - minX, y: point.y });
    for (const stroke of drawableStrokes(writing)) {
      const curves = stroke.curves.map(({ p0, p1, p2, p3 }) =>
        new CubicBezier(shift(p0), shift(p1), shift(p2), shift(p3)),
      );
      strokes.push({ ...stroke, curves });
    }
    minY = Math.min(minY, top);
    maxY = Math.max(maxY, bottom);
    right += maxX - minX + graphemeGap;
  }

  return { strokes, bounds: { minX: 0, maxX: right - graphemeGap, minY, maxY }, guides: printGuides };
}

function strokeData({ curves }) {
  const rounded = ({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  let previous;
  return curves.map(({ p0, p1, p2, p3 }) => {
    const start = rounded(p0);
    const move = start === previous ? '' : `M ${start} `;
    previous = rounded(p3);
    return `${move}C ${rounded(p1)} ${rounded(p2)} ${previous}`;
  }).join(' ');
}

function drawStrokes(svg, strokes) {
  return strokes.map((stroke) => {
    const path = svgElement('path', { d: strokeData(stroke), pathLength: 1 });
    svg.append(path);
    return path;
  });
}

function graphemeFrame({ minX, minY, maxX, maxY }) {
  const width = Math.max(150, maxX - minX + 28);
  const height = Math.max(155, maxY - minY + 28);
  return { x: (minX + maxX - width) / 2, y: (minY + maxY - height) / 2, width, height };
}

const blockLetters = new Map();

export function paintBlockLetter(context, text, left, top, width, height) {
  if (!blockLetters.has(text)) {
    const writing = printGrapheme(text);
    blockLetters.set(text, {
      ...graphemeFrame(writing.bounds),
      path: new Path2D(writing.strokes.map(strokeData).join(' ')),
    });
  }
  const mark = blockLetters.get(text);
  const scale = Math.min(width / mark.width, height / mark.height);
  context.save();
  context.translate(left + (width - mark.width * scale) / 2, top + (height - mark.height * scale) / 2);
  context.scale(scale, scale);
  context.translate(-mark.x, -mark.y);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = '#fff5d9';
  context.lineWidth = 20;
  context.stroke(mark.path);
  context.strokeStyle = '#4a2d1b';
  context.lineWidth = 14;
  context.stroke(mark.path);
  context.restore();
}

export function drawGrapheme(container, text) {
  const writing = printGrapheme(text);
  const { x, y, width, height } = graphemeFrame(writing.bounds);
  const svg = svgElement('svg', {
    class: 'handwriting grapheme-drawing',
    'aria-hidden': 'true',
    viewBox: `${x} ${y} ${width} ${height}`,
    'stroke-width': 14,
  });
  const animated = !reducedMotion.matches;
  const guide = svgElement('g', { class: 'handwriting-guide', hidden: '' });
  if (animated) {
    drawStrokes(guide, writing.strokes);
    svg.append(guide);
  }

  const ink = drawStrokes(svg, writing.strokes);
  container.replaceChildren(svg);
  if (!animated) return;

  const player = compileAnimation(writing, { penUpSpeed: 4.5, deferredDelayMs: 55 });
  const duration = 3 * Math.min(2600, Math.max(1200, player.totalDuration * 2.8));
  const canTrace = () => svg.isConnected && !container.closest('[inert]');

  function trace() {
    if (!canTrace()) return;
    guide.removeAttribute('hidden');
    for (const path of ink) path.style.visibility = 'hidden';
    const start = performance.now();

    function drawFrame(now) {
      if (!canTrace()) return;
      const elapsed = (now - start) / duration;
      if (elapsed >= 1) {
        for (const path of ink) {
          path.style.visibility = '';
          path.style.strokeDasharray = '';
          path.style.strokeDashoffset = '';
        }
        setTimeout(trace, 650);
        return;
      }

      const { completedStrokes, activeStrokeIndex, activeStrokeProgress } = player.getFrame(elapsed * player.totalDuration);
      ink.forEach((path, index) => {
        const progress = completedStrokes.includes(index) ? 1 : index === activeStrokeIndex ? activeStrokeProgress : 0;
        path.style.visibility = progress > 0 ? '' : 'hidden';
        path.style.strokeDasharray = progress < 1 ? '1 1' : '';
        path.style.strokeDashoffset = progress < 1 ? String(1 - progress) : '';
      });
      requestAnimationFrame(drawFrame);
    }

    requestAnimationFrame(drawFrame);
  }

  setTimeout(trace, 2000);
}
