import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const art = fileURLToPath(new URL('../public/art/', import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'letter-stacks-atlas-'));
const png = join(tmp, 'scenery.png');

// Start at the top of the panorama. Curves reproduce the original CSS masks.
const layers = [
  ['galaxies', 0, 'clip(Y/(.06*H),0,1)'],
  ['planets', 573],
  ['moon', 1147],
  ['sky', 1720],
  ['garden', 2540, 'clip(Y/(.2*H),0,1)'],
];
const skyFade = 'if(lt(Y,.07*H),.4*Y/(.07*H),if(lt(Y,.21*H),.4+.467*(Y/H-.07)/.14,clip(.867+.133*(Y/H-.21)/.16,0,1)))';
const masks = layers.map(([, , fade], index) =>
  `[${index + 1}:v]format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*(${fade ?? skyFade})'[layer${index}]`,
);
const joins = layers.map(([, y], index) =>
  `[${index ? `join${index - 1}` : '0:v'}][layer${index}]overlay=0:${y}:format=rgb:shortest=1[join${index}]`,
);

try {
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x5b3552:s=1536x3564,format=rgba',
    ...layers.flatMap(([file]) => ['-i', join(art, `${file}-wide.webp`)]),
    '-filter_complex', [...masks, ...joins].join(';'), '-map', '[join4]',
    '-frames:v', '1', '-update', '1', png,
  ], { stdio: 'inherit' });
  execFileSync('cwebp', ['-quiet', '-q', '90', png, '-o', join(art, 'scenery-atlas.webp')], { stdio: 'inherit' });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
