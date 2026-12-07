import * as THREE from 'three';
import { chamferedBlock } from '../fighters/shared/chamferedProfile';
import type { FxEventPayload } from '../engine/net';
import { getPowerProfile, POWER_EVENTS, resolvePowerAppearance, type PowerShape, type PowerVisualSelection } from './powerCatalog';

interface Motif {
  sides: number;
  count: number;
  sweep: number;
  aspect: number;
  fragment: 'diamond' | 'plate' | 'point';
  layers: number;
}

const motifs: Record<PowerShape, Motif> = {
  prism: { sides: 3, count: 3, sweep: 6.28, aspect: .82, fragment: 'diamond', layers: 1 },
  orbit: { sides: 24, count: 5, sweep: 5.4, aspect: .46, fragment: 'diamond', layers: 2 },
  crystal: { sides: 5, count: 6, sweep: 4.4, aspect: .69, fragment: 'point', layers: 1 },
  circuit: { sides: 4, count: 4, sweep: 3.4, aspect: .92, fragment: 'plate', layers: 2 },
  horizon: { sides: 28, count: 3, sweep: 4.4, aspect: .32, fragment: 'diamond', layers: 2 },
  glacier: { sides: 6, count: 6, sweep: 6.28, aspect: .93, fragment: 'point', layers: 2 },
  ember: { sides: 8, count: 7, sweep: 3.6, aspect: .86, fragment: 'point', layers: 1 },
  bolt: { sides: 5, count: 5, sweep: 3.4, aspect: .6, fragment: 'point', layers: 2 },
  void: { sides: 9, count: 4, sweep: 5.6, aspect: .52, fragment: 'diamond', layers: 2 },
  rupture: { sides: 7, count: 6, sweep: 3.6, aspect: .72, fragment: 'plate', layers: 3 },
  spirit: { sides: 14, count: 3, sweep: 5.2, aspect: .7, fragment: 'diamond', layers: 1 },
  seal: { sides: 4, count: 4, sweep: 4.4, aspect: .8, fragment: 'plate', layers: 1 },
  gear: { sides: 12, count: 8, sweep: 5.8, aspect: .85, fragment: 'plate', layers: 2 },
  spiral: { sides: 18, count: 4, sweep: 4.6, aspect: .64, fragment: 'point', layers: 3 },
  ratio: { sides: 13, count: 5, sweep: 4.1, aspect: .62, fragment: 'diamond', layers: 2 },
};

export function createPowerMotif(selection: PowerVisualSelection, radius: number, cue?: number) {
  const appearance = resolvePowerAppearance(selection);
  if (!appearance) return undefined;
  const recipe = motifs[appearance.shape];
  const root = new THREE.Group();
  root.name = `power-theme-${appearance.shape}`;
  root.scale.setScalar(radius);
  const glow = new THREE.MeshBasicMaterial({ color: cue ?? appearance.color, transparent: true,
    opacity: appearance.emission, blending: THREE.AdditiveBlending, depthWrite: false });
  const trim = glow.clone();
  trim.color.setHex(appearance.detail);
  if (cue !== undefined) trim.color.lerp(new THREE.Color(cue), .57);
  const count = recipe.layers + (selection.awakened ? 1 : 0);
  for (let index = 0; index < count; index++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.79 - index * .14, .028, 4, recipe.sides, recipe.sweep), index ? trim : glow);
    ring.rotation.set(index * .67, index * -.39, index * 1.82);
    ring.scale.y = recipe.aspect;
    root.add(ring);
  }
  const geometry = recipe.fragment === 'plate' ? chamferedBlock(.105, .24, .048)
    : recipe.fragment === 'point' ? new THREE.ConeGeometry(.074, .28, 3) : new THREE.OctahedronGeometry(.107);
  for (let index = 0; index < recipe.count; index++) {
    const angle = index * Math.PI * 2 / recipe.count;
    const shard = new THREE.Mesh(geometry, trim);
    const distance = appearance.shape === 'ratio' ? .72 - index * .07 : .7;
    shard.position.set(Math.cos(angle) * distance, Math.sin(angle) * distance, Math.sin(angle * 2) * .14);
    shard.rotation.set(.4, index * .6, angle - Math.PI / 2);
    root.add(shard);
  }

  let fissures: THREE.LineBasicMaterial | undefined;
  const fractured = ['bolt', 'glacier', 'rupture', 'void'].includes(appearance.shape);
  if (fractured) {
    const positions: number[] = [];
    const branches = appearance.shape === 'rupture' ? 7 : appearance.shape === 'bolt' ? 5 : 6;
    for (let index = 0; index < branches; index++) {
      const angle = index * Math.PI * 2 / branches;
      const point = (distance: number, offset: number) => [Math.cos(angle + offset) * distance,
        Math.sin(angle + offset) * distance, Math.sin(index * 1.7) * distance * .22];
      const start = point(.14, 0);
      const middle = point(.36, .16);
      const turn = point(.54, -.11);
      positions.push(...start, ...middle, ...middle, ...turn, ...turn, ...point(.86, .05));
      if (appearance.shape !== 'bolt') positions.push(...turn, ...point(.74, .30));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    fissures = new THREE.LineBasicMaterial({ color: trim.color, transparent: true, opacity: .64,
      blending: THREE.AdditiveBlending, depthWrite: false });
    root.add(new THREE.LineSegments(geometry, fissures));
  }
  return { root, glow, trim, fissures, emission: appearance.emission };
}

const eventSize: Partial<Record<FxEventPayload['fx'], number>> = {
  quake: .9, rocks: 1.3, pillars: 2.2, tsunamis: 2.2, domain: 2.3, laser: 1.4, purple: 2.2,
  divergent_echo: .74, cursed_cuts: 1.15, shrine: 1.2, drills: 1.35, gigadrill: 1.45,
  gyro_spin: .74, rotation_orbit: 1.5, awakening_power: 1.45, shockwave: 1.2, afterimage: .9,
};

export function addPowerEventMotif(selection: PowerVisualSelection, event: FxEventPayload) {
  const profile = getPowerProfile(selection.id);
  if (!profile || !POWER_EVENTS[profile.fighterId].includes(event.fx)) return undefined;
  const size = eventSize[event.fx] ?? 1;
  const radius = Math.min(size, (event.fx === 'quake' || event.fx === 'gyro_spin' || event.fx === 'cursed_cuts' || event.fx === 'shockwave')
    ? (event.scale ?? size) * .32 : size);
  const protectedCue = profile.fighterId === 'gojo' && event.fx !== 'awakening_power';
  const cue = protectedCue ? (event.color ?? (event.fx === 'domain' ? 0x9c9dfd : 0xb67cff)) : undefined;
  const motif = createPowerMotif(selection, radius, cue);
  if (!motif) return undefined;
  motif.root.position.set(event.x, event.y + (event.fx === 'awakening_power' ? 1.45 : 0), event.z);
  motif.root.rotation.y = event.yaw ?? 0;
  if (event.fx === 'shockwave' || event.fx === 'rocks') motif.root.rotation.x = -Math.PI / 2;
  return motif;
}
