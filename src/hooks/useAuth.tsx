import type { Session } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { myAccess, type Access } from '../lib/access';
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
}

interface AuthValue extends AuthState {
  access: Access;
  /** Pergunta de novo ao servidor se a conta está liberada. */
  checkAccess: () => Promise<void>;
}

/** Até o servidor responder, abre normalmente: quem barra de verdade é o banco. */
const OPEN: Access = { allowed: true, admin: false };
const AuthContext = createContext<AuthValue>({ userId: null, profile: null, loading: true, access: OPEN, checkAccess: async () => {} });

/**
 * Quem já entrou neste aparelho abre o app sem esperar a sessão ser conferida.
 * Só adianta a tela: cada consulta ainda usa a sessão de verdade.
 */
function remembered(): AuthState {
  try {
    const hasSession = Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key));
    const userId = hasSession ? recall<string>('usuario') : null;
    return { userId, profile: userId ? recall<Profile>('perfil') : null, loading: !userId };
  } catch {
    return { userId: null, profile: null, loading: true };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(remembered);
  const { userId } = state;
  /** Resposta do servidor, presa à conta que perguntou. */
  const [answer, setAnswer] = useState<{ userId: string; access: Access } | null>(() => recall('acesso'));

  const checkAccess = useCallback(async () => {
    if (!userId) return;
    const access = await myAccess();
    remember('acesso', { userId, access });
    setAnswer({ userId, access });
  }, [userId]);

  // Ao abrir e ao voltar para o app: um bloqueio ou uma liberação aparece logo.
  useEffect(() => {
    const check = () => void (document.visibilityState === 'visible' && checkAccess().catch(() => {}));
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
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
      setState({ userId, profile: userId ? recall<Profile>('perfil') : null, loading: false });
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' && navigator.onLine) void forgetEverything();
      apply(session);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const access = answer && answer.userId === userId ? answer.access : OPEN;
  return <AuthContext value={{ ...state, access, checkAccess }}>{children}</AuthContext>;
}

export const useAuth = () => use(AuthContext);
