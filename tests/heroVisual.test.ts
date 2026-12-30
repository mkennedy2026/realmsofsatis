import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { assemble, type Meta } from '../src/client/world/cast';
import { Figure } from '../src/client/world/figure';
import { HERO_MODEL_CLASSES } from '../src/client/assets';
import { heroPortrait } from '../src/client/world/heroPortrait';
import { unpack, type Model, type Part, type Skin } from '../src/client/world/load';
import type { Look } from '../src/meta/characters';
import { arena } from './arena';

const original: Look = { face: 0, skin: 1, hair: 4, beard: 4, hairColour: 2, cloth: 0 };
const meta: Meta = JSON.parse(readFileSync('public/assets/knight.json', 'utf8'));
const texture = new THREE.Texture();
const skin: Skin = { map: texture, normalMap: texture, detail: texture };
const part = (bone = meta.bones.indexOf('head')) => new THREE.BufferGeometry()
  .setAttribute('position', new THREE.Float32BufferAttribute([0.12, -0.1, 0, 0.12, 0.1, 0, 0.12, 0, 0.28], 3))
  .setAttribute('skinIndex', new THREE.Uint8BufferAttribute([bone, 0, 0, 0, bone, 0, 0, 0, bone, 0, 0, 0], 4));
const packed = <T>(meta: T, parts: Record<string, THREE.BufferGeometry>): Model<T> => ({
  meta, parts: Object.fromEntries(Object.keys(parts).map(name => [name, {} as Part])), geometry: name => parts[name],
});
const body = packed(meta, { body: part(), low: part() });
const named = (figure: Figure, name: string) => figure.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

function knight(parts: Record<string, THREE.BufferGeometry>, look?: Look) {
  const cast = assemble('knight', body, skin, skin, texture, { model: packed({}, parts), skin });
  const figure = new Figure(cast, null, { kind: 'player', facing: 0, look });
  figure.still(null, 0, 0);
  return figure;
}

describe('knight visual integration', () => {
  it('attaches untinted original parts to the existing posed head joint', () => {
    expect(HERO_MODEL_CLASSES).toContain('knight');
    for (const id of HERO_MODEL_CLASSES) {
      const pack = JSON.parse(readFileSync(`public/assets/${id}_head.json`, 'utf8'));
      const rig = JSON.parse(readFileSync(`public/assets/${id}.json`, 'utf8'));
      const bytes = Uint8Array.from(Buffer.from(pack.data, 'base64')).buffer;
      for (const key of ['face', 'eyes', 'brows', 'hair', 'beard', 'hair1', 'hair2', 'hair3', 'beard1', 'beard2', 'beard3']) {
        const mesh = unpack(bytes, pack.parts[key]);
        const bone = mesh.getAttribute('skinIndex');
        expect(mesh.index!.count).toBeGreaterThan(0);
        expect(Array.from({ length: bone.count }, (_, i) => bone.getX(i)).every(b => b === rig.bones.indexOf('head'))).toBe(true);
      }
    }
    const face = part();
    const f = knight({ face, eyes: part(), hair: part(), beard: part() });
    const mesh = named(f, 'face');
    expect(mesh.geometry).toBe(face);
    expect(mesh.material.color.getHex()).toBe(0xffffff);
    expect(mesh.getWorldPosition(new THREE.Vector3()).distanceTo(f.spot('head', 0, 0, 0))).toBeLessThan(1e-6);
    expect(named(f, 'eyes').geometry).toBeDefined();
    expect(named(f, 'hair').material.side).toBe(THREE.DoubleSide);
    expect(named(f, 'beard').material.side).toBe(THREE.DoubleSide);
    f.dispose();
  });

  it('chooses available styles, hides shaved parts and uses a distinct shape for missing styles', () => {
    const parts = { face: part(), eyes: part(), hair: part(), hair3: part(), beard: part() };
    const f = knight(parts, { ...original, hair: 3, beard: 1 });
    const shaved = knight(parts, { ...original, hair: 0, beard: 0 });
    expect(named(f, 'hair').geometry).toBe(parts.hair3);
    expect(named(f, 'beard').scale.z).toBeLessThan(0.5);
    expect(named(shaved, 'hair').visible).toBe(false);
    expect(named(shaved, 'beard').visible).toBe(false);
    f.dispose();
    shaved.dispose();
  });

  it('keeps face reshaping and dye local to a figure and releases the reshaped geometry', () => {
    const parts = { face: part(), eyes: part(), hair: part() };
    const f = knight(parts, { ...original, face: 2, skin: 4, hairColour: 0, cloth: 2 });
    const plain = knight(parts);
    const mesh = named(f, 'face');
    expect(mesh.geometry).not.toBe(parts.face);
    expect(mesh.geometry.attributes.position.getY(1)).not.toBe(parts.face.attributes.position.getY(1));
    expect(named(plain, 'face').geometry).toBe(parts.face);
    expect(named(plain, 'face').material.color.getHex()).toBe(0xffffff);
    expect(mesh.material.color.getHex()).toBe(0x45291b);
    expect(named(f, 'eyes').material.color.getHex()).toBe(0xffffff);
    expect(named(f, 'hair').material.color.getHex()).toBe(0xe2c27a);
    expect(named(f, 'cloth').material.color.getHex()).toBe(0x2f5433);
    expect(named(plain, 'cloth').material.color.getHex()).toBe(0xffffff);
    let disposed = false;
    mesh.geometry.addEventListener('dispose', () => { disposed = true; });
    f.dispose();
    expect(disposed).toBe(true);
    plain.dispose();
  });

  it('marks the fabric of every shipped body, and dyes nothing else of it', () => {
    for (const id of HERO_MODEL_CLASSES) {
      const pack = JSON.parse(readFileSync(`public/assets/${id}.json`, 'utf8'));
      const g = unpack(Uint8Array.from(Buffer.from(pack.data, 'base64')).buffer, pack.parts.body);
      const dyed = g.getAttribute('dyed');
      expect(dyed.count).toBe(g.getAttribute('position').count);
      const on = Array.from({ length: dyed.count }, (_, i) => dyed.getX(i));
      expect(on.every(v => v === 0 || v === 1)).toBe(true);
      expect(on.some(v => v === 1) && on.some(v => v === 0)).toBe(true);
      expect(pack.dyeFrom).toBeGreaterThan(0);
      // The flask is nobody's robe.
      const bone = g.getAttribute('skinIndex');
      expect(on.some((v, i) => v === 1 && bone.getX(i) === pack.bones.indexOf('flask'))).toBe(false);
    }
  });

  it('shares pending portrait requests for equivalent looks and falls back without a document', async () => {
    const first = heroPortrait('knight', original);
    expect(heroPortrait('knight', { ...original })).toBe(first);
    await expect(first).resolves.toBe('');
    await expect(heroPortrait('mage', original)).resolves.toBe('');
  });

  it('applies a new player snapshot look without replacing the figure or editing shared geometry', () => {
    const { sim } = arena({ classId: 'knight' });
    const remote = sim.addPlayer('other', 'knight');
    const hair = part();
    const f = knight({ face: part(), eyes: part(), hair });
    const position = { x: remote.x, y: remote.y, wet: false };
    remote.look = { ...original, hair: 0 };
    f.update(remote, position, 1, 1 / 60);
    expect(named(f, 'hair').visible).toBe(false);
    delete remote.look;
    f.update(remote, position, 1 + 1 / 60, 1 / 60);
    expect(named(f, 'hair').visible).toBe(true);
    expect(named(f, 'hair').geometry).toBe(hair);
    f.dispose();
  });

  it('keeps the chosen skin, hair and cloth colours while the figure is being played', () => {
    const { sim } = arena({ classId: 'knight' });
    const hero = sim.addPlayer('other', 'knight');
    const f = knight({ face: part(), eyes: part(), hair: part(), beard: part() });
    hero.look = { ...original, skin: 4, hairColour: 0, cloth: 2 };
    const colours = () => ['face', 'hair', 'beard', 'cloth', 'eyes'].map(name => named(f, name).material.color.getHex());
    for (let i = 0; i < 5; i++) f.update(hero, { x: hero.x, y: hero.y, wet: false }, 1 + i / 60, 1 / 60);
    expect(colours()).toEqual([0x45291b, 0xe2c27a, 0xe2c27a, 0x2f5433, 0xffffff]);
    // Back to the original art, with nothing of the old dye left over.
    hero.look = original;
    f.update(hero, { x: hero.x, y: hero.y, wet: false }, 2, 1 / 60);
    expect(colours()).toEqual([0xffffff, 0xffffff, 0xffffff, 0xffffff, 0xffffff]);
    f.dispose();
  });

  it.skipIf(!existsSync('public/assets/knight_head.json'))('loads the shipped head atlas parts on the actual knight rig', () => {
    const { parts, data } = JSON.parse(readFileSync('public/assets/knight_head.json', 'utf8')) as { parts: Record<string, Part>; data: string };
    const buffer = Uint8Array.from(Buffer.from(data, 'base64')).buffer;
    const geometry = Object.fromEntries(Object.entries(parts).map(([name, spec]) => [name, unpack(buffer, spec)]));
    const f = knight(geometry, { ...original, hair: 2, beard: 3 });
    expect(named(f, 'face').geometry).toBe(geometry.face);
    expect(named(f, 'eyes').geometry).toBe(geometry.eyes);
    if (geometry.hair2) expect(named(f, 'hair').geometry).toBe(geometry.hair2);
    if (geometry.beard3) expect(named(f, 'beard').geometry).toBe(geometry.beard3);
    f.dispose();
  });
});
