// Encaixe fino das fotos do teto e do chão. O celular gira em volta do corpo, e
// não de um ponto só: o que está perto muda de lugar de uma foto para outra e
// girar as fotos não basta. Aqui se procura o mesmo detalhe em cada par de fotos
// e todas cedem um pouco ao mesmo tempo, como tecidos, até os detalhes casarem.

/** Quanto deslocar cada ponto da foto, numa grade. Em alturas da foto. */
export interface Bend {
  columns: number;
  rows: number;
  dx: Float32Array;
  dy: Float32Array;
}

const COLUMNS = 9;
const ROWS = 13;
/** Até onde procurar, e o primeiro passo. */
const REACH = 0.07;
const STEP = 0.01;
/** Pedacinho comparado em volta de cada nó: metade do lado e pontos por lado. */
const PATCH = 0.05;
const SIDE = 11;
/** Rigidez: vizinhos querem andar juntos, e longe de qualquer vizinha a foto volta ao lugar. */
const STIFF = 260;
const REST = 6;

/** Cinza da foto no ponto (alturas a partir do centro, y para baixo). NaN = fora. */
export type Sampler = (x: number, y: number) => number;

/** 0 = igual, 1 = nada a ver. Ignora diferença de luz. */
function compare(points: Float32Array, other: (k: number) => number): number {
  let n = 0;
  let a = 0;
  let b = 0;
  let aa = 0;
  let bb = 0;
  let ab = 0;
  for (let k = 0; k < points.length; k++) {
    const u = points[k];
    const v = other(k);
    if (u !== u || v !== v) continue; // NaN: fora da foto
    n++;
    a += u;
    b += v;
    aa += u * u;
    bb += v * v;
    ab += u * v;
  }
  if (n < points.length * 0.25) return 0.6;
  const va = aa / n - (a / n) ** 2;
  const vb = bb / n - (b / n) ** 2;
  return 1 - (ab / n - (a / n) * (b / n)) / Math.sqrt((va + 2) * (vb + 2));
}

/** Um detalhe visto dos dois lados: em `from` na referência e em `to` na foto. */
interface Detail { from: Point; to: Point; weight: number; grip: Grip }
/** Uma linha reta só diz o quanto a foto saiu para o lado dela: ao longo da linha, tudo casa. */
interface Grip { across: Point; along: number }

/** Direção em que o desenho muda, e quanto ele também muda na outra (0 = linha reta, 1 = canto). */
function gripOf(points: Float32Array): Grip {
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (let j = 1; j < SIDE - 1; j++) {
    for (let i = 1; i < SIDE - 1; i++) {
      const gx = points[j * SIDE + i + 1] - points[j * SIDE + i - 1];
      const gy = points[(j + 1) * SIDE + i] - points[(j - 1) * SIDE + i];
      if (gx !== gx || gy !== gy) continue;
      xx += gx * gx;
      xy += gx * gy;
      yy += gy * gy;
    }
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const spread = Math.hypot(xx - yy, 2 * xy);
  const [strong, weak] = [(xx + yy + spread) / 2, (xx + yy - spread) / 2];
  return { across: [Math.cos(angle), Math.sin(angle)], along: Math.min(1, (4 * weak) / (strong + 1)) };
}

/** Procura na foto os detalhes de `reference`, que mostra a outra imagem do ponto de vista dela. */
export function findDetails(photo: Sampler, reference: Sampler, aspect: number): Detail[] {
  const count = COLUMNS * ROWS;
  const dx = new Float32Array(count);
  const dy = new Float32Array(count);
  const patches: ({ x: number; y: number; points: Float32Array; mean: number; spread: number; weight: number } | null)[] = [];
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLUMNS; i++) {
      const x = (i / (COLUMNS - 1) - 0.5) * aspect;
      const y = j / (ROWS - 1) - 0.5;
      const points = new Float32Array(SIDE * SIDE);
      let [n, sum, squares] = [0, 0, 0];
      for (let k = 0; k < points.length; k++) {
        const v = reference(x + ((k % SIDE) / (SIDE - 1) - 0.5) * 2 * PATCH, y + (Math.floor(k / SIDE) / (SIDE - 1) - 0.5) * 2 * PATCH);
        points[k] = v;
        if (Number.isNaN(v)) continue;
        n++;
        sum += v;
        squares += v * v;
      }
      const variance = n ? squares / n - (sum / n) ** 2 : 0;
      // Parede lisa não opina; quem tem desenho puxa os vizinhos.
      patches.push(n > points.length * 0.35 && variance > 4 ? { x, y, points, mean: sum / n, spread: variance, weight: (n / points.length) * (variance / (variance + 60)) } : null);
    }
  }
  if (patches.filter(Boolean).length < 4) return [];

  const mismatch = (p: NonNullable<(typeof patches)[number]>, ox: number, oy: number) =>
    compare(p.points, (k) => photo(p.x + ox + ((k % SIDE) / (SIDE - 1) - 0.5) * 2 * PATCH, p.y + oy + (Math.floor(k / SIDE) / (SIDE - 1) - 0.5) * 2 * PATCH));

  /** Quanto custa discordar dos vizinhos. */
  const tension = (o: number, x: number, y: number): number => {
    const i = o % COLUMNS;
    let cost = REST * (x * x + y * y);
    if (i > 0) cost += STIFF * ((x - dx[o - 1]) ** 2 + (y - dy[o - 1]) ** 2);
    if (i < COLUMNS - 1) cost += STIFF * ((x - dx[o + 1]) ** 2 + (y - dy[o + 1]) ** 2);
    if (o >= COLUMNS) cost += STIFF * ((x - dx[o - COLUMNS]) ** 2 + (y - dy[o - COLUMNS]) ** 2);
    if (o < count - COLUMNS) cost += STIFF * ((x - dx[o + COLUMNS]) ** 2 + (y - dy[o + COLUMNS]) ** 2);
    return cost;
  };
  const settle = (o: number) => {
    // Sem desenho: fica na média dos vizinhos.
    const i = o % COLUMNS;
    let [n, x, y] = [REST / STIFF, 0, 0];
    for (const q of [i > 0 ? o - 1 : -1, i < COLUMNS - 1 ? o + 1 : -1, o - COLUMNS, o + COLUMNS]) {
      if (q < 0 || q >= count) continue;
      n++;
      x += dx[q];
      y += dy[q];
    }
    dx[o] = x / n;
    dy[o] = y / n;
  };

  // Primeiro grosso, com todas as opções de cada nó na mesa; depois fino, em volta do que ganhou.
  const span = Math.round(REACH / STEP);
  const wide = 2 * span + 1;
  // Os pontos do pedacinho distam um passo entre si: a foto é lida uma vez só para todas as opções.
  const block = SIDE + 2 * span;
  const table = patches.map((p) => {
    if (!p) return null;
    const area = Float32Array.from({ length: block * block }, (_, k) => photo(p.x + ((k % block) - (block - 1) / 2) * STEP, p.y + (Math.floor(k / block) - (block - 1) / 2) * STEP));
    return Float32Array.from({ length: wide * wide }, (_, k) => {
      const corner = Math.floor(k / wide) * block + (k % wide);
      return compare(p.points, (q) => area[corner + Math.floor(q / SIDE) * block + (q % SIDE)]);
    });
  });
  for (let round = 0; round < 12; round++) {
    for (let o = 0; o < count; o++) {
      const p = patches[o];
      const costs = table[o];
      if (!p || !costs) {
        settle(o);
        continue;
      }
      let best = Infinity;
      let chosen = 0;
      for (let k = 0; k < costs.length; k++) {
        const cost = p.weight * costs[k] + tension(o, ((k % wide) - span) * STEP, (Math.floor(k / wide) - span) * STEP) * Math.min(1, 0.15 + round * 0.12);
        if (cost < best) [best, chosen] = [cost, k];
      }
      dx[o] = ((chosen % wide) - span) * STEP;
      dy[o] = (Math.floor(chosen / wide) - span) * STEP;
    }
  }
  for (const step of [0.005, 0.0025, 0.0012, 0.0006]) {
    for (let round = 0; round < 3; round++) {
      for (let o = 0; o < count; o++) {
        const p = patches[o];
        if (!p) {
          settle(o);
          continue;
        }
        const [x, y] = [dx[o], dy[o]];
        let best = Infinity;
        for (let k = 0; k < 9; k++) {
          const nx = x + ((k % 3) - 1) * step;
          const ny = y + (Math.floor(k / 3) - 1) * step;
          const cost = p.weight * mismatch(p, nx, ny) + tension(o, nx, ny);
          if (cost < best) [best, dx[o], dy[o]] = [cost, nx, ny];
        }
      }
    }
  }
  return patches.flatMap((p, o) => {
    if (!p) return [];
    const miss = mismatch(p, dx[o], dy[o]);
    return miss < 0.35 ? [{ from: [p.x, p.y] as Point, to: [p.x + dx[o], p.y + dy[o]] as Point, weight: p.weight * (1 - miss), grip: gripOf(p.points) }] : [];
  });
}

export type Vector = [number, number, number];
export type Point = [number, number];
export interface Axes { right: Vector; up: Vector; look: Vector }
export interface Eye { axes: Axes; gray: Sampler; bend: Bend }

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vector): Vector => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
/** Direção no mundo de um ponto da foto (alturas a partir do centro, y para baixo), e o contrário. */
const rayOf = ({ right, up, look }: Axes, [x, y]: Point, focal: number): Vector =>
  unit([0, 1, 2].map((k) => right[k] * x - up[k] * y + look[k] * focal) as Vector);
function seen({ right, up, look }: Axes, ray: Vector, focal: number): Point | null {
  const z = dot(ray, look);
  return z < 0.1 ? null : [(focal * dot(ray, right)) / z, (-focal * dot(ray, up)) / z];
}

/** Gira `v` em torno de `w` (o tamanho é o ângulo). */
function rotate(v: Vector, w: Vector): Vector {
  const angle = Math.hypot(w[0], w[1], w[2]);
  if (angle < 1e-9) return v;
  const k = unit(w);
  const [c, s, p, d] = [Math.cos(angle), Math.sin(angle), cross(k, v), dot(k, v) * (1 - Math.cos(angle))];
  return [v[0] * c + p[0] * s + k[0] * d, v[1] * c + p[1] * s + k[1] * d, v[2] * c + p[2] * s + k[2] * d];
}

/** Resolve `m` w = `v`, com `m` simétrica [xx, xy, xz, yy, yz, zz]. */
function solve3([a, b, c, d, e, f]: number[], v: Vector): Vector {
  const [A, B, C] = [d * f - e * e, c * e - b * f, b * e - c * d];
  const det = a * A + b * B + c * C || 1;
  return [
    (A * v[0] + B * v[1] + C * v[2]) / det,
    (B * v[0] + (a * f - c * c) * v[1] + (b * c - a * e) * v[2]) / det,
    (C * v[0] + (b * c - a * e) * v[1] + (a * d - b * b) * v[2]) / det,
  ];
}

const GRID_COLUMNS = 11;
const GRID_ROWS = 17;
export const flat = (): Bend => ({ columns: GRID_COLUMNS, rows: GRID_ROWS, dx: new Float32Array(GRID_COLUMNS * GRID_ROWS), dy: new Float32Array(GRID_COLUMNS * GRID_ROWS) });
/** Rigidez do tecido: baixa, as retas ondulam; alta, sobram degraus nas emendas. */
const FABRIC = 0.5;

/** `a` na foto `i` e `b` na foto `j` são o mesmo detalhe. Sem `j`, ele está em `fixed`, na volta. */
interface Link { i: number; a: Point; j: number; b: Point; fixed: Vector | null; weight: number; grip: Grip }

/** Encaixa todas as fotos entre si e na volta, repartindo o erro. Altera `axes` e `bend` de cada uma. */
export async function fitTogether(eyes: Eye[], ring: (ray: Vector) => number, aspect: number, focal: number) {
  const links: Link[] = [];
  const corner = Math.atan(Math.hypot(0.5, aspect / 2) / focal);
  for (const [i, eye] of eyes.entries()) {
    for (const { from, to, weight, grip } of findDetails(eye.gray, (x, y) => ring(rayOf(eye.axes, [x, y], focal)), aspect)) {
      links.push({ i, a: to, j: -1, b: to, fixed: rayOf(eye.axes, from, focal), weight, grip });
    }
    for (let j = 0; j < i; j++) {
      const other = eyes[j];
      if (Math.acos(Math.min(1, dot(eye.axes.look, other.axes.look))) > corner * 1.7) continue;
      const view: Sampler = (x, y) => {
        const p = seen(other.axes, rayOf(eye.axes, [x, y], focal), focal);
        return p ? other.gray(p[0], p[1]) : NaN;
      };
      for (const { from, to, weight, grip } of findDetails(eye.gray, view, aspect)) {
        links.push({ i, a: to, j, b: seen(other.axes, rayOf(eye.axes, from, focal), focal)!, fixed: null, weight, grip });
      }
    }
    await new Promise((done) => setTimeout(done)); // deixa a tela respirar
  }
  const mine = eyes.map((_, i) => links.filter((l) => l.i === i || l.j === i));

  /** Tira do movimento de `u` até `t` a parte ao longo da linha. A direção dela está nos eixos da foto `i`. */
  const slide = (l: Link, u: Vector, t: Vector): Vector => {
    const { right, up } = eyes[l.i].axes;
    const line = [0, 1, 2].map((k) => -l.grip.across[1] * right[k] - l.grip.across[0] * up[k]) as Vector;
    const free = (dot(t, line) - dot(u, line)) * (1 - l.grip.along);
    return [t[0] - line[0] * free, t[1] - line[1] * free, t[2] - line[2] * free];
  };

  // Primeiro cada foto gira inteira. Sem detalhes que provem o contrário, fica onde estava.
  const turned = eyes.map((): Vector => [0, 0, 0]);
  const HOME = 0.6;
  for (let round = 0; round < 60; round++) {
    for (const [i, eye] of eyes.entries()) {
      const m = [HOME, 0, 0, HOME, 0, HOME];
      const v = turned[i].map((a) => -a * HOME) as Vector;
      for (const l of mine[i]) {
        const u = rayOf(eye.axes, l.i === i ? l.a : l.b, focal);
        const t = slide(l, u, l.fixed ?? (l.i === i ? rayOf(eyes[l.j].axes, l.b, focal) : rayOf(eyes[l.i].axes, l.a, focal)));
        const off = Math.hypot(u[0] - t[0], u[1] - t[1], u[2] - t[2]);
        const w = l.weight / (1 + (off / 0.03) ** 2);
        const c = cross(u, t);
        for (const k of [0, 1, 2]) v[k] += w * c[k];
        m[0] += w * (1 - u[0] * u[0]);
        m[1] -= w * u[0] * u[1];
        m[2] -= w * u[0] * u[2];
        m[3] += w * (1 - u[1] * u[1]);
        m[4] -= w * u[1] * u[2];
        m[5] += w * (1 - u[2] * u[2]);
      }
      const w = solve3(m, v);
      turned[i] = turned[i].map((a, k) => a + w[k]) as Vector;
      const { right, up, look } = eye.axes;
      eye.axes = { right: rotate(right, w), up: rotate(up, w), look: rotate(look, w) };
    }
  }

  // Depois cada uma se deforma, e os detalhes se encontram no meio do caminho.
  const move = new Float32Array(2);
  /** Onde a foto mostra hoje o que tem em `p`. */
  const shown = (eye: Eye, p: Point): Vector => {
    let at = p;
    for (let k = 0; k < 3; k++) {
      bendAt(eye.bend, at[0] / aspect + 0.5, at[1] + 0.5, move);
      at = [p[0] - move[0], p[1] - move[1]];
    }
    return rayOf(eye.axes, at, focal);
  };
  for (let round = 0; round < 40; round++) {
    const goals = links.map((l) => {
      const u = shown(eyes[l.i], l.a);
      const v = slide(l, u, l.fixed ?? shown(eyes[l.j], l.b));
      const off = Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
      const trust = l.weight / (1 + (off / 0.04) ** 2);
      const goal = l.fixed ? v : unit([u[0] + v[0], u[1] + v[1], u[2] + v[2]]);
      // Para a outra foto, o mesmo passo a partir de onde ela está.
      const w = l.fixed ? null : shown(eyes[l.j], l.b);
      return { goal, back: w && unit([w[0] + (u[0] - v[0]) / 2, w[1] + (u[1] - v[1]) / 2, w[2] + (u[2] - v[2]) / 2]), trust };
    });
    for (const [i, eye] of eyes.entries()) {
      const pulls: Pull[] = [];
      links.forEach((l, k) => {
        if (l.i !== i && l.j !== i) return;
        const p = l.i === i ? l.a : l.b;
        const at = seen(eye.axes, l.i === i ? goals[k].goal : goals[k].back!, focal);
        if (at) pulls.push({ u: at[0] / aspect + 0.5, v: at[1] + 0.5, want: [p[0] - at[0], p[1] - at[1]], trust: goals[k].trust });
      });
      relax(eye.bend.columns, eye.bend.rows, [eye.bend.dx, eye.bend.dy], pulls, FABRIC, 0.02);
    }
  }
}

/** Um puxão no tecido: no ponto (u, v), de 0 a 1, cada camada deveria valer `want`. */
interface Pull { u: number; v: number; want: number[]; trust: number }

/** Ajusta as camadas aos puxões, sem deixar que se enruguem. */
function relax(columns: number, rows: number, layers: Float32Array[], pulls: Pull[], stiff: number, home: number) {
  const count = columns * rows;
  const hold = new Float32Array(count);
  const sums = layers.map(() => new Float32Array(count));
  for (const { u, v, want, trust } of pulls) {
    const x = Math.max(0, Math.min(1, u)) * (columns - 1);
    const y = Math.max(0, Math.min(1, v)) * (rows - 1);
    const i = Math.min(columns - 2, x | 0);
    const j = Math.min(rows - 2, y | 0);
    const nodes = [j * columns + i, j * columns + i + 1, (j + 1) * columns + i, (j + 1) * columns + i + 1];
    const share = [(1 - x + i) * (1 - y + j), (x - i) * (1 - y + j), (1 - x + i) * (y - j), (x - i) * (y - j)];
    for (let k = 0; k < 4; k++) hold[nodes[k]] += trust * share[k];
    layers.forEach((layer, c) => {
      let now = 0;
      for (let k = 0; k < 4; k++) now += layer[nodes[k]] * share[k];
      for (let k = 0; k < 4; k++) sums[c][nodes[k]] += trust * share[k] * (want[c] - now + layer[nodes[k]]);
    });
  }
  for (let round = 0; round < 6; round++) {
    for (let o = 0; o < count; o++) {
      const i = o % columns;
      const near = [i > 0 ? o - 1 : -1, i < columns - 1 ? o + 1 : -1, o - columns, o + columns].filter((q) => q >= 0 && q < count);
      layers.forEach((layer, c) => {
        let sum = 0;
        for (const q of near) sum += layer[q];
        layer[o] = (sums[c][o] + stiff * sum) / (hold[o] + stiff * (near.length + home));
      });
    }
  }
}

/** Cor (vermelho, verde, azul) num ponto. null = fora ou estourada. */
export type Colors<P> = (at: P) => Vector | null;
export const TONE_COLUMNS = 6;
export const TONE_ROWS = 9;

/**
 * Iguala luz e cor de todas as fotos juntas, por região: a câmera muda a
 * exposição a cada mira. Devolve, por foto, quanto multiplicar cada cor.
 */
export function evenTones(eyes: (Eye & { colors: Colors<Point> })[], ring: Colors<Vector>, aspect: number, focal: number): Float32Array[][] {
  const tones = eyes.map(() => [0, 1, 2].map(() => new Float32Array(TONE_COLUMNS * TONE_ROWS)));
  const move = new Float32Array(2);
  const content = (eye: Eye, p: Point): Point => {
    bendAt(eye.bend, p[0] / aspect + 0.5, p[1] + 0.5, move);
    return [p[0] + move[0], p[1] + move[1]];
  };
  const pairs: { i: number; a: Point; j: number; b: Point; step: number[]; trust: number }[] = [];
  const compare = (i: number, a: Point, mine: Vector, j: number, b: Point, other: Vector | null) => {
    if (!other) return;
    const step = mine.map((v, c) => Math.log((other[c] + 6) / (v + 6)));
    const off = Math.abs(step[0] + step[1] + step[2]) / 3;
    pairs.push({ i, a, j, b, step, trust: 1 / (1 + (off / 0.5) ** 4) });
  };
  eyes.forEach((eye, i) => {
    for (let k = 0; k < 14 * 22; k++) {
      const p: Point = [((k % 14) / 13 - 0.5) * aspect * 0.96, (Math.floor(k / 14) / 21 - 0.5) * 0.96];
      const a = content(eye, p);
      const mine = eye.colors(a);
      if (!mine) continue;
      const ray = rayOf(eye.axes, p, focal);
      compare(i, a, mine, -1, a, ring(ray));
      for (let j = 0; j < i; j++) {
        const q = seen(eyes[j].axes, ray, focal);
        if (!q || Math.abs(q[0]) > aspect / 2 || Math.abs(q[1]) > 0.5) continue;
        const b = content(eyes[j], q);
        compare(i, a, mine, j, b, eyes[j].colors(b));
      }
    }
  });
  const mine = eyes.map((_, i) => pairs.filter((p) => p.i === i || p.j === i));
  const value = new Float32Array(2);
  const toneAt = (i: number, p: Point, c: number) => {
    const layer = { columns: TONE_COLUMNS, rows: TONE_ROWS, dx: tones[i][c], dy: tones[i][c] };
    return bendAt(layer, p[0] / aspect + 0.5, p[1] + 0.5, value)[0];
  };
  for (let round = 0; round < 40; round++) {
    eyes.forEach((_, i) => {
      const pulls = mine[i].map((p): Pull => {
        const own = p.i === i;
        const at = own ? p.a : p.b;
        const want = [0, 1, 2].map((c) => (own ? p.step[c] + (p.j < 0 ? 0 : toneAt(p.j, p.b, c)) : toneAt(p.i, p.a, c) - p.step[c]));
        return { u: at[0] / aspect + 0.5, v: at[1] + 0.5, want, trust: p.trust };
      });
      relax(TONE_COLUMNS, TONE_ROWS, tones[i], pulls, 8, 0.001);
    });
  }
  return tones.map((layers) => layers.map((layer) => layer.map((v) => Math.exp(Math.max(-0.7, Math.min(0.7, v))))));
}

/** Deslocamento num ponto da foto, com u e v de 0 a 1. Reaproveita `out`: é chamado milhões de vezes. */
export function bendAt({ columns, rows, dx, dy }: Bend, u: number, v: number, out: Float32Array): Float32Array {
  const x = Math.max(0, Math.min(1, u)) * (columns - 1);
  const y = Math.max(0, Math.min(1, v)) * (rows - 1);
  const i = Math.min(columns - 2, x | 0);
  const j = Math.min(rows - 2, y | 0);
  const s = x - i;
  const t = y - j;
  const o = j * columns + i;
  const a = (1 - s) * (1 - t);
  const b = s * (1 - t);
  const c = (1 - s) * t;
  const d = s * t;
  const p = o + columns;
  out[0] = dx[o] * a + dx[o + 1] * b + dx[p] * c + dx[p + 1] * d;
  out[1] = dy[o] * a + dy[o + 1] * b + dy[p] * c + dy[p + 1] * d;
  return out;
}
