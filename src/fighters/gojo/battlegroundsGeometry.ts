import * as THREE from 'three';
import { mergeParts, tagPart } from '../shared';

export function battlegroundsBlock(w: number, h: number, d: number, y = 0, z = 0) {
  return new THREE.BoxGeometry(w, h, d).translate(0, y, z);
}

export function battlegroundsHair() {
  const parts: Parameters<typeof mergeParts>[0] = [
    { geo: battlegroundsBlock(.53, .16, .47, .20) },
    { geo: new THREE.ConeGeometry(.165, .37, 4), pos: [-.119, .302, .060], rot: [-.47, .35, .48] },
    { geo: new THREE.ConeGeometry(.169, .45, 4), pos: [.018, .331, .061], rot: [-.53, .71, .23] },
    { geo: new THREE.ConeGeometry(.145, .38, 4), pos: [.15, .29, -.039], rot: [-.74, .18, -.37] },
    { geo: new THREE.ConeGeometry(.157, .37, 4), pos: [-.039, .275, -.146], rot: [-.88, .42, .13] },
  ];
  const geometry = mergeParts(parts);
  for (const part of parts) part.geo.dispose();
  return geometry;
}

export function buildBattlegroundsHead(skin: THREE.Material) {
  const headGroup = new THREE.Group();
  const eyesGroup = new THREE.Group();
  const skull = tagPart(new THREE.Mesh(battlegroundsBlock(.48, .465, .437, -.011), skin), 'head', { isSkin: true });
  skull.castShadow = true;
  headGroup.add(skull);
  const mouth = new THREE.Mesh(battlegroundsBlock(.085, .017, .007, -.106, .223),
    new THREE.MeshBasicMaterial({ color: 0x805458 }));
  headGroup.add(tagPart(mouth, 'head', { paletteChannel: 'face.marks' }), eyesGroup);

  function eyeLayer(width: number, height: number, z: number, color: number, channel: 'eyes.sclera' | 'eyes.iris' | 'eyes.pupil') {
    const box = battlegroundsBlock(width, height, .005, .014, z);
    const geometry = mergeParts([{ geo: box, pos: [-.103, 0, 0] }, { geo: box, pos: [.103, 0, 0] }]);
    box.dispose();
    eyesGroup.add(tagPart(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color })), 'head', { paletteChannel: channel }));
  }
  eyeLayer(.116, .068, .225, 0xf7faff, 'eyes.sclera');
  eyeLayer(.051, .060, .230, 0x38bdf8, 'eyes.iris');
  eyeLayer(.019, .031, .235, 0xe0f2fe, 'eyes.pupil');
  return { headGroup, eyesGroup };
}
