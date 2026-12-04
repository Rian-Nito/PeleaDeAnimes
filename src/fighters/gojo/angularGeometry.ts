import * as THREE from 'three';
import { chamferedProfile } from '../shared/chamferedProfile';
import { mergeParts } from '../shared';

export type GojoGeometry = 'arcade-v2' | 'angular-retro' | 'blocky-v3' | 'battlegrounds-blocky';

export function gojoJacket(blocky: boolean) {
  return chamferedProfile([
    [1.24, .323, .178, .074, -.005],
    [1.28, .344, .206, .074],
    [1.48, blocky ? .293 : .315, .196, blocky ? .060 : .085, -.013],
    [1.71, blocky ? .365 : .375, .236, .090, -.008],
    [1.99, .455, blocky ? .283 : .265, blocky ? .084 : .116, -.009],
    [2.105, .446, .222, .085, -.024],
    [2.20, .265, .174, .065, -.025],
    [2.235, .168, .144, .059, -.021],
  ]);
}

export function gojoCollar(blocky: boolean) {
  return chamferedProfile([
    [2.175, .172, .155, .066, -.012],
    [2.23, .183, .172, .057, -.013],
    [2.390, blocky ? .185 : .176, blocky ? .171 : .157, blocky ? .045 : .063, -.019],
    [2.407, .168, .151, .051, -.019],
    [2.404, .143, .127, .045, -.019],
    [2.195, .129, .117, .045, -.013],
    [2.175, .172, .155, .066, -.012],
  ], false);
}

export function gojoSkull(blocky: boolean) {
  return chamferedProfile([
    [-.246, .074, .087, .035, .046],
    [-.206, blocky ? .141 : .133, .154, .052, .028],
    [-.140, .187, .187, blocky ? .049 : .069, .010],
    [-.066, .227, .216, blocky ? .073 : .094, .004],
    [ .040, .245, .228, blocky ? .090 : .116, -.002],
    [ .140, .232, .214, .090, -.011],
    [ .224, .172, .173, .066, -.021],
    [ .258, .074, .088, .033, -.022],
  ]);
}

export function gojoBlindfold(blocky: boolean) {
  const bevel = blocky ? .075 : .103;
  return chamferedProfile([
    [-.027, .240, .234, bevel, .006],
    [-.015, .258, .252, bevel, .007],
    [ .072, .260, .254, bevel, .004],
    [ .088, .247, .239, bevel, .003],
  ]);
}

export function gojoSleeve(half: number, upper: boolean, blocky: boolean) {
  const cut = blocky ? .037 : .052;
  return upper ? chamferedProfile([
    [-half - .042, .082, .079, .036],
    [-half + .026, .105, .101, cut],
    [-half * .40, .122, .112, cut],
    [-.068, blocky ? .150 : .137, .121, cut, -.005],
    [ .015, .136, .115, cut, -.008],
    [ .076, .090, .087, .040, -.008],
  ]) : chamferedProfile([
    [-half * .99, .074, .067, .024],
    [-half * .91, .089, .079, blocky ? .023 : .037],
    [-half * .76, .095, .084, blocky ? .023 : .037, .002],
    [-half * .70, .084, .077, .034],
    [-half * .40, blocky ? .119 : .107, .101, cut, .005],
    [-.014, .104, .096, cut],
    [ .069, .067, .065, .029],
  ]);
}

export function gojoFist(right: boolean, blocky: boolean) {
  const side = right ? -1 : 1;
  const palm = chamferedProfile([
    [blocky ? -.146 : -.137, .059, .043, .019, .018],
    [-.118, blocky ? .091 : .079, .063, .023, .018],
    [-.054, blocky ? .089 : .078, .058, .025, .007],
    [ .010, .061, .047, .023],
    [ .033, .051, .039, .018],
  ]);
  const thumb = chamferedProfile([
    [-.112, .016, .021, .008, .052, side * .057],
    [-.094, .025, .028, .011, .049, side * .074],
    [-.044, .024, .023, .010, .045, side * .078],
    [-.026, .015, .014, .006, .037, side * .062],
  ]);
  const fist = mergeParts([{ geo: palm }, { geo: thumb }]);
  palm.dispose();
  thumb.dispose();
  return fist;
}

export function gojoTrousers(half: number, upper: boolean, blocky: boolean) {
  const cut = blocky ? .045 : .061;
  return upper ? chamferedProfile([
    [-half - .039, .099, .095, .043],
    [-half + .050, .124, .115, cut, .009],
    [-half * .60, .135, .131, cut, .012],
    [-half * .31, .164, .153, cut],
    [-.056, .162, .149, cut, -.009],
    [ .075, .110, .108, .055, -.009],
  ]) : chamferedProfile([
    [-half * .91, .071, .070, .026],
    [-half * .78, .084, .079, .037],
    [-half * .54, .091, .091, .038, -.010],
    [-half * .33, .105, blocky ? .116 : .107, cut, -.015],
    [-.035, .115, .110, cut, .008],
    [ .076, .083, .084, .038],
  ]);
}

export function gojoShoe(half: number, blocky: boolean) {
  const sole = -half * .96 - .018;
  return chamferedProfile([
    [sole + .030, .083, .143, .034, .069],
    [sole + .067, blocky ? .094 : .086, .143, .035, .067],
    [sole + .104, .080, .119, .032, .047],
    [sole + .141, .067, .077, .030, .004],
    [sole + .182, .074, .069, .029, -.005],
  ]);
}

export function gojoSole(half: number, blocky: boolean) {
  const sole = -half * .96 - .018;
  const width = blocky ? .092 : .086;
  return chamferedProfile([
    [sole, width - .009, .139, .034, .070],
    [sole + .011, width, .149, .035, .069],
    [sole + .035, width, .148, .035, .069],
    [sole + .045, width - .005, .142, .034, .068],
  ]);
}

export function blockyGojoHair() {
  // Alternating tips and roots keep the swept locks connected to one crown.
  const sweep = [
    [-.15, .52, .27], [.24, .31, .18], [.63, .44, .27], [1.04, .27, .20],
    [1.36, .34, .33], [1.87, .25, .23], [2.31, .40, .27], [2.73, .27, .19],
    [3.18, .39, .28], [3.58, .25, .20], [4.02, .42, .27], [4.49, .27, .21],
    [4.90, .33, .34], [5.31, .27, .20], [5.66, .45, .30], [5.93, .32, .18],
  ];
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const [ring, shift] of [0, -.05, -.27, -.19].entries()) {
    for (const [column, [angle, crest, tipRadius]] of sweep.entries()) {
      const front = Math.cos(angle);
      const peak = column % 2 === 0;
      const radius = [.266, peak ? .289 : .243, tipRadius, peak ? .134 : .092][ring];
      const hairline = .096 + front * .035 + .018 * Math.sin(angle * 2 + .35);
      const y = [hairline, .200 + front * .028, crest, .342 + (crest - .32) * .41][ring];
      vertices.push(
        Math.sin(angle + shift) * radius - ring * .012,
        y,
        Math.cos(angle + shift) * radius - .016 - ring * .023,
      );
      if (ring === 0) continue;
      const top = ring * sweep.length;
      const here = top + column;
      const next = top + (column + 1) % sweep.length;
      indices.push(here - sweep.length, next - sweep.length, here, here, next - sweep.length, next);
    }
  }
  const cap = vertices.length / 3;
  vertices.push(-.071, .376, -.095);
  for (let column = 0; column < sweep.length; column++) {
    indices.push(3 * sweep.length + column, 3 * sweep.length + (column + 1) % sweep.length, cap);
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  crown.setIndex(indices);
  crown.computeVertexNormals();
  return crown;
}
