/** Hierarchical motion in Blender axes: X forward, Y left, Z up. */
import type { Bone } from 'three';

export function poseBeast(bones: Record<string, Bone>, hip: number, stride: number, breathe: number, wind: number, strike: number, hurt: number, fall: number, lift: number) {
  const { body, head, mandible, tail } = bones;
  body.position.z = hip + 0.013 * breathe + 0.042 * Math.abs(stride) - 0.094 * wind - 0.1 * hurt - 0.35 * fall;
  body.rotation.set(1.52 * fall, 0.16 * wind - 0.06 * strike - 0.26 * hurt, 0.049 * stride);
  head.rotation.y = 0.04 * breathe - 0.41 * wind + 0.31 * strike;
  mandible.rotation.y = 0.08 + 0.03 * breathe + 0.54 * wind + 0.27 * strike;
  if (tail) {
    tail.rotation.z = 0.32 * breathe + 0.38 * stride;
    tail.rotation.y = 0.56 * wind - 0.3 * strike;
    for (const name of ['frontL', 'frontR', 'rearL', 'rearR']) {
      const front = name.startsWith('front');
      const step = (front === name.endsWith('L') ? 1 : -1) * stride;
      const reach = (front ? -1 : 1) * lift;
      bones[name].rotation.y = step * 0.53 + reach + (front ? 0.38 : -0.43) * wind;
      bones[name + 'Paw'].rotation.y = (front ? 1 : -1) * (0.65 * Math.max(0, step) + 0.55 * wind) - step * 0.28;
    }
  } else {
    // Alternate tripods. The forward pair fan out to brace while the geode opens.
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? 1 : -1;
      bones['spine' + side].rotation.x = -sign * (0.045 * breathe + 0.42 * wind + 0.22 * strike);
      for (const leg of ['front', 'middle', 'rear']) {
        const step = stride * (leg === 'middle' ? -1 : 1) * sign;
        const joint = bones[leg + side];
        joint.rotation.z = sign * (step * 0.33 + (leg === 'front' ? -0.23 * wind : 0));
        joint.rotation.x = sign * (0.19 * Math.max(0, step) + 0.21 * wind);
        bones[leg + side + 'Paw'].rotation.x = sign * (0.14 * Math.max(0, step) - 0.18 * wind);
      }
    }
    head.rotation.y += 0.15 * wind;
  }
}
