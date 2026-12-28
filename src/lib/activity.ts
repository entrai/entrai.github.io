// Acessos e navegação: guarda no aparelho cada tela aberta e envia em lotes.
// Só quem administra lê (Ajustes > Acessos e navegação). Nunca atrapalha o uso:
// se o envio falhar, tenta de novo depois.
import { isNetworkError } from './api';
import { deviceName } from './device';
import { recall, remember } from './offline';
import { supabase } from './supabase';
import { VISIT_GAP, type Screen, type Seen } from './visits';

interface Entry { id: string; screen: Screen; house?: string; room?: string; at: number }
interface Buffer { userId: string; entries: Entry[] }

const KEY = 'navegacao';
const SEND_AFTER = 4000;
const BATCH = 50;
/** Sem internet por muito tempo, ficam os mais novos. */
const KEEP = 300;
/** Conta em uso. Vazia enquanto não há acesso liberado: nada é registrado. */
let user = '';
let last: Entry | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let sending = false;

const waiting = (): Entry[] => {
  const saved = recall<Buffer>(KEY);
  return saved?.userId === user ? saved.entries : [];
};
const save = (entries: Entry[]) => remember(KEY, { userId: user, entries: entries.slice(-KEEP) } satisfies Buffer);

function schedule(delay = SEND_AFTER) {
  clearTimeout(timer);
  timer = setTimeout(() => void sendActivity(), delay);
}

export function track(screen: Screen, house?: string, room?: string) {
  if (!user) return;
  const now = Date.now();
  // A tela redesenhada não conta de novo.
  if (last && last.screen === screen && last.house === house && last.room === room && now - last.at < VISIT_GAP) return;
  // O imóvel e o primeiro cômodo abrem no mesmo instante: a hora sempre avança, para manter a ordem.
  last = { id: crypto.randomUUID(), screen, house, room, at: Math.max(now, (last?.at ?? 0) + 2) };
  save([...waiting(), last]);
  schedule();
}

export async function sendActivity() {
  if (!user || sending || !navigator.onLine) return;
  const owner = user;
  const batch = waiting().slice(0, BATCH);
  if (!batch.length) return;
  sending = true;
  try {
    const now = Date.now();
    const { error } = await supabase.rpc('log_activity', {
      p_events: batch.map(({ at, ...entry }) => ({ ...entry, ago: Math.max(0, now - at) })),
      p_device: await deviceName(),
    });
    if (error && isNetworkError(error)) return; // tenta de novo na próxima tela ou ao voltar
    if (error) console.error('Navegação:', error.message);
    if (user !== owner) return;
    const sent = new Set(batch.map((e) => e.id));
    const left = waiting().filter((e) => !sent.has(e.id));
    save(left);
    if (left.length) schedule(500);
  } catch {
    /* sem conexão */
  } finally {
    sending = false;
  }
}

/** Liga o registro para a conta. Devolve como desligar. */
export function startActivity(userId: string): () => void {
  user = userId;
  last = null;
  const onVisibility = () => {
    // Voltar ao app depois de um tempo é um novo acesso, na mesma tela.
    if (document.visibilityState === 'visible' && last && Date.now() - last.at >= VISIT_GAP) track(last.screen, last.house, last.room);
    void sendActivity();
  };
  const onOnline = () => void sendActivity();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
  return () => {
    user = '';
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('online', onOnline);
  };
}

// ---------- Leitura, só para quem administra ----------
export interface PersonSummary {
  user_id: string | null;
  email: string;
  is_admin: boolean;
  last_at: string | null;
  last_device: string | null;
  /** Acessos nos últimos 30 dias. */
  visits: number;
}

export const PAGE = 200;

export async function listActivity(): Promise<PersonSummary[]> {
  const { data, error } = await supabase.rpc('list_activity');
  if (error) throw error;
  return data as PersonSummary[];
}

export async function personActivity(userId: string, offset: number): Promise<Seen[]> {
  const { data, error } = await supabase.rpc('person_activity', { p_user: userId, p_offset: offset });
  if (error) throw error;
  return data as Seen[];
}
