// 360° completo: encaixa fotos do teto e do chão na volta já montada.
import { bendAt, evenTones, fitTogether, flat, TONE_COLUMNS, TONE_ROWS, type Axes, type Bend, type Colors, type Eye, type Point, type Sampler, type Vector } from './bend';
import { appDisc, LOGO_DEGREES, markDisc } from './floorLogo';
import { writePano } from './gpano';
import { canvasToJpeg } from './image';
import { canvasOf, type Direction, type Ring } from './sweep';

const RAD = Math.PI / 180;
/** Raio da logo na base do chão, onde ficariam os pés. */
const LOGO_RADIUS = LOGO_DEGREES * RAD;
const MAX_PIXELS = 16_400_000;
/** Largura da emenda entre fotos do teto e do chão: mais perto de 1, mais estreita. */
const SEAM = 0.72;

export interface Shot extends Direction {
  photo: HTMLCanvasElement;
}

/** Para onde mirar em cada foto. */
export interface Goal {
  heading: number;
  pitch: number;
}

/** Eixos da câmera no mundo (leste, norte, alto): direita, cima e para onde olha. */
export function cameraAxes({ heading: h, pitch: p, roll: r }: Direction): Axes {
  const [sh, ch, sp, cp, sr, cr] = [Math.sin(h), Math.cos(h), Math.sin(p), Math.cos(p), Math.sin(r), Math.cos(r)];
  const x: Vector = [ch, -sh, 0];
  const y: Vector = [-sh * sp, -ch * sp, cp];
  return {
    right: [x[0] * cr - y[0] * sr, x[1] * cr - y[1] * sr, x[2] * cr - y[2] * sr],
    up: [x[0] * sr + y[0] * cr, x[1] * sr + y[1] * cr, x[2] * sr + y[2] * cr],
    look: [sh * cp, ch * cp, sp],
  };
}

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Onde uma direção aparece na foto, em alturas da foto a partir do centro. null = atrás da câmera. */
export function project(camera: Axes, heading: number, pitch: number, focal: number): { x: number; y: number } | null {
  const d: Vector = [Math.sin(heading) * Math.cos(pitch), Math.cos(heading) * Math.cos(pitch), Math.sin(pitch)];
  const z = dot(d, camera.look);
  if (z < 0.1) return null;
  return { x: (focal * dot(d, camera.right)) / z, y: (focal * dot(d, camera.up)) / z };
}

/**
 * Escolhe as fotos do teto e do chão para a lente medida: fileiras em volta, com
 * sobra entre elas e com a volta, no menor número que não deixe buraco.
 */
export function planShots(focal: number, aspect: number, top: number, bottom: number, sign: number, from: number): Goal[] {
  const GRID = 2; // graus
  const MARGIN = 0.05; // sobra para a mira imperfeita
  /** Alturas (de 2 em 2 graus) que a fileira cobre em toda a volta. */
  const rowCover = (pitch: number, n: number) => {
    const cameras = Array.from({ length: n }, (_, i) => cameraAxes({ heading: (i * 2 * Math.PI) / n, pitch: pitch * RAD, roll: 0 }));
    return Array.from({ length: 90 / GRID + 1 }, (_, i) =>
      [0, 0.2, 0.4, 0.6, 0.8, 1].every((t) =>
        cameras.some((camera) => {
          const p = project(camera, (t * Math.PI) / n, i * GRID * RAD, focal);
          return p !== null && Math.abs(p.x) < aspect / 2 - MARGIN && Math.abs(p.y) < 0.5 - MARGIN;
        }),
      ),
    );
  };
  const rows = [4, 5, 6, 8, 10, 12].flatMap((n) => Array.from({ length: 23 }, (_, i) => 32 + i * 2).map((pitch) => ({ n, pitch, cover: rowCover(pitch, n) })));
  type Row = (typeof rows)[number];
  const side = (edge: number, end: number): Row[] => {
    let best: Row[] = [];
    let least = Infinity;
    const search = (start: number, chosen: Row[], count: number) => {
      for (const row of rows) {
        const total = count + row.n;
        if (total >= least) continue;
        let reached = Math.max(0, Math.floor(start / GRID));
        if (!row.cover[reached]) continue;
        while (row.cover[reached + 1]) reached++;
        const degrees = reached * GRID;
        if (degrees >= end) [best, least] = [[...chosen, row], total];
        else if (degrees > start + 8 && chosen.length < 2) search(degrees - 6, [...chosen, row], total);
      }
    };
    search(edge / RAD - 11, [], 0);
    // Volta estreita demais para o plano: cobre o que der, o resto é preenchido.
    return best.length ? best : rows.filter((r) => (r.n === 8 && r.pitch === 46) || (r.n === 4 && r.pitch === 74));
  };
  let heading = from;
  const aim = (list: Row[], up: number) =>
    list.flatMap(({ n, pitch }) => {
      const goals = Array.from({ length: n }, (_, i) => ({ heading: heading + (sign * i * 2 * Math.PI) / n, pitch: up * pitch * RAD }));
      heading = goals.at(-1)!.heading;
      return goals;
    });
  // No chão a logo esconde a base.
  return [...aim(side(top, 90), 1), ...aim(side(-bottom, 90 - LOGO_RADIUS / RAD + 5), -1)];
}

interface Pixels { width: number; height: number; data: Uint8ClampedArray<ArrayBufferLike> }
function pixelsOf(source: HTMLCanvasElement, width: number): Pixels {
  // Reduz em duas etapas: de uma vez só, sobraria serrilhado.
  const half = canvasOf(Math.max(width, source.width / 4), (Math.max(width, source.width / 4) * source.height) / source.width);
  half.ctx.drawImage(source, 0, 0, half.canvas.width, half.canvas.height);
  const small = canvasOf(width, (width * source.height) / source.width);
  small.ctx.drawImage(half.canvas, 0, 0, small.canvas.width, small.canvas.height);
  return small.ctx.getImageData(0, 0, small.canvas.width, small.canvas.height);
}

interface Match { heading: number; pitch: number; gray: number }

/** Corrige a posição da foto comparando com o que já está montado, e mede a diferença de luz. */
export function alignShot(shot: Direction, photo: Pixels, focal: number, points: Match[]): { pose: Direction; light: number } {
  const { width: w, height: h, data } = photo;
  const at = (camera: Axes, m: Match): number => {
    const p = project(camera, m.heading, m.pitch, focal);
    if (!p) return -1;
    const x = Math.round(p.x * h + w / 2);
    const y = Math.round(h / 2 - p.y * h);
    return x < 1 || y < 1 || x >= w - 1 || y >= h - 1 ? -1 : (y * w + x) * 4;
  };
  const base = cameraAxes(shot);
  const seen = points.filter((m) => at(base, m) >= 0);
  const score = (pose: Direction) => {
    const camera = cameraAxes(pose);
    let n = 0;
    let sum = 0;
    let squares = 0;
    for (const m of seen) {
      const i = at(camera, m);
      if (i < 0) continue;
      const d = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 - m.gray;
      n++;
      sum += d;
      squares += d * d;
    }
    // Perder pontos pela borda não pode parecer uma melhora.
    return n < seen.length * 0.6 ? Infinity : squares / n - (sum / n) ** 2 + (1 - n / seen.length) * 20;
  };

  let pose = { ...shot };
  const mean = seen.reduce((s, m) => s + m.gray, 0) / Math.max(1, seen.length);
  const contrast = seen.reduce((s, m) => s + (m.gray - mean) ** 2, 0) / Math.max(1, seen.length);
  // Parede lisa: não há o que comparar, fica com o sensor.
  if (seen.length >= 250 && contrast > 12) {
    let best = score(pose);
    for (let dh = -6; dh <= 6; dh++) {
      for (let dp = -4; dp <= 4; dp++) {
        const next = { ...shot, heading: shot.heading + (dh * RAD) / Math.cos(shot.pitch), pitch: shot.pitch + dp * RAD };
        const s = score(next);
        if (s < best) [best, pose] = [s, next];
      }
    }
    for (const step of [0.6, 0.3, 0.15, 0.08]) {
      for (let round = 0; round < 4; round++) {
        const before = best;
        for (const key of ['heading', 'pitch', 'roll'] as const) {
          for (const side of [-1, 1]) {
            const next = { ...pose, [key]: pose[key] + side * step * RAD };
            if (Math.abs(next.roll - shot.roll) > 4 * RAD) continue;
            const s = score(next);
            if (s < best) [best, pose] = [s, next];
          }
        }
        if (best === before) break;
      }
    }
  }

  // Quanto clarear para ficar como a vizinhança.
  const camera = cameraAxes(pose);
  let mine = 0;
  let around = 0;
  for (const m of seen) {
    const i = at(camera, m);
    if (i < 0) continue;
    mine += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
    around += m.gray;
  }
  return { pose, light: mine > 0 ? Math.max(0.65, Math.min(1.5, around / mine)) : 1 };
}

interface Placed { photo: Pixels; axes: Axes; bend?: Bend }

/** Cinza da foto em qualquer ponto, em alturas a partir do centro. */
function graySampler({ width: w, height: h, data }: Pixels): Sampler {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  return (x, y) => {
    const px = x * h + w / 2 - 0.5;
    const py = y * h + h / 2 - 0.5;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) return NaN;
    const s = px - ix;
    const t = py - iy;
    const o = iy * w + ix;
    return (gray[o] * (1 - s) + gray[o + 1] * s) * (1 - t) + (gray[o + w] * (1 - s) + gray[o + w + 1] * s) * t;
  };
}

/** O que já foi montado, em tamanho pequeno: serve de referência para a próxima foto. */
class Mosaic {
  readonly width = 2048;
  readonly height = 1024;
  readonly scale = 2048 / (2 * Math.PI);
  private data = new Uint8ClampedArray(this.width * this.height * 3);
  private filled = new Uint8Array(this.width * this.height);
  private sines = Float32Array.from({ length: this.width }, (_, x) => Math.sin((x + 0.5) / this.scale - Math.PI));
  private cosines = Float32Array.from({ length: this.width }, (_, x) => Math.cos((x + 0.5) / this.scale - Math.PI));

  addRing(ring: Ring) {
    const small = pixelsOf(ring.canvas, this.width);
    const offset = Math.round((Math.PI / 2 - ring.top) * this.scale);
    const skip = Math.round(2 * RAD * this.scale); // a beirada da volta pode ter linhas repetidas
    for (let y = skip; y < small.height - skip; y++) {
      for (let x = 0; x < this.width; x++) this.set(x, y + offset, small.data, (y * small.width + x) * 4);
    }
  }

  private set(x: number, y: number, from: Uint8ClampedArray, i: number) {
    const o = y * this.width + x;
    if (y < 0 || y >= this.height || this.filled[o]) return;
    this.filled[o] = 1;
    this.data.set([from[i], from[i + 1], from[i + 2]], o * 3);
  }

  /** Cinza do que já está montado numa direção. NaN = ainda vazio. */
  grayAt([east, north, high]: Vector): number {
    const heading = Math.atan2(east, north);
    const pitch = Math.atan2(high, Math.hypot(east, north));
    const x = (heading + Math.PI) * this.scale - 0.5;
    const y = (Math.PI / 2 - pitch) * this.scale - 0.5;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (iy < 0 || iy >= this.height - 1) return NaN;
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const o = (iy + (k >> 1)) * this.width + ((((ix + (k & 1)) % this.width) + this.width) % this.width);
      if (!this.filled[o]) return NaN;
      const weight = (k & 1 ? x - ix : 1 - x + ix) * (k >> 1 ? y - iy : 1 - y + iy);
      sum += weight * (this.data[o * 3] * 0.3 + this.data[o * 3 + 1] * 0.59 + this.data[o * 3 + 2] * 0.11);
    }
    return sum;
  }

  /** Percorre os pontos que a foto enxerga. */
  private each({ axes, photo, bend }: Placed, focal: number, step: number, visit: (x: number, y: number, heading: number, pitch: number, index: number) => void) {
    const { right, up, look } = axes;
    const center = Math.asin(Math.max(-1, Math.min(1, look[2])));
    const { width: w, height: h } = photo;
    const move = new Float32Array(2);
    // Longe do centro da foto não há o que visitar: pula as linhas de uma vez.
    const reach = Math.atan(Math.hypot(0.5, w / h / 2) / focal) + 0.02;
    for (let y = 0; y < this.height; y += step) {
      const pitch = Math.PI / 2 - (y + 0.5) / this.scale;
      if (Math.abs(pitch - center) > reach) continue;
      const cos = Math.cos(pitch);
      const sin = Math.sin(pitch);
      const jump = step === 1 ? 1 : Math.max(step, Math.min(128, Math.round(step / cos))); // perto do polo os pontos se amontoam
      for (let x = 0; x < this.width; x += jump) {
        const east = this.sines[x] * cos;
        const north = this.cosines[x] * cos;
        const z = east * look[0] + north * look[1] + sin * look[2];
        if (z < 0.1) continue;
        let px = ((east * right[0] + north * right[1] + sin * right[2]) * focal * h) / z + w / 2;
        if (px < 2 || px >= w - 2) continue;
        let py = h / 2 - ((east * up[0] + north * up[1] + sin * up[2]) * focal * h) / z;
        if (py < 2 || py >= h - 2) continue;
        if (bend) {
          bendAt(bend, px / w, py / h, move);
          px += move[0] * h;
          py += move[1] * h;
          if (px < 2 || py < 2 || px >= w - 2 || py >= h - 2) continue;
        }
        visit(x, y, (x + 0.5) / this.scale - Math.PI, pitch, ((py | 0) * w + (px | 0)) * 4);
      }
    }
  }

  points(shot: Placed, focal: number): Match[] {
    const list: Match[] = [];
    this.each(shot, focal, 4, (x, y, heading, pitch) => {
      const o = y * this.width + x;
      if (!this.filled[o]) return;
      const [r, g, b] = this.data.subarray(o * 3, o * 3 + 3);
      list.push({ heading, pitch, gray: r * 0.3 + g * 0.59 + b * 0.11 });
    });
    const every = Math.max(1, list.length / 1800);
    return Array.from({ length: Math.floor(list.length / every) }, (_, i) => list[Math.floor(i * every)]);
  }

  add(shot: Placed, focal: number) {
    this.each(shot, focal, 1, (x, y, _h, _p, index) => this.set(x, y, shot.photo.data, index));
  }
}

/** Multiplica as cores da foto pelos valores da grade. */
function applyTones({ width: w, height: h, data }: Pixels, tones: Float32Array[]) {
  const line = new Float32Array(TONE_COLUMNS * 3);
  for (let y = 0; y < h; y++) {
    const v = (y / (h - 1)) * (TONE_ROWS - 1);
    const row = Math.min(TONE_ROWS - 2, Math.floor(v));
    for (let k = 0; k < TONE_COLUMNS; k++) {
      for (let c = 0; c < 3; c++) line[k * 3 + c] = tones[c][row * TONE_COLUMNS + k] * (1 - v + row) + tones[c][(row + 1) * TONE_COLUMNS + k] * (v - row);
    }
    for (let x = 0; x < w; x++) {
      const u = (x / (w - 1)) * (TONE_COLUMNS - 1);
      const column = Math.min(TONE_COLUMNS - 2, Math.floor(u));
      const t = u - column;
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] *= line[column * 3 + c] * (1 - t) + line[column * 3 + 3 + c] * t;
    }
  }
}

/** Cor média em volta de um ponto da imagem já reduzida. Área estourada não serve de comparação. */
function colorAt({ width: w, height: h, data }: Pixels, x: number, y: number): Vector | null {
  if (x < 0 || y < 0 || x >= w || y >= h) return null;
  const i = ((y | 0) * w + (x | 0)) * 4;
  return Math.max(data[i], data[i + 1], data[i + 2]) > 248 ? null : [data[i], data[i + 1], data[i + 2]];
}

/** Preenche o que nenhuma foto cobriu com as cores em volta, desfocadas. */
function fillHoles(ctx: CanvasRenderingContext2D) {
  const { canvas } = ctx;
  let source: HTMLCanvasElement = canvas;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  const layers: HTMLCanvasElement[] = [];
  for (let width = 512; width >= 4; width /= 2) {
    const small = canvasOf(width, width / 2);
    small.ctx.imageSmoothingQuality = 'high';
    small.ctx.drawImage(source, 0, 0, width, width / 2);
    const image = small.ctx.getImageData(0, 0, width, width / 2);
    for (let i = 3; i < image.data.length; i += 4) if (image.data[i] > 8) image.data[i] = 255;
    small.ctx.putImageData(image, 0, 0);
    layers.push((source = small.canvas));
  }
  for (const layer of layers) ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}

/**
 * Pinta as fotos nas linhas `first` a `last` da imagem final, no processador e
 * aos poucos: pela placa de vídeo, um celular fraco pode travar e perder tudo.
 */
async function paint(target: CanvasRenderingContext2D, photos: Placed[], focal: number, first: number, last: number, fade: [number, number] | null) {
  const width = target.canvas.width;
  const scale = width / (2 * Math.PI);
  const cameras = photos.map(({ photo, axes, bend }) => {
    const { right, up, look } = axes;
    // A parte que só depende da coluna é calculada uma vez.
    const columns = [right, up, look].map((axis) => Float32Array.from({ length: width }, (_, x) => {
      const yaw = (x + 0.5) / scale - Math.PI;
      return Math.sin(yaw) * axis[0] + Math.cos(yaw) * axis[1];
    }));
    const { width: w, height: h } = photo;
    return { w, h, right, up, look, columns, data: photo.data, bend, px: 0, py: 0, edge: 0 };
  });

  const move = new Float32Array(2);
  let pause = performance.now();
  for (let y0 = first; y0 < last; y0 += 16) {
    const rows = Math.min(16, last - y0);
    const tile = target.getImageData(0, y0, width, rows);
    const out = tile.data;
    for (let row = 0; row < rows; row++) {
      const pitch = Math.PI / 2 - (y0 + row + 0.5) / scale;
      const t = fade ? Math.max(0, Math.min(1, (Math.abs(pitch) - fade[0]) / (fade[1] - fade[0]))) : 1;
      const cover = t * t * (3 - 2 * t);
      if (!cover) continue;
      const cos = Math.cos(pitch);
      const sin = Math.sin(pitch);
      for (let x = 0; x < width; x++) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let sum = 0;
        let inner = 0;
        for (const c of cameras) {
          c.edge = 0;
          const z = cos * c.columns[2][x] + sin * c.look[2];
          if (z < 0.05) continue;
          let px = ((cos * c.columns[0][x] + sin * c.right[2]) * focal * c.h) / z + c.w / 2 - 0.5;
          if (px < 0 || px >= c.w - 1) continue;
          let py = c.h / 2 - ((cos * c.columns[1][x] + sin * c.up[2]) * focal * c.h) / z - 0.5;
          if (py < 0 || py >= c.h - 1) continue;
          if (c.bend) {
            bendAt(c.bend, px / c.w, py / c.h, move);
            px += move[0] * c.h;
            py += move[1] * c.h;
            if (px < 0 || py < 0 || px >= c.w - 1 || py >= c.h - 1) continue;
          }
          c.px = px;
          c.py = py;
          c.edge = Math.min(px, c.w - 1 - px) * (2 / c.w) * Math.min(py, c.h - 1 - py) * (2 / c.h) + 1e-6;
          if (c.edge > inner) inner = c.edge;
        }
        // Vale a foto que vê o ponto mais no meio. As outras só entram perto da
        // divisa: misturar fotos inteiras deixa a imagem dobrada.
        for (const c of cameras) {
          const near = c.edge / inner - SEAM;
          if (!(near > 0)) continue;
          const weight = near * near;
          const ix = c.px | 0;
          const iy = c.py | 0;
          const fx = c.px - ix;
          const fy = c.py - iy;
          const i = (iy * c.w + ix) * 4;
          const j = i + c.w * 4;
          const w00 = (1 - fx) * (1 - fy) * weight;
          const w10 = fx * (1 - fy) * weight;
          const w01 = (1 - fx) * fy * weight;
          const w11 = fx * fy * weight;
          const d = c.data;
          r += (d[i] * w00 + d[i + 4] * w10 + d[j] * w01 + d[j + 4] * w11);
          g += (d[i + 1] * w00 + d[i + 5] * w10 + d[j + 1] * w01 + d[j + 5] * w11);
          b += (d[i + 2] * w00 + d[i + 6] * w10 + d[j + 2] * w01 + d[j + 6] * w11);
          a += d[i + 3] * w00 + d[i + 7] * w10 + d[j + 3] * w01 + d[j + 7] * w11;
          sum += weight;
        }
        if (!sum) continue;
        const o = (row * width + x) * 4;
        // Sobre a volta, some aos poucos também na beirada da foto; no vazio, vale inteira.
        const mix = out[o + 3] < 255 ? 1 : ((fade ? cover * Math.min(1, inner * 6) : 1) * a) / sum / 255;
        out[o] += (r / sum - out[o]) * mix;
        out[o + 1] += (g / sum - out[o + 1]) * mix;
        out[o + 2] += (b / sum - out[o + 2]) * mix;
        out[o + 3] = 255;
      }
    }
    target.putImageData(tile, 0, y0);
    if (performance.now() - pause > 60) {
      await new Promise((done) => setTimeout(done)); // deixa a tela respirar
      pause = performance.now();
    }
  }
}

export async function composeSphere(ring: Ring, shots: Shot[]): Promise<Blob> {
  const width = Math.floor(Math.min(ring.canvas.width, Math.sqrt(MAX_PIXELS * 2)) / 2) * 2;
  const height = width / 2;
  const scale = width / (2 * Math.PI);
  const zoom = width / ring.canvas.width;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(ring.canvas, 0, Math.round((Math.PI / 2 - ring.top) * scale), width, Math.round(ring.canvas.height * zoom));

  const tinyRing = pixelsOf(ring.canvas, 256);
  for (const upper of [true, false]) {
    const placed: (Placed & Eye & { colors: Colors<Point> })[] = [];
    const mosaic = new Mosaic();
    mosaic.addRing(ring);
    const around = new Mosaic(); // só a volta, que não se mexe
    around.addRing(ring);
    for (const shot of shots) {
      if (shot.pitch > 0 !== upper) continue;
      // Cada foto se encaixa na volta e nas que já entraram.
      const small = pixelsOf(shot.photo, Math.round((400 * shot.photo.width) / shot.photo.height));
      const start = { heading: shot.heading - ring.first, pitch: shot.pitch, roll: shot.roll };
      const points = mosaic.points({ photo: small, axes: cameraAxes(start) }, ring.focal);
      const { pose, light } = alignShot(start, small, ring.focal, points);
      const axes = cameraAxes(pose);
      const tiny = pixelsOf(shot.photo, 36);
      const { width: w, height: h } = shot.photo;
      const photo = shot.photo.getContext('2d')!.getImageData(0, 0, w, h);
      shot.photo.width = 0; // libera a memória
      const colors: Colors<Point> = ([x, y]) => colorAt(tiny, x * tiny.height + tiny.width / 2, (y + 0.5) * tiny.height);
      placed.push({ photo, axes, gray: graySampler(small), colors, bend: flat() });
      for (let i = 0; i < small.data.length; i++) if (i % 4 < 3) small.data[i] *= light;
      mosaic.add({ photo: small, axes }, ring.focal);
      await new Promise((r) => setTimeout(r));
    }
    if (!placed.length) continue;
    const aspect = placed[0].photo.width / placed[0].photo.height;
    await fitTogether(placed, (ray) => around.grayAt(ray), aspect, ring.focal);
    const tones = evenTones(placed, ([east, north, high]) => {
      const angle = Math.atan2(high, Math.hypot(east, north));
      if (angle > ring.top - 2 * RAD || angle < ring.bottom + 2 * RAD) return null;
      return colorAt(tinyRing, ((Math.atan2(east, north) + Math.PI) / (2 * Math.PI)) * tinyRing.width, ((ring.top - angle) / (ring.top - ring.bottom)) * tinyRing.height);
    }, aspect, ring.focal);
    placed.forEach(({ photo }, i) => applyTones(photo, tones[i]));
    const edge = upper ? ring.top : -ring.bottom;
    const fade: [number, number] = [edge - 9 * RAD, edge - 2 * RAD];
    const line = (pitch: number) => Math.round((Math.PI / 2 - pitch) * scale);
    await paint(ctx, placed, ring.focal, upper ? 0 : line(-fade[0]), upper ? line(fade[0]) : height, fade);
  }
  fillHoles(ctx);
  const disc = await appDisc();
  const logo: Placed = { photo: disc.getContext('2d')!.getImageData(0, 0, disc.width, disc.height), axes: cameraAxes({ heading: 0, pitch: -Math.PI / 2, roll: 0 }) };
  await paint(ctx, [logo], 0.5 / Math.tan(LOGO_RADIUS), Math.round((Math.PI - LOGO_RADIUS * 1.5) * scale), height, null);
  const photo = writePano(await canvasToJpeg(canvas, 0.93), { fullWidth: width, fullHeight: height, croppedWidth: width, croppedHeight: height, croppedX: 0, croppedY: 0 });
  markDisc(photo);
  return photo;
}
