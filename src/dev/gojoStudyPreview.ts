import * as THREE from 'three';
import { buildGojoRig } from '../fighters/gojo/model';
import { applyHumanoidPreviewPose, applyPreviewPose, type PreviewPose } from './preview';
import { animatePoseAt } from '../fighters/comboPose';
import { FIGHTER_CONFIGS } from '../fighters/configs';
import { applyFighterLoadout, buildFighterRig, type FighterRig } from '../fighters/models';
import { gojoSkillChoreography } from '../fighters/gojo/combo';
import { loadGojoImportedVisual } from '../fighters/gojo/importedVisual';
import type { GojoVisualStudy } from '../fighters/gojo/visualStudy';
import { disposeObject3D } from '../rendering/vfxShaders';
import { buildArena } from '../rendering/arena';
import type { FighterId, FighterLoadout, FighterSkin } from '../types';
import './gojoStudyPreview.css';

const roster: Record<string, { label: string; id: FighterId; skin?: FighterSkin; awakened?: boolean }> = {
  'gojo-all': { label: 'Gojo · Todos os modelos', id: 'gojo' },
  'gojo-v3': { label: 'Gojo · Comparação V3', id: 'gojo' },
  gojo: { label: 'Gojo', id: 'gojo' },
  itadori: { label: 'Itadori', id: 'itadori' },
  sukuna: { label: 'Sukuna', id: 'itadori', awakened: true },
  simon: { label: 'Simon', id: 'simon' },
  whitebeard: { label: 'Barba Branca', id: 'whitebeard' },
  magalhaes: { label: 'Magalhães', id: 'whitebeard', skin: 'magalhaes' },
};

function buildProceduralStudy(scale: number, study: GojoVisualStudy): FighterRig {
  const assembly = buildGojoRig(scale, study);
  const rig: FighterRig = {
    ...assembly,
    fighterId: 'gojo',
    skin: 'default',
    awakened: false,
    auraGroup: assembly.awakening.auraGroup,
    awakeningExtras: assembly.awakening.awakeningExtras,
    setAwakened(active) {
      rig.awakened = active;
      assembly.awakening.setAwakened(active, false);
    },
    updateVisuals(dt, elapsed, awakened) {
      assembly.awakening.updateAwakeningVisuals(dt, elapsed, awakened);
    },
  };
  return rig;
}

const samples: Record<string, FighterLoadout> = {
  default: { head: null, torso: null, body: null, weapon: null },
  ronin: { hair: 'mv_gojo_wind', head: 'mv_gojo_specs', torso: 'mv_gojo_collar', body: null, weapon: 'mv_gojo_cuffs' },
  cyber: { head: 'gojo_cyber_head', torso: 'gojo_cyber_torso', body: 'mv_gojo_greaves', weapon: 'gojo_cyber_weapon' },
};

export function runGojoStudyPreview(name: string) {
  const pilot = name === 'gojo-v3';
  const all = name === 'gojo-all';
  const comparison = pilot || all;
  const { label: fighterName, id, skin, awakened: startsAwakened } = roster[name];
  const config = FIGHTER_CONFIGS[id];
  const makeRig = (legacy: boolean) => buildFighterRig(id, 1, skin, legacy, 'arcade-v2');
  const variants = all ? [
    { title: 'Battlegrounds Blocky', rig: buildFighterRig(id, config.scale, skin, false, 'battlegrounds-blocky') },
    { title: 'Stylized Blocky V3', rig: buildFighterRig(id, config.scale, skin, false, 'blocky-v3') },
    { title: 'Gojo 3D (GLB)', rig: buildFighterRig(id, config.scale, 'gojo_glb') },
    { title: 'Angular Retro', rig: buildFighterRig(id, config.scale, skin, false, 'angular-retro') },
    { title: 'Retro Arcade V2', rig: buildFighterRig(id, config.scale, skin, false, 'arcade-v2') },
    { title: 'Retro Arcade V1', rig: buildProceduralStudy(config.scale, 'arcade') },
    { title: 'Original procedural', rig: makeRig(true) },
    { title: 'Low-poly', rig: buildProceduralStudy(config.scale, 'low-poly') },
    { title: 'Toon', rig: buildProceduralStudy(config.scale, 'toon') },
  ] : pilot ? [
    { title: 'A · Retro Arcade V2', rig: buildFighterRig(id, config.scale, skin, false, 'arcade-v2') },
    { title: 'B · Angular Retro', rig: buildFighterRig(id, config.scale, skin, false, 'angular-retro') },
    { title: 'C · Stylized Blocky V3', rig: buildFighterRig(id, config.scale, skin, false, 'blocky-v3') },
  ] : [
    { title: 'Antes', rig: makeRig(true) },
    { title: id === 'gojo' ? 'Retro Arcade V2' : 'Retro Arcade', rig: makeRig(false) },
  ];
  if (id === 'gojo' && !comparison) {
    variants.splice(1, 0, {
      title: 'Retro Arcade V1',
      rig: buildProceduralStudy(1, 'arcade'),
    });
  }
  const attackOptions = config.attackRoutes.neutral.steps.slice(0, comparison ? 4 : 2)
    .map((step, index) => ({
      keys: step.poseKeys, value: String(index),
      title: id === 'gojo' ? ['M1 · Palma', 'M1 · Chute', 'M1 · Terceiro golpe', 'Finalizador · Neutro'][index] : `M1 · Golpe ${index + 1}`,
    }));
  if (comparison) {
    attackOptions.push(
      { keys: config.attackRoutes.up.steps.at(-1)?.poseKeys, value: 'up', title: 'Finalizador · Lançamento' },
      { keys: config.attackRoutes.down.steps.at(-1)?.poseKeys, value: 'down', title: 'Finalizador · Varrida' },
    );
    for (const skill of config.skills) {
      attackOptions.push({ keys: gojoSkillChoreography[skill.id]?.poses, value: skill.id, title: skill.name });
    }
  }
  const options = attackOptions.filter(({ keys }) => keys?.length);
  const attacks = new Map(options.map(({ value, keys }) => [value, keys]));
  const page = document.createElement('main');
  page.className = 'gojo-study';
  page.innerHTML = `
    <header>
      <h1>${all ? 'Gojo · Comparação de modelos' : pilot ? 'Gojo · Estudo de geometria' : `Retro Arcade · ${fighterName}`}</h1>
      <div class="study-controls">
        <label>Lutador <select id="study-fighter">
          ${Object.entries(roster).map(([key, fighter]) => `<option value="${key}">${fighter.label}</option>`).join('')}
        </select></label>
        <label>Pose <select id="study-pose">
          <option value="neutral">Neutra</option><option value="idle">Guarda</option>
          <option value="block">Bloqueio</option><option value="attack">Ataque</option>
          ${options.map(({ value, title }) => `<option value="${value}">${title}</option>`).join('')}
        </select></label>
        <label>Ângulo <select id="study-angle">
          <option value="32">¾</option><option value="0">Frente</option>
          <option value="90">Perfil</option><option value="180">Costas</option>
        </select></label>
        <label>Enquadramento <select id="study-frame">
          <option value="full">Corpo inteiro</option><option value="head">Cabeça e gola</option>
        </select></label>
        <label><input id="study-awake" type="checkbox"> Awakening</label>
        ${comparison ? `
          <label>Cenário <select id="study-scene">
            <option value="studio">Estúdio</option><option value="arena">Arena</option>
          </select></label>
          <label><input id="study-aura" type="checkbox"> Aura</label>
        ` : ''}
        ${pilot ? `
          <label>Equipamento <select id="study-gear">
            <option value="default">Padrão</option><option value="ronin">Amostra Ronin / Urbano</option><option value="cyber">Amostra Cyber</option>
          </select></label>
          <label>Paleta <select id="study-palette">
            <option value="">Padrão</option><option value="mv_palette_inverse">Contraluz</option><option value="mv_palette_imperial">Imperial</option>
          </select></label>
          <label><input id="study-power" type="checkbox"> Ilimitado Prismático</label>
        ` : ''}
        <div class="study-motion" hidden>
          <button type="button" id="study-play">Reproduzir</button>
          <label>Fase <input id="study-phase" type="range" min="-1" max="1" step="0.01" value="0"></label>
        </div>
      </div>
    </header>
    <section class="study-grid ${all ? 'study-grid-all' : variants.length === 2 ? 'study-grid-pair' : ''}" aria-label="Comparação dos modelos"></section>
  `;
  document.body.replaceChildren(page);

  const grid = page.querySelector('.study-grid')!;
  const models = variants.map(({ title, rig }) => {
    const card = document.createElement('figure');
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 640;
    const label = document.createElement('figcaption');
    label.textContent = title;
    const stats = document.createElement('small');
    if (comparison) label.append(stats);
    if (rig.skin === 'gojo_glb') stats.setAttribute('role', 'status');
    canvas.setAttribute('aria-label', title);
    card.append(label, canvas);
    grid.append(card);
    return { rig, canvas, stats, context: canvas.getContext('2d')! };
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(512, 640, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x293441);
  scene.add(new THREE.HemisphereLight(0xf8fafc, 0x364252, 0.95));
  const key = new THREE.DirectionalLight(0xfff3e3, 2);
  key.position.set(4, 6, 5);
  const rim = new THREE.DirectionalLight(0x9fceff, 1.2);
  rim.position.set(-4, 3, -5);
  scene.add(key, rim);
  let arena: THREE.Scene | undefined;

  const angle = page.querySelector<HTMLSelectElement>('#study-angle')!;
  const pose = page.querySelector<HTMLSelectElement>('#study-pose')!;
  const frame = page.querySelector<HTMLSelectElement>('#study-frame')!;
  const awakening = page.querySelector<HTMLInputElement>('#study-awake')!;
  awakening.checked = !!startsAwakened;
  const motion = page.querySelector<HTMLElement>('.study-motion')!;
  const play = page.querySelector<HTMLButtonElement>('#study-play')!;
  const phase = page.querySelector<HTMLInputElement>('#study-phase')!;
  const fighter = page.querySelector<HTMLSelectElement>('#study-fighter')!;
  const scenario = page.querySelector<HTMLSelectElement>('#study-scene');
  const gear = page.querySelector<HTMLSelectElement>('#study-gear');
  const palette = page.querySelector<HTMLSelectElement>('#study-palette');
  const power = page.querySelector<HTMLInputElement>('#study-power');
  const aura = page.querySelector<HTMLInputElement>('#study-aura');
  fighter.value = name;
  fighter.addEventListener('change', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('study', fighter.value);
    window.location.href = url.href;
  });
  const camera = new THREE.OrthographicCamera();
  let animationFrame = 0;
  let lastLoadout = '';
  let imported: 'loading' | 'ready' | 'failed' = 'loading';
  let destroyed = false;

  function render() {
    const closeUp = frame.value === 'head';
    const halfHeight = closeUp ? 0.69 : id === 'whitebeard' ? 2.52 : comparison ? 1.97 : 1.76;
    const targetY = closeUp ? id === 'whitebeard' ? 2.79 : all ? 2.66 : pilot ? 2.72 : 2.58 : id === 'whitebeard' ? 2.24 : 1.51;
    const yaw = THREE.MathUtils.degToRad(Number(angle.value));
    camera.left = -halfHeight * 0.8;
    camera.right = halfHeight * 0.8;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.position.set(6 * Math.sin(yaw), targetY + 0.62, 6 * Math.cos(yaw));
    camera.lookAt(0, targetY, 0);
    camera.updateProjectionMatrix();
    const keys = attacks.get(pose.value);
    if (scenario?.value === 'arena' && !arena) {
      arena = new THREE.Scene();
      buildArena(arena);
    }
    const stage = scenario?.value === 'arena' ? arena! : scene;
    const loadoutKey = gear && `${gear.value}/${palette?.value}/${power?.checked}`;
    if (gear && loadoutKey !== lastLoadout) {
      const loadout = { ...samples[gear.value], palette: palette?.value || null,
        powerStyle: power?.checked ? 'mvc_gojo_prism' : null };
      for (const { rig } of models) applyFighterLoadout(rig, loadout);
      lastLoadout = loadoutKey!;
    }
    for (const { rig, canvas, stats, context } of models) {
      if (rig.skin === 'gojo_glb' && imported !== 'ready') {
        stats.textContent = imported === 'loading' ? 'Carregando Gojo 3D…' : 'Gojo 3D indisponível.';
        continue;
      }
      if (keys?.length) animatePoseAt(rig, keys, Number(phase.value), 1);
      else if (pose.value === 'neutral') applyHumanoidPreviewPose(rig, 'neutral');
      else applyPreviewPose(rig, id, pose.value as PreviewPose, awakening.checked);
      if (rig.awakened !== awakening.checked) rig.setAwakened(awakening.checked);
      rig.updateVisuals(0, Number(phase.value) + 1, awakening.checked);
      if (rig.skin === 'gojo_glb' && !rig.body.getObjectByName('Gojo GLB')?.visible) {
        context.clearRect(0, 0, canvas.width, canvas.height);
        canvas.removeAttribute('title');
        stats.textContent = 'Esta forma do Gojo 3D está indisponível.';
        continue;
      }
      rig.auraGroup.visible = awakening.checked && !!aura?.checked;
      stage.add(rig.root);
      renderer.render(stage, camera);
      context.drawImage(renderer.domElement, 0, 0);
      const { calls, triangles } = renderer.info.render;
      canvas.title = stats.textContent = `${calls} chamadas de desenho · ${triangles.toLocaleString('pt-BR')} triângulos`;
      stage.remove(rig.root);
    }
  }

  function pause() {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    play.textContent = 'Reproduzir';
  }

  pose.addEventListener('change', () => {
    pause();
    motion.hidden = !attacks.has(pose.value);
    phase.value = '0';
  });
  phase.addEventListener('input', () => {
    pause();
    render();
  });
  play.addEventListener('click', () => {
    if (animationFrame) {
      pause();
      return;
    }
    const start = performance.now();
    play.textContent = 'Pausar';
    const tick = (now: number) => {
      phase.value = String(((now - start) % 2200) / 1100 - 1);
      render();
      animationFrame = requestAnimationFrame(tick);
    };
    animationFrame = requestAnimationFrame(tick);
  });
  page.addEventListener('change', render);
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    destroyed = true;
    pause();
    for (const { rig } of models) disposeObject3D(rig.root);
    disposeObject3D(scene);
    if (arena) disposeObject3D(arena);
    renderer.dispose();
  });
  render();
  if (all) void loadGojoImportedVisual().then(ready => {
    if (destroyed) return;
    imported = ready ? 'ready' : 'failed';
    render();
  });
}
