import { UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { ErrorText } from '../components/Feedback';
import { Avatar, MenuGroup, MenuPage } from '../components/Menu';
import { Sheet } from '../components/Sheet';
import { useAuth } from '../hooks/useAuth';
import { allowAccess, listAccess, revokeAccess, type Listed } from '../lib/access';
import { errorMessage } from '../lib/api';

export function AccessPage() {
  const { access } = useAuth();
  const [people, setPeople] = useState<Listed[] | null>(null);
  const [email, setEmail] = useState('');
  const [blocking, setBlocking] = useState<Listed | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = useCallback(async () => setPeople(await listAccess()), []);
  useEffect(() => {
    if (access.admin) load().catch((err) => setError(errorMessage(err)));
  }, [load, access.admin]);

  if (!access.admin) return <Navigate to="/ajustes" replace />;

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await action();
      setDone(message);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  function allow(e: FormEvent) {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (people?.some((p) => p.email === address)) {
      setError('');
      return setDone(`${address} já está na lista.`);
    }
    void run(async () => {
      await allowAccess(address);
      setEmail('');
    }, `${address} liberado. Avise a pessoa para criar a conta com esse e-mail.`);
  }

  return (
    <MenuPage title="Quem pode entrar">
      <p className="px-2">Só estas pessoas usam o EntrAI. O cliente que recebe o link do tour não precisa estar aqui.</p>
      <form className="mt-5 space-y-3" onSubmit={allow}>
        <div>
          <label className="rotulo" htmlFor="liberar">E-mail da pessoa</label>
          <input id="liberar" type="email" className="campo" required maxLength={254} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <button type="submit" className="btn-luz w-full" disabled={busy || !email.trim()}><UserPlus className="size-5" aria-hidden /> Liberar</button>
      </form>
      <p role="status" className="mt-3 px-2 text-sm font-semibold wrap-anywhere empty:hidden">{done}</p>
      <div className="mt-3 empty:hidden"><ErrorText>{error}</ErrorText></div>
      {people ? (
        <MenuGroup title={people.length === 1 ? '1 pessoa liberada' : `${people.length} pessoas liberadas`}>
          {people.map((p) => (
            <div key={p.email} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <Avatar name={p.email} className="size-10" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold wrap-anywhere">{p.email}</p>
                <p className="text-sm text-musgo">{p.is_admin ? 'Administra o EntrAI' : p.has_account ? 'Já tem conta' : 'Ainda não criou a conta'}</p>
              </div>
              {!p.is_admin && <button type="button" className="btn min-h-11 shrink-0 px-3 text-sm text-perigo" aria-label={`Bloquear ${p.email}`} disabled={busy} onClick={() => { setError(''); setBlocking(p); }}>Bloquear</button>}
            </div>
          ))}
        </MenuGroup>
      ) : !error && <p className="mt-7 px-2 text-musgo">Carregando a lista…</p>}

      {blocking && (
        <Sheet title="Bloquear esta pessoa?" onClose={() => setBlocking(null)} busy={busy}>
          <div className="space-y-4">
            <p><strong className="wrap-anywhere">{blocking.email}</strong> deixa de usar o EntrAI. Os imóveis dessa pessoa não são apagados, e os links que ela já enviou continuam abrindo.</p>
            <div className="flex gap-2">
              <button type="button" className="btn-borda flex-1" onClick={() => setBlocking(null)} disabled={busy}>Cancelar</button>
              <button type="button" className="btn-perigo flex-1" disabled={busy} onClick={() => void run(() => revokeAccess(blocking.email), `${blocking.email} bloqueado.`).then(() => setBlocking(null))}>Bloquear</button>
            </div>
          </div>
        </Sheet>
      )}
    </MenuPage>
  );
}
