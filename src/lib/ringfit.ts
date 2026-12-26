// Encaixe fino das fatias da volta. A mão treme e quem está perto muda de lugar
// entre uma fatia e outra: aqui cada fatia é comparada com a vizinha em várias
// alturas e cede um pouco, para as linhas passarem sem degrau.

export interface SliceView {
  /** Direção do centro da fatia e altura da mira, em radianos. */
  heading: number;
  pitch: number;
  gray: { width: number; height: number; data: Float32Array };
}
/** Quanto deslocar cada altura da fatia, em radianos: para o lado e para cima. */
export interface SliceShift { x: Float32Array; y: Float32Array }

/** Alturas comparadas, da mais alta para a mais baixa. */
const NODES = 15;
const RAD = Math.PI / 180;
/** Pedacinho comparado: pontos e meia altura. */
const ACROSS = 7;
const DOWN = 15;
const HALF_DOWN = 2.4 * RAD;
/** Até onde procurar, em passos. */
const REACH = 5;
const STEP = 0.24 * RAD;

function sampleAt({ gray: { width: w, height: h, data }, pitch }: SliceView, focal: number, x: number, angle: number): number {
  const px = focal * Math.tan(x) + w / 2 - 0.5;
  const py = h / 2 - 0.5 - focal * Math.tan(angle - pitch);
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) return NaN;
  const s = px - ix;
  const t = py - iy;
  const o = iy * w + ix;
  return (data[o] * (1 - s) + data[o + 1] * s) * (1 - t) + (data[o + w] * (1 - s) + data[o + w + 1] * s) * t;
}

/** Deslocamento de `b` em relação a `a` numa altura. `gap`: quantos radianos b está à direita. */
function measure(a: SliceView, b: SliceView, gap: number, angle: number, focal: number): { x: number; y: number; weight: number } | null {
  const reach = Math.min(a.gray.width, b.gray.width) / 2 / focal;
  const overlap = 2 * reach - gap;
  const half = Math.min(2 * RAD, overlap / 2 - 0.2 * RAD);
  if (half < 0.5 * RAD) return null;
  const count = ACROSS * DOWN;
  const base = new Float32Array(count);
  let sum = 0;
  let squares = 0;
  for (let k = 0; k < count; k++) {
    const v = sampleAt(a, focal, gap / 2 + ((k % ACROSS) / (ACROSS - 1) - 0.5) * 2 * half, angle + (Math.floor(k / ACROSS) / (DOWN - 1) - 0.5) * 2 * HALF_DOWN);
    if (v !== v) return null;
    base[k] = v;
    sum += v;
    squares += v * v;
  }
  const variance = squares / count - (sum / count) ** 2;
  if (variance < 6) return null; // parede lisa
  const miss = (x: number, y: number) => {
    let n = 0;
    let p = 0;
    let q = 0;
    let pp = 0;
    let qq = 0;
    let pq = 0;
    for (let k = 0; k < count; k++) {
      const v = sampleAt(b, focal, x - gap / 2 + ((k % ACROSS) / (ACROSS - 1) - 0.5) * 2 * half, angle + y + (Math.floor(k / ACROSS) / (DOWN - 1) - 0.5) * 2 * HALF_DOWN);
      if (v !== v) continue;
      const u = base[k];
      n++;
      p += u;
      q += v;
      pp += u * u;
      qq += v * v;
      pq += u * v;
    }
    if (n < count * 0.7) return 1;
    const [vp, vq] = [pp / n - (p / n) ** 2, qq / n - (q / n) ** 2];
    return 1 - (pq / n - (p / n) * (q / n)) / Math.sqrt((vp + 2) * (vq + 2));
  };
  // Na dúvida (uma linha reta casa em vários lugares), o menor movimento.
  const cost = (x: number, y: number) => miss(x, y) + 0.08 * ((x * x + y * y) / (REACH * STEP) ** 2);
  let best = Infinity;
  let bx = 0;
  let by = 0;
  for (let j = -REACH; j <= REACH; j++) {
    for (let i = -REACH; i <= REACH; i++) {
      const c = cost(i * STEP, j * STEP);
      if (c < best) [best, bx, by] = [c, i * STEP, j * STEP];
    }
  }
  for (const step of [STEP / 2, STEP / 4, STEP / 8]) {
    const [cx, cy] = [bx, by];
    for (let k = 0; k < 9; k++) {
      const [x, y] = [cx + ((k % 3) - 1) * step, cy + (Math.floor(k / 3) - 1) * step];
      const c = cost(x, y);
      if (c < best) [best, bx, by] = [c, x, y];
    }
  }
  const error = miss(bx, by);
  return error > 0.3 ? null : { x: bx, y: by, weight: (1 - error) * (variance / (variance + 40)) };
}

/** `views` em ordem, da esquerda para a direita. `focal` em pixels do cinza. */
export async function fitSlices(views: SliceView[], focal: number, closed: boolean, top: number, bottom: number): Promise<SliceShift[]> {
  const count = views.length;
  const shifts = views.map(() => ({ x: new Float32Array(NODES), y: new Float32Array(NODES) }));
  const angleOf = (n: number) => top - ((n + 0.5) / NODES) * (top - bottom);
  /** links[k]: da fatia anterior para a k. */
  const links: ReturnType<typeof measure>[][] = [];
  for (let k = 0; k < count; k++) {
    const a = views[(k + count - 1) % count];
    const gap = views[k].heading - a.heading + (k ? 0 : 2 * Math.PI);
    links.push(Array.from({ length: NODES }, (_, n) => (k || closed ? measure(a, views[k], gap, angleOf(n), focal) : null)));
    if (k % 2) await new Promise((done) => setTimeout(done)); // deixa a tela respirar
  }
  const ALONG = 0.5; // alturas vizinhas andam juntas
  const HOME = 0.03; // e a fatia não se afasta de onde o sensor e a imagem já a puseram
  for (let round = 0; round < 80; round++) {
    for (let k = 0; k < count; k++) {
      const before = shifts[(k + count - 1) % count];
      const after = shifts[(k + 1) % count];
      const mine = shifts[k];
      for (let n = 0; n < NODES; n++) {
        const l = links[k][n];
        const r = links[(k + 1) % count][n];
        let weight = HOME;
        let x = 0;
        let y = 0;
        if (l) {
          weight += l.weight;
          x += l.weight * (before.x[n] + l.x);
          y += l.weight * (before.y[n] + l.y);
        }
        if (r) {
          weight += r.weight;
          x += r.weight * (after.x[n] - r.x);
          y += r.weight * (after.y[n] - r.y);
        }
        for (const q of [n - 1, n + 1]) {
          if (q < 0 || q >= NODES) continue;
          weight += ALONG;
          x += ALONG * mine.x[q];
          y += ALONG * mine.y[q];
        }
        mine.x[n] = x / weight;
        mine.y[n] = y / weight;
      }
    }
  }
  return shifts;
}

/** Deslocamento numa fração da altura (0 = alto, 1 = baixo). */
export function shiftAt(list: Float32Array, fraction: number): number {
  const p = Math.max(0, Math.min(NODES - 1, fraction * NODES - 0.5));
  const n = Math.min(NODES - 2, Math.floor(p));
  return list[n] * (1 - p + n) + list[n + 1] * (p - n);
}
