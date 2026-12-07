import * as THREE from 'three';
import { GearSlot } from '../../types';
import { SpringBone } from '../../techArt';
import { disposeObject3D } from '../../vfxShaders';
import { CharacterContext, CharacterModel, ModelProvider } from '../core';
import {
  addNormalOutline,
  buildAnimeHead,
  buildArticulatedLimb,
  mergeParts,
  tagPart,
  toonMat,
} from '../shared';
import { createGojoAwakening, GojoAwakeningHandle } from './awakening';
import { updateGojoVisuals } from './visuals';
import { arcadeV2Hair, arcadeV2Jacket, studyHair, studyMaterial, type GojoVisualStudy } from './visualStudy';
import { chamferedProfile } from '../shared/chamferedProfile';
import {
  blockyGojoHair, gojoBlindfold, gojoCollar, gojoFist, gojoJacket, gojoShoe, gojoSkull,
  gojoSleeve, gojoSole, gojoTrousers, type GojoGeometry,
} from './angularGeometry';
import { battlegroundsBlock, battlegroundsHair, buildBattlegroundsHead } from './battlegroundsGeometry';

export interface GojoRigAssembly {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  leftShin: THREE.Group;
  rightLeg: THREE.Group;
  rightShin: THREE.Group;
  weapon: THREE.Object3D;
  awakening: GojoAwakeningHandle;
  springs: SpringBone[];
}

export function buildGojoRig(scale = 1.0, study?: GojoVisualStudy, geometry: GojoGeometry = 'blocky-v3'): GojoRigAssembly {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const springs: SpringBone[] = [];
  const arcade = study === 'arcade';
  const arcadeV2 = study === 'arcade-v2';
  // The pilot replaces only the V2 surfaces. All pivot and attachment paths still use V2.
  const battlegrounds = arcadeV2 && geometry === 'battlegrounds-blocky';
  const blocky = arcadeV2 && geometry === 'blocky-v3';
  const angular = blocky || (arcadeV2 && geometry === 'angular-retro');
  const segments = arcade ? 8 : 12;
  const useStudyMat = Boolean(study && !blocky);
  const skinMat = useStudyMat ? studyMaterial(study!, 0xebc9b7) : toonMat(blocky ? 0xebc9b7 : 0xfae0cf);
  const bootMat = useStudyMat ? studyMaterial(study!, 0x161c2a) : toonMat(blocky ? 0x161c2a : 0x111827);
  const jacketColor = battlegrounds || blocky ? 0x303e5c : angular ? 0x3a4967 : arcadeV2 ? 0x455574 : arcade ? 0x303b63 : 0x303a5d;
  const suitMat = useStudyMat ? studyMaterial(study!, jacketColor) : toonMat(blocky ? jacketColor : 0x24315e, blocky ? 0x000000 : 0x0f172a, blocky ? 0 : 0.12);
  const trousersMat = angular || battlegrounds
    ? (blocky ? toonMat(0x29364f) : studyMaterial('arcade-v2', battlegrounds ? 0x29364f : 0x33405a))
    : suitMat;
  const goldMat = useStudyMat ? studyMaterial(study!, 0xc9a86a) : toonMat(blocky ? 0xc9a86a : 0xfbbf24, 0x92400e, 0.25);
  const hairMat = useStudyMat ? studyMaterial(study!, 0xe1e9f4, true) : toonMat(blocky ? 0xe1e9f4 : 0xf8fafc, 0xbae6fd, blocky ? 0.12 : 0.22);
  const blindMat = useStudyMat ? studyMaterial(study!, 0x151928) : toonMat(blocky ? 0x151928 : 0x10131e);
  const sculptedProfileSegments = study ? segments : undefined;

  const torsoPts = [
    new THREE.Vector2(0.0, 1.05),
    new THREE.Vector2(0.35, 1.05),
    new THREE.Vector2(0.32, 1.38),
    new THREE.Vector2(0.46, 1.92),
    new THREE.Vector2(0.44, 2.04),
    new THREE.Vector2(0.24, 2.08),
    new THREE.Vector2(0.25, 2.28),
    new THREE.Vector2(0.0, 2.28),
  ];
  const jacketProfile = [
    [0, 1.09], [0.38, 1.09], [0.33, 1.35], [0.37, 1.62],
    [0.46, 1.85], [0.47, 1.98], [0.39, 2.06], [0.21, 2.13],
    [0.225, 2.29], [0.155, 2.29], [0.15, 2.12],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  const torsoGeo = battlegrounds ? battlegroundsBlock(.838, .925, .462, 1.716) : angular ? gojoJacket(blocky) : arcadeV2
    ? arcadeV2Jacket()
    : new THREE.LatheGeometry(study ? jacketProfile : torsoPts, study ? segments : 16).scale(1.06, 1.0, 0.64);
  const torsoMesh = new THREE.Mesh(torsoGeo, suitMat);
  torsoMesh.castShadow = true;
  tagPart(torsoMesh, 'torso', { isDefaultMesh: true });
  body.add(arcadeV2 ? torsoMesh : addNormalOutline(torsoMesh, 0.022));
  if (angular || battlegrounds) {
    const collarGeometry = battlegrounds ? battlegroundsBlock(.34, .25, .318, 2.28) : gojoCollar(blocky);
    const collar = tagPart(new THREE.Mesh(collarGeometry, suitMat), 'torso', {
      isDefaultMesh: true, paletteChannel: 'collar.primary',
    });
    collar.name = 'gojo-base-collar';
    collar.castShadow = true;
    body.add(collar);
    if (blocky) {
      const closure = new THREE.Mesh(chamferedProfile([
        [1.53, .010, .006, .003, .195, .118],
        [1.71, .012, .006, .003, .230, .114],
        [1.99, .014, .006, .003, .275, .095],
        [2.105, .014, .006, .003, .204, .086],
        [2.20, .012, .006, .003, .152, .078],
      ]), toonMat(0x3b4966));
      body.add(tagPart(closure, 'torso', { isDefaultMesh: true, paletteChannel: 'upperBody.secondary' }));
    }
  }

  const button = new THREE.Mesh(battlegrounds ? battlegroundsBlock(.081, .081, .033) : new THREE.SphereGeometry(0.046, 8, 8), goldMat);
  button.position.set(0.09, 2.1, 0.23);
  if (study) {
    button.scale.setScalar(0.54);
    button.position.set(0.13, arcadeV2 ? 2.14 : 2.025, arcadeV2 ? 0.269 : 0.25);
  }
  if (angular) button.position.set(0.096, 2.102, 0.207);
  if (battlegrounds) button.position.set(.096, 2.077, .235);
  tagPart(button, 'torso', { isSecondary: true, isDefaultMesh: true });
  body.add(button);

  if (!arcadeV2) {
    const coatSideMat = study ? suitMat.clone() : toonMat(0x24315e, 0x0f172a, 0.12, THREE.DoubleSide);
    coatSideMat.side = THREE.DoubleSide;
    const coatPivot = new THREE.Group();
    coatPivot.position.set(0, 1.12, 0);
    const skirtGeo = study
      ? new THREE.CylinderGeometry(0.377, 0.45, 0.32, segments, 1, true)
      : new THREE.CylinderGeometry(0.35, 0.5, 0.52, 16, 1, true);
    skirtGeo.scale(1.06, 1.0, 0.68);
    const skirtMesh = new THREE.Mesh(skirtGeo, coatSideMat);
    skirtMesh.position.y = study ? -0.14 : -0.24;
    tagPart(skirtMesh, 'torso', { isDefaultMesh: true });
    coatPivot.add(addNormalOutline(skirtMesh, study ? 0.008 : 0.02));
    body.add(coatPivot);
    springs.push(new SpringBone(coatPivot, {
      axis: 'x', restAngle: 0.04, stiffness: 80, damping: 10, minAngle: -0.25, maxAngle: 0.35,
    }));
  }

  const { headGroup, eyesGroup } = battlegrounds ? buildBattlegroundsHead(skinMat) : buildAnimeHead(
    'gojo', skinMat, 0x38bdf8, arcadeV2 ? 0.258 : 0.3, arcadeV2, arcadeV2,
    angular ? gojoSkull(blocky) : undefined,
  );
  const head = headGroup;
  head.position.set(0, arcadeV2 ? 2.67 : 2.46, 0);
  if (study && !arcadeV2) head.scale.set(0.91, 0.99, 0.92);
  if (arcadeV2) {
    const neckGeo = battlegrounds ? battlegroundsBlock(.217, .215, .192) : angular ? chamferedProfile([
      [-.105, .138, .126, .057], [.045, .111, .102, .044], [.105, .118, .108, .047],
    ]) : new THREE.CylinderGeometry(0.11, 0.138, 0.21, 10);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.set(0, 2.48, -0.025);
    neck.scale.z = 0.91;
    tagPart(neck, 'head', { isSkin: true });
    body.add(neck);
    const hipsGeo = battlegrounds ? battlegroundsBlock(.674, .195, .366, 1.299) : angular ? chamferedProfile([
      [1.172, .211, .111, .061], [1.235, .285, .157, .070],
      [1.34, .304, .178, .071], [1.39, .276, .157, .068],
    ]) : new THREE.LatheGeometry([
      new THREE.Vector2(0, 1.177), new THREE.Vector2(0.20, 1.19),
      new THREE.Vector2(0.278, 1.255), new THREE.Vector2(0.297, 1.33),
      new THREE.Vector2(0, 1.39),
    ], 12).scale(1.05, 1, 0.60);
    const hips = new THREE.Mesh(hipsGeo, trousersMat);
    tagPart(hips, 'body', { isDefaultMesh: true });
    body.add(hips);
  }
  body.add(head);
  const sixEyes = eyesGroup;
  sixEyes.visible = false;

  const blindGeo = battlegrounds ? battlegroundsBlock(.503, .117, .452, .024) : angular ? gojoBlindfold(blocky) : study ? new THREE.LatheGeometry([
    new THREE.Vector2(0.286, -0.048), new THREE.Vector2(0.301, -0.038),
    new THREE.Vector2(0.307, 0.065), new THREE.Vector2(0.298, 0.077),
  ], arcade ? 12 : 18) : new THREE.CylinderGeometry(0.315, 0.305, 0.165, 18);
  const blindfold = new THREE.Mesh(blindGeo, blindMat);
  blindfold.position.set(0, angular || battlegrounds ? 0 : 0.02, 0.005);
  if (arcadeV2 && !angular && !battlegrounds) blindfold.scale.set(0.86, 0.86, 0.86);
  tagPart(blindfold, 'head', { isSecondary: true, isDefaultMesh: true, paletteChannel: 'blindfold.fabric' });
  head.add(blindfold);

  const hairPivot = new THREE.Group();
  const hairGeometry = battlegrounds ? battlegroundsHair() : blocky ? blockyGojoHair() : arcadeV2
    ? arcadeV2Hair() : study ? studyHair(arcade) : originalHair();
  const hairMesh = new THREE.Mesh(hairGeometry, hairMat);
  hairMesh.name = 'gojo-base-hair';
  hairMesh.castShadow = true;
  tagPart(hairMesh, 'head', { isDefaultMesh: true, paletteChannel: 'hair.primary' });
  hairPivot.add(arcadeV2 ? hairMesh : addNormalOutline(hairMesh, study ? 0.008 : 0.018));
  head.add(hairPivot);
  springs.push(
    new SpringBone(hairPivot, {
      axis: 'x',
      restAngle: 0,
      stiffness: 95,
      damping: 11,
      minAngle: -0.15,
      maxAngle: 0.18,
    })
  );

  function originalHair() {
    const hairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.318, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), pos: [0, 0.11, -0.01] },
    ];
    for (let i = 0; i < 14; i++) {
      const layer = i < 9 ? 0 : 1;
      const angle = (i / (layer === 0 ? 9 : 5)) * Math.PI * 2 + layer * 0.45;
      const r = layer === 0 ? 0.2 : 0.09;
      const tilt = layer === 0 ? 0.68 : 0.32;
      hairParts.push({
        geo: new THREE.ConeGeometry(0.115, layer === 0 ? 0.42 : 0.48, 6),
        pos: [Math.cos(angle) * r, 0.33 + layer * 0.1, Math.sin(angle) * r - 0.02],
        rot: [Math.sin(angle) * tilt, 0, -Math.cos(angle) * tilt],
      });
    }
    return mergeParts(hairParts);
  }

  const armLength = arcadeV2 ? 1.03 : 0.96;
  const sleeve = battlegrounds ? {
    upper: battlegroundsBlock(.267, .587, .279, -.211), lower: battlegroundsBlock(.227, .532, .244, -.226),
  } : angular ? {
    upper: gojoSleeve(armLength / 2, true, blocky), lower: gojoSleeve(armLength / 2, false, blocky),
  } : undefined;
  const simpleHand = battlegrounds ? battlegroundsBlock(.204, .157, .193, -.066, .013) : undefined;
  const lA = buildArticulatedLimb(suitMat, suitMat, skinMat, arcadeV2 ? 0.125 : 0.135, 0.11, 0.09, armLength, false, false, 'body', {
    endIsSkin: true,
    sculptedProfileSegments,
    arcadeShape: arcadeV2,
    geometry: sleeve && { ...sleeve, end: simpleHand ?? gojoFist(false, blocky) },
  });
  const rA = buildArticulatedLimb(suitMat, suitMat, skinMat, arcadeV2 ? 0.125 : 0.135, 0.11, 0.09, armLength, false, true, 'body', {
    endIsSkin: true,
    sculptedProfileSegments,
    arcadeShape: arcadeV2,
    geometry: sleeve && { ...sleeve, end: simpleHand ?? gojoFist(true, blocky) },
  });
  const leftArm = lA.upperGroup;
  const leftForearm = lA.lowerGroup;
  const rightArm = rA.upperGroup;
  const rightForearm = rA.lowerGroup;
  leftArm.position.set(-0.5, arcadeV2 ? 2.092 : 1.96, 0);
  rightArm.position.set(0.5, arcadeV2 ? 2.092 : 1.96, 0);
  body.add(leftArm, rightArm);

  const handOrbL = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 12, 12),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    })
  );
  handOrbL.position.set(0, -0.45, 0.05);
  handOrbL.visible = false;
  tagPart(handOrbL, 'weapon', { energyOnlyWhenEquipped: true, isDefaultMesh: true });
  leftForearm.add(handOrbL);

  const handOrbR = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 12, 12),
    new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    })
  );
  handOrbR.position.set(0, -0.45, 0.05);
  handOrbR.visible = false;
  tagPart(handOrbR, 'weapon', { energyOnlyWhenEquipped: true, isDefaultMesh: true });
  rightForearm.add(handOrbR);

  const legLength = arcadeV2 ? 1.33 : 0.98;
  const trouserLeg = battlegrounds ? {
    upper: battlegroundsBlock(.32, .714, .343, -.284),
    lower: battlegroundsBlock(.283, .608, .302, -.262),
    end: battlegroundsBlock(.291, .155, .363, -.5789, .037),
  } : angular ? {
    upper: gojoTrousers(legLength / 2, true, blocky), lower: gojoTrousers(legLength / 2, false, blocky),
    end: gojoShoe(legLength / 2, blocky),
  } : undefined;
  const lL = buildArticulatedLimb(trousersMat, trousersMat, bootMat, 0.155, 0.125, arcadeV2 ? 0.077 : 0.105, legLength, true, false, 'body', {
    endIsSecondary: true,
    sculptedProfileSegments,
    arcadeShape: arcadeV2,
    geometry: trouserLeg,
  });
  const rL = buildArticulatedLimb(trousersMat, trousersMat, bootMat, 0.155, 0.125, arcadeV2 ? 0.077 : 0.105, legLength, true, true, 'body', {
    endIsSecondary: true,
    sculptedProfileSegments,
    arcadeShape: arcadeV2,
    geometry: trouserLeg,
  });
  const leftLeg = lL.upperGroup;
  const leftShin = lL.lowerGroup;
  const rightLeg = rL.upperGroup;
  const rightShin = rL.lowerGroup;
  leftLeg.position.set(-0.2, arcadeV2 ? 1.29 : 0.98, 0);
  rightLeg.position.set(0.2, arcadeV2 ? 1.29 : 0.98, 0);
  tagPart(leftLeg, 'body', { isDefaultMesh: true });
  tagPart(rightLeg, 'body', { isDefaultMesh: true });
  body.add(leftLeg, rightLeg);
  if (angular) {
    const sole = gojoSole(legLength / 2, blocky);
    const rubber = blocky ? toonMat(0x0d111b) : studyMaterial('arcade-v2', 0x0d111b);
    for (const shin of [leftShin, rightShin]) {
      const mesh = tagPart(new THREE.Mesh(sole, rubber), 'body', { paletteChannel: 'footwear.details' });
      mesh.castShadow = true;
      shin.add(mesh);
    }
  }

  const awakening = createGojoAwakening(0x38bdf8, blindfold, sixEyes);
  root.add(awakening.auraGroup);
  root.scale.setScalar(scale);

  return {
    root,
    body,
    head,
    leftArm,
    leftForearm,
    rightArm,
    rightForearm,
    leftLeg,
    leftShin,
    rightLeg,
    rightShin,
    weapon: handOrbR,
    awakening,
    springs,
  };
}

export interface GojoCharacterModel extends CharacterModel {
  readonly assembly: GojoRigAssembly;
  readonly mountedMeshIds: Partial<Record<GearSlot, string | null>>;
}

export function createGojoModel(context: CharacterContext): GojoCharacterModel {
  const assembly = buildGojoRig(context.scale, context.skin === 'gojo_glb' ? undefined : 'arcade-v2');
  const mountedMeshIds: Partial<Record<GearSlot, string | null>> = {};

  return {
    kind: 'procedural',
    root: assembly.root,
    body: assembly.body,
    head: assembly.head,
    auraGroup: assembly.awakening.auraGroup,
    weapon: assembly.weapon,
    assembly,
    mountedMeshIds,
    dispose: () => {
      disposeObject3D(assembly.root);
    },
  };
}

export class GojoModelProvider implements ModelProvider {
  public readonly kind = 'procedural' as const;

  public canProvide(_definition: unknown, context: CharacterContext): boolean {
    return context.fighterId === 'gojo';
  }

  public provide(_definition: unknown, context: CharacterContext): GojoCharacterModel {
    return createGojoModel(context);
  }
}

export function runGojoVisualUpdate(
  model: CharacterModel,
  dt: number,
  elapsed: number,
  awakened: boolean
): void {
  const gojoModel = model as GojoCharacterModel;
  if (!gojoModel.assembly) return;
  updateGojoVisuals(gojoModel.assembly.springs, gojoModel.assembly.awakening, dt, elapsed, awakened);
}

export function setGojoAwakenedState(model: CharacterModel, active: boolean): void {
  const gojoModel = model as GojoCharacterModel;
  if (!gojoModel.assembly) return;
  gojoModel.assembly.awakening.setAwakened(active, Boolean(gojoModel.mountedMeshIds?.head));
}
