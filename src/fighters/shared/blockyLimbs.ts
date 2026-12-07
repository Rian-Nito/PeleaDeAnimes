import { chamferedProfile } from './chamferedProfile';
import { mergeParts } from '../../rendering/techArt';

/** Half widths share the existing shoulder/elbow or hip/knee dimensions. */
export function blockySegments(
  half: number, top: number, joint: number, cuff: number, depth: number, corner: number,
  taper: { upper: number; lower: number; offset: number },
) {
  return {
    upper: chamferedProfile([
      [-half - joint * .38, joint * .70, joint * depth * .72, corner * .57],
      [-half + joint * .34, joint, joint * depth, corner * .72],
      [-half * .43, top * taper.upper, top * depth, corner, taper.offset],
      [0, top, top * depth, corner],
      [top * .62, top * .63, top * depth * .66, corner * .62],
    ]),
    lower: chamferedProfile([
      [-half * .99, cuff * .76, cuff * depth * .72, corner * .52],
      [-half * .88, cuff, cuff * depth, corner * .64],
      [-half * .49, joint * taper.lower, joint * depth * taper.lower, corner * .76, taper.offset],
      [0, joint * .92, joint * depth * .94, corner * .72],
      [joint * .66, joint * .59, joint * depth * .62, corner * .55],
    ]),
  };
}

export function blockyGrip(width: number, length: number, depth: number, right: boolean) {
  const thumbSide = right ? -1 : 1;
  const palm = chamferedProfile([
    [-length, width * .72, depth * .67, width * .22, depth * .27],
    [-length * .79, width, depth, width * .28, depth * .23],
    [-length * .37, width * .92, depth * .9, width * .32],
    [length * .20, width * .62, depth * .67, width * .24],
  ]);
  const thumb = chamferedProfile([
    [-length * .81, width * .17, depth * .25, width * .07, depth * .78, thumbSide * width * .66],
    [-length * .61, width * .30, depth * .47, width * .12, depth * .74, thumbSide * width * .84],
    [-length * .24, width * .19, depth * .36, width * .09, depth * .52, thumbSide * width * .68],
  ]);
  const geometry = mergeParts([{ geo: palm }, { geo: thumb }]);
  palm.dispose();
  thumb.dispose();
  return geometry;
}

export function blockyBoot(
  floor: number, width: number, length: number, height: number, toe: number, ankle: number,
) {
  return chamferedProfile([
    [floor, width * .91, length * .94, width * .33, toe],
    [floor + height * .11, width, length, width * .34, toe],
    [floor + height * .26, width, length * .98, width * .32, toe],
    [floor + height * .41, width * .89, length * .89, width * .32, toe * .92],
    [floor + height * .72, ankle, length * .51, width * .29, toe * .18],
    [floor + height, ankle * 1.03, length * .48, width * .29],
  ]);
}
