// Telas do app e como a navegação aparece para quem administra.
export type Screen = 'inicio' | 'imovel' | 'comodo' | 'marca' | 'ajustes' | 'ajuda' | 'convite' | 'acesso' | 'todos' | 'atividade';

/** Depois disso sem abrir nada, é um novo acesso. */
export const VISIT_GAP = 30 * 60_000;

/** Tela de um endereço do app. O imóvel se registra sozinho, com os cômodos. */
export function screenOf(path: string): Screen | null {
  const first = path.split('/')[1] ?? '';
  if (first === '') return 'inicio';
  return (['marca', 'ajustes', 'ajuda', 'convite', 'acesso', 'todos', 'atividade'] as const).find((s) => s === first) ?? null;
}

export interface Seen {
  id: string;
  at: string;
  screen: Screen;
  house_title: string | null;
  room_name: string | null;
  device: string;
}

export interface Visit { start: string; end: string; device: string; seen: Seen[] }

/** Recebe do mais novo para o mais antigo, como o banco entrega. Junta as telas em acessos, do mais novo para o mais antigo; dentro de cada um, na ordem em que foram abertas. */
export function toVisits(seen: Seen[]): Visit[] {
  const visits: Visit[] = [];
  for (const s of [...seen].reverse().sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const current = visits.at(-1);
    if (current && current.device === s.device && Date.parse(s.at) - Date.parse(current.end) <= VISIT_GAP) {
      current.seen.push(s);
      current.end = s.at;
    } else visits.push({ start: s.at, end: s.at, device: s.device, seen: [s] });
  }
  return visits.reverse();
}

const NAMES: Record<Exclude<Screen, 'imovel' | 'comodo'>, string> = {
  inicio: 'Meus imóveis', marca: 'Sua marca', ajustes: 'Ajustes', ajuda: 'Ajuda', convite: 'Convite de equipe',
  acesso: 'Quem pode entrar', todos: 'Todos os imóveis', atividade: 'Acessos e navegação',
};

export function describe(s: Seen): string {
  if (s.screen === 'imovel') return s.house_title ? `Imóvel: ${s.house_title}` : 'Abriu um imóvel';
  if (s.screen === 'comodo') return s.room_name ? `Cômodo: ${s.room_name}` : 'Abriu um cômodo';
  return NAMES[s.screen] ?? s.screen;
}

/** "Hoje, 14:05", "Ontem, 09:10" ou "12 de dez., 18:30". */
export function moment(date: string, now = new Date()): string {
  const d = new Date(date);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(now) - day(d)) / 86_400_000);
  const name = ago === 0 ? 'Hoje' : ago === 1 ? 'Ontem' : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
  return `${name}, ${clock(date)}`;
}
export const clock = (date: string) => new Date(date).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
