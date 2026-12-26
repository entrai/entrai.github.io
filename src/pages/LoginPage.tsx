import { useEffect, useRef, useState, type FormEvent } from 'react';
import ROOM from '../assets/login-quarto.webp';
import { ErrorText } from '../components/Feedback';
import { errorMessage } from '../lib/api';
import { APP_NAME, LOGO } from '../lib/brand';
import { appUrl, isGoogleEnabled, supabase, takeReturnError } from '../lib/supabase';

type Mode = 'entrar' | 'criar' | 'recuperar';
const TEXT: Record<Mode, { button: string; busy: string }> = {
  entrar: { button: 'Entrar', busy: 'Entrando…' },
  criar: { button: 'Criar conta', busy: 'Criando conta…' },
  recuperar: { button: 'Enviar link', busy: 'Enviando…' },
};

/** Volta para a página atual: quem abriu um convite não o perde ao entrar. */
const here = () => window.location.origin + window.location.pathname;

const NOT_LISTED = 'Este e-mail não está liberado. Peça acesso a quem administra o EntrAI.';

function translate(err: unknown): string {
  // O banco recusa a conta nova e o Supabase só repassa este texto.
  if (/database error saving new user/i.test((err as { message?: string }).message ?? '')) return NOT_LISTED;
  switch ((err as { code?: string }).code) {
    case 'invalid_credentials': return 'E-mail ou senha incorretos.';
    case 'email_not_confirmed': return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    case 'user_already_exists':
    case 'email_exists': return 'Já existe uma conta com este e-mail.';
    case 'weak_password': return 'Escolha uma senha mais forte, com pelo menos 8 caracteres.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return 'Muitas tentativas seguidas. Espere alguns minutos.';
    default: return errorMessage(err);
  }
}

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59A14.5 14.5 0 0 1 9.77 24c0-1.6.27-3.14.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/** Um quarto fotografado em 360°, girando devagar: as pontas da foto se encontram. */
const Room = () => (
  <div className="login-foto" aria-hidden>
    <div className="login-giro">
      <img src={ROOM} alt="" draggable={false} />
      <img src={ROOM} alt="" draggable={false} />
    </div>
  </div>
);

export function LoginPage() {
  const [mode, setMode] = useState<Mode>('entrar');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  /** Qual botão está trabalhando. */
  const [busy, setBusy] = useState<'' | 'google' | 'email'>('');
  // Voltar do Google com um e-mail não liberado traz o erro no endereço.
  const [error, setError] = useState(() => {
    const message = takeReturnError();
    return message && translate({ message });
  });
  /** Link enviado por e-mail: a tela troca o formulário pelo aviso. */
  const [sent, setSent] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const invited = window.location.pathname.includes('/convite/');
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isGoogleEnabled().then((on) => !cancelled && setGoogle(on));
    return () => { cancelled = true; };
  }, []);

  async function enterWithGoogle() {
    setBusy('google');
    setError('');
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here(), queryParams: { prompt: 'select_account' } } });
    if (error) {
      setError(translate(error));
      setBusy('');
    }
  }

  const change = (next: Mode) => {
    setMode(next);
    setError('');
    setSent(false);
  };

  // Voltar da página do Google traz esta tela do jeito que estava: libera os botões.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => e.persisted && setBusy('');
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy('email');
    setError('');
    try {
      if (mode === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === 'criar') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: here() } });
        if (error) throw error;
        if (!data.session) setSent(true);
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl('nova-senha') });
        if (error) throw error;
        setSent(true);
      }
    } catch (err) {
      setError(translate(err));
      if ((err as { code?: string }).code === 'invalid_credentials') passwordRef.current?.select();
    }
    setBusy('');
  }

  return (
    // Cabe na tela sem rolar. Só com o teclado aberto ou o celular deitado ela rola, sem barra.
    <main className="sem-barra flex h-dvh flex-col overflow-y-auto bg-noite lg:grid lg:grid-cols-[1.25fr_1fr]">
      <section className="relative isolate flex min-h-24 flex-1 flex-col justify-end overflow-hidden px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-10 text-white baixa:min-h-16 baixa:pb-8 lg:p-16">
        <Room />
        <div className="flex items-center gap-3">
          <img src={LOGO} alt="" className="size-12 rounded-xl alta:size-14 lg:size-20" />
          <h1 className="text-3xl leading-none font-extrabold tracking-tight alta:text-4xl lg:text-6xl">{APP_NAME}</h1>
        </div>
        <p className="mt-2 max-w-md text-base leading-snug text-white baixa:hidden alta:mt-3 alta:text-lg lg:mt-5 lg:block lg:text-2xl">Seu imóvel aberto para visita, a qualquer hora, pelo celular.</p>
      </section>
      <section className="relative -mt-6 flex shrink-0 items-start justify-center rounded-t-3xl bg-cal px-6 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] baixa:pt-3 baixa:pb-2 lg:mt-0 lg:items-center lg:rounded-none lg:p-12">
        {sent ? (
          <div className="w-full max-w-md space-y-4 py-2" role="status">
            <h2 className="text-2xl font-bold">Confira seu e-mail</h2>
            <p>
              {mode === 'criar' ? 'Enviamos um link para ' : 'Se houver uma conta com '}
              <strong className="break-words">{email}</strong>
              {mode === 'criar' ? '. Abra-o para confirmar a conta e entrar.' : ', o link para trocar a senha chega em instantes.'}
            </p>
            <p className="text-sm text-musgo">
              Não chegou? Olhe também a caixa de spam.
              {mode === 'criar' && ' Se você já tinha conta com este e-mail, nada é enviado: é só entrar.'}
            </p>
            <button type="button" className="btn-luz w-full" onClick={() => change('entrar')}>Voltar para a entrada</button>
            <button type="button" className="btn w-full" onClick={() => setSent(false)}>Corrigir o e-mail</button>
          </div>
        ) : (
          <form className="w-full max-w-md space-y-3 baixa:space-y-2 lg:space-y-5" onSubmit={submit}>
            {invited && mode !== 'recuperar' && <p className="font-semibold">Entre para ver o convite. Conta nova, só com e-mail liberado.</p>}
            {mode === 'recuperar' ? (
              <div>
                <h2 className="text-xl font-bold lg:text-2xl">Trocar a senha</h2>
                <p className="mt-1 text-musgo">Enviamos um link para você escolher uma senha nova.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 rounded-xl bg-linha/60 p-1" role="group" aria-label="Você já tem conta?">
                  {(['entrar', 'criar'] as const).map((option) => (
                    <button
                      key={option} type="button" aria-pressed={mode === option} onClick={() => change(option)} disabled={busy !== ''}
                      className="min-h-11 rounded-lg font-semibold text-musgo transition-colors aria-pressed:bg-white aria-pressed:text-noite aria-pressed:shadow-sm"
                    >
                      {option === 'entrar' ? 'Já tenho conta' : 'Sou novo aqui'}
                    </button>
                  ))}
                </div>
                {google && (
                  <>
                    <button type="button" className="btn-borda w-full" onClick={enterWithGoogle} disabled={busy !== ''}>
                      <GoogleLogo />
                      {busy === 'google' ? 'Abrindo o Google…' : 'Continuar com o Google'}
                    </button>
                    <p className="flex items-center gap-3 text-sm leading-none text-musgo before:h-px before:flex-1 before:bg-linha after:h-px after:flex-1 after:bg-linha">ou com e-mail</p>
                  </>
                )}
              </>
            )}
            <div>
              <label className="rotulo" htmlFor="email">E-mail</label>
              <input
                id="email" type="email" className="campo" required autoComplete="email" autoCapitalize="none" spellCheck={false}
                enterKeyHint={mode === 'recuperar' ? 'send' : 'next'} value={email} onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {mode !== 'recuperar' && (
              <div>
                <div className="flex items-baseline justify-between">
                  <label className="rotulo" htmlFor="senha">Senha</label>
                  {mode === 'criar' && <span id="senha-regra" className="text-sm text-musgo">pelo menos 8 caracteres</span>}
                </div>
                <div className="relative">
                  <input
                    ref={passwordRef} id="senha" type={showPassword ? 'text' : 'password'} className="campo pr-24" required minLength={mode === 'criar' ? 8 : undefined}
                    autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} enterKeyHint="go"
                    aria-describedby={mode === 'criar' ? 'senha-regra' : undefined} value={password} onChange={(e) => setPassword(e.target.value)}
                  />
                  <button type="button" className="absolute inset-y-0 right-0 min-w-20 rounded-xl px-3 text-sm font-semibold" aria-controls="senha" onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
            <button type="submit" className="btn-luz w-full" disabled={busy !== ''}>{busy === 'email' ? TEXT[mode].busy : TEXT[mode].button}</button>
            {mode === 'criar' ? (
              <p className="text-center text-sm text-musgo">Só cria conta quem teve o e-mail liberado.</p>
            ) : (
              <button type="button" className="mx-auto block min-h-11 px-4 text-sm font-semibold underline underline-offset-4" onClick={() => change(mode === 'entrar' ? 'recuperar' : 'entrar')}>
                {mode === 'entrar' ? 'Esqueci a senha' : 'Voltar'}
              </button>
            )}
          </form>
        )}
      </section>
    </main>
  );
}
