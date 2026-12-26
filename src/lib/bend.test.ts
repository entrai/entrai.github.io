import { describe, expect, it } from 'vitest';
import { bendAt, evenTones, findDetails, fitTogether, flat, type Eye, type Vector } from './bend';
import { fitSlices, shiftAt } from './ringfit';
import { cameraAxes } from './sphere';

const RAD = Math.PI / 180;
const ASPECT = 9 / 16;
const FOCAL = 0.5;
/** Desenho com detalhes em todas as direções. */
const scene = ([x, y, z]: Vector) => 128 + 40 * Math.sin(x * 26 + z * 5) + 35 * Math.sin(y * 34 - z * 7) + 25 * Math.sin(z * 38 + x * 4);
const ray = (axes: ReturnType<typeof cameraAxes>, x: number, y: number): Vector => {
  const d = [0, 1, 2].map((k) => axes.right[k] * x - axes.up[k] * y + axes.look[k] * FOCAL);
  const n = Math.hypot(...d);
  return d.map((v) => v / n) as Vector;
};
const photoOf = (heading: number, pitch: number) => {
  const axes = cameraAxes({ heading: heading * RAD, pitch: pitch * RAD, roll: 0 });
  return (x: number, y: number) => (Math.abs(x) > ASPECT / 2 || Math.abs(y) > 0.5 ? NaN : scene(ray(axes, x, y)));
};

describe('encaixe fino do teto e do chão', () => {
  it('acha o mesmo detalhe mesmo com outra luz', () => {
    const draw = (x: number, y: number) => 100 + 50 * Math.sin(x * 40) * Math.cos(y * 33) + 20 * Math.sin((x + y) * 25);
    const details = findDetails((x, y) => 0.7 * draw(x - 0.02, y + 0.012), draw, ASPECT);
    expect(details.length).toBeGreaterThan(80);
    for (const { from, to } of details) {
      expect(to[0] - from[0]).toBeCloseTo(0.02, 2);
      expect(to[1] - from[1]).toBeCloseTo(-0.012, 2);
    }
  });

  it('parede lisa não puxa a foto', () => {
    expect(findDetails(() => 120, () => 90, ASPECT)).toEqual([]);
  });

  it('corrige todas as fotos juntas a partir de miras erradas', async () => {
    const wrong = [[2, -1], [-1.5, 1.5], [1, 2]];
    const eyes: Eye[] = [0, 45, 90].map((heading, i) => ({
      gray: photoOf(heading, 45),
      axes: cameraAxes({ heading: (heading + wrong[i][0]) * RAD, pitch: (45 + wrong[i][1]) * RAD, roll: 0 }),
      bend: flat(),
    }));
    await fitTogether(eyes, (d) => (Math.asin(d[2]) < 30 * RAD ? scene(d) : NaN), ASPECT, FOCAL);
    eyes.forEach((eye, i) => {
      const truth = cameraAxes({ heading: i * 45 * RAD, pitch: 45 * RAD, roll: 0 }).look;
      // O que está no centro da foto aparece onde deve, somando giro e deformação.
      const [dx, dy] = bendAt(eye.bend, 0.5, 0.5, new Float32Array(2));
      const shown = ray(eye.axes, -dx, -dy);
      expect(Math.acos(Math.min(1, shown[0] * truth[0] + shown[1] * truth[1] + shown[2] * truth[2])) / RAD).toBeLessThan(0.5);
    });
  }, 30_000);

  it('iguala a luz de uma foto escura à da volta', () => {
    const eye = { gray: () => NaN, axes: cameraAxes({ heading: 0, pitch: 0.7, roll: 0 }), bend: flat(), colors: (): Vector => [60, 60, 60] };
    const [tones] = evenTones([eye], () => [120, 120, 120], ASPECT, FOCAL);
    for (const v of tones[0]) expect(v).toBeCloseTo(126 / 66, 1);
  });
});

it('tira o degrau de uma fatia que subiu com o tremor da mão', async () => {
  const focal = 300;
  const [width, height] = [40, 640];
  const lift = 0.5 * RAD; // a fatia 4 foi tirada mais alta do que o sensor disse
  const views = Array.from({ length: 9 }, (_, k) => {
    const heading = k * 2.7 * RAD;
    const data = Float32Array.from({ length: width * height }, (_, i) => {
      const h = heading + Math.atan(((i % width) + 0.5 - width / 2) / focal);
      const p = Math.atan((height / 2 - Math.floor(i / width) - 0.5) / focal) + (k === 4 ? lift : 0);
      return 128 + 50 * Math.sin(p * 40 + h * 6) + 40 * Math.sin(h * 50 + p * 9);
    });
    return { heading, pitch: 0, gray: { width, height, data } };
  });
  const shifts = await fitSlices(views, focal, false, 0.7, -0.7);
  const jump = shiftAt(shifts[4].y, 0.5) - (shiftAt(shifts[3].y, 0.5) + shiftAt(shifts[5].y, 0.5)) / 2;
  // Corrige a maior parte; o resto é a cautela que evita puxar por engano uma linha reta.
  expect(jump / RAD).toBeLessThan(-0.35);
  expect(jump / RAD).toBeGreaterThan(-0.55);
  expect(Math.abs(shiftAt(shifts[4].x, 0.5)) / RAD).toBeLessThan(0.1);
});
