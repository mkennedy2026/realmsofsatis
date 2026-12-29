/** Writes every synthesised sound out as a WAV file, for pack.py to match the recordings to. npx tsx tools/audio/synth.ts [folder] */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RATE, SOUNDS } from '../../src/client/audio/synth';

const folder = process.argv[2] ?? join(process.env.SATIS_SOUND_WORK ?? 'tools/audio/work', 'current');

function wav(a: Float32Array): Buffer {
  const b = Buffer.alloc(44 + a.length * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + a.length * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20); // floating point
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(32, 34);
  b.write('data', 36);
  b.writeUInt32LE(a.length * 4, 40);
  Buffer.from(a.buffer, a.byteOffset, a.length * 4).copy(b, 44);
  return b;
}

rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
for (const [name, takes] of Object.entries(SOUNDS)) takes.forEach((make, i) => writeFileSync(join(folder, `${name}.${i}.wav`), wav(make())));
console.log(Object.keys(SOUNDS).length, 'sounds in', folder);
