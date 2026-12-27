import type { Session } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { enterDevice, type Access } from '../lib/access';
import { sessionOf } from '../lib/device';
import { forgetEverything, recall, remember } from '../lib/offline';
import { supabase } from '../lib/supabase';

export interface Profile {
  name: string;
  email: string;
  avatar?: string;
}

interface AuthState {
  userId: string | null;
  profile: Profile | null;
  loading: boolean;
  /** Sessão do login; null enquanto ainda não foi lida. */
  session: string | null;
}

interface AuthValue extends AuthState {
  access: Access;
  /** Pergunta de novo ao servidor se a conta abre neste aparelho. `replace` desconecta o outro. */
  checkAccess: (replace?: boolean) => Promise<void>;
}

/** Sem resposta do servidor, abre o que já está no aparelho: quem barra de verdade é o banco. */
const OPEN: Access = { allowed: true, admin: false };
const AuthContext = createContext<AuthValue>({ userId: null, profile: null, loading: true, session: null, access: OPEN, checkAccess: async () => {} });

/**
 * Quem já entrou neste aparelho abre o app sem esperar a sessão ser conferida.
 * Só adianta a tela: cada consulta ainda usa a sessão de verdade.
 */
function remembered(): AuthState {
  try {
    const hasSession = Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key));
    const userId = hasSession ? recall<string>('usuario') : null;
    return { userId, profile: userId ? recall<Profile>('perfil') : null, loading: !userId, session: null };
  } catch {
    return { userId: null, profile: null, loading: true, session: null };
  }
}

interface Answer { userId: string; session: string; access: Access }
const CHECK_EVERY = 60_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(remembered);
  const { userId, session } = state;
  /** Resposta do servidor, presa à conta e ao login que perguntaram. */
  const [answer, setAnswer] = useState<Answer | null>(() => recall('acesso'));
  /** Login em que a pergunta falhou (sem internet, por exemplo). */
  const [unanswered, setUnanswered] = useState<string | null>(null);

  const checkAccess = useCallback(async (replace = false) => {
    if (!userId || session === null) return;
    try {
      const answer: Answer = { userId, session, access: await enterDevice(replace) };
      remember('acesso', answer);
      setAnswer(answer);
    } catch (err) {
      setUnanswered(session);
      throw err;
    }
  }, [userId, session]);

  // Ao abrir, ao voltar para o app e a cada minuto: um bloqueio ou uma troca
  // de aparelho aparece logo.
  useEffect(() => {
    const check = () => void (document.visibilityState === 'visible' && checkAccess().catch(() => {}));
    check();
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [checkAccess]);

  useEffect(() => {
    const apply = (session: Session | null) => {
      if (session) {
        const { user } = session;
        const meta = user.user_metadata as { full_name?: string; name?: string; avatar_url?: string };
        remember('usuario', user.id);
        remember('perfil', { name: meta.full_name ?? meta.name ?? '', email: user.email ?? '', avatar: meta.avatar_url } satisfies Profile);
      }
      // Sem internet a sessão vencida não se renova. Mantém a última pessoa só
      // para abrir o que já está no aparelho: o servidor continua exigindo login.
      const userId = session?.user.id ?? (navigator.onLine ? null : recall<string>('usuario'));
      setState({ userId, profile: userId ? recall<Profile>('perfil') : null, loading: false, session: session ? sessionOf(session.access_token) : '' });
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' && navigator.onLine) void forgetEverything();
      apply(session);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Num login novo o banco só entrega os dados depois de registrar o aparelho:
  // mostrar a tela antes traria listas vazias.
  const known = answer !== null && answer.userId === userId && (session === null || answer.session === session);
  const waiting = userId !== null && session !== null && !known && unanswered !== session && navigator.onLine;
  const access = known ? answer.access : OPEN;
  return <AuthContext value={{ ...state, loading: state.loading || waiting, access, checkAccess }}>{children}</AuthContext>;
}

export const useAuth = () => use(AuthContext);
