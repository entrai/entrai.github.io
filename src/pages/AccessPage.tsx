import { ChevronRight, RefreshCw, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { DeviceRulesSheet } from '../components/DeviceRulesSheet';
import { ErrorText } from '../components/Feedback';
import { Avatar, MenuGroup, MenuPage, MenuRow } from '../components/Menu';
import { PersonSheet } from '../components/PersonSheet';
import { Sheet } from '../components/Sheet';
import { useAuth } from '../hooks/useAuth';
import { allowAccess, allowSwap, getDeviceRules, listAccess, revokeAccess, setDeviceLimit, setDeviceRules, type DeviceRules, type Listed } from '../lib/access';
import { errorMessage } from '../lib/api';

function status(p: Listed) {
  if (p.is_admin) return 'Administra o EntrAI, sem limite de aparelhos';
  if (!p.has_account) return 'Ainda não criou a conta';
  const devices = p.devices.map((d) => d.label || 'Aparelho').join(', ') || 'Nenhum aparelho registrado';
  return p.device_limit > 1 ? `${devices} (até ${p.device_limit})` : devices;
}

export function AccessPage() {
  const { access } = useAuth();
  const [people, setPeople] = useState<Listed[] | null>(null);
  const [email, setEmail] = useState('');
  const [rules, setRules] = useState<DeviceRules | null>(null);
  const [editingRules, setEditingRules] = useState(false);
  /** Pessoa aberta, pelo e-mail: os dados vêm sempre da lista mais nova. */
  const [opened, setOpened] = useState('');
  const [blocking, setBlocking] = useState<Listed | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = useCallback(async () => {
    const [list, current] = await Promise.all([listAccess(), getDeviceRules()]);
    setPeople(list);
    setRules(current);
  }, []);
  useEffect(() => {
    if (access.admin) load().catch((err) => setError(errorMessage(err)));
  }, [load, access.admin]);

  if (!access.admin) return <Navigate to="/ajustes" replace />;

  const person = people?.find((p) => p.email === opened);

  /** Devolve se deu certo, para a janela aberta saber se fecha. */
  async function run(action: () => Promise<void>, message: string): Promise<boolean> {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await action();
      setDone(message);
      await load();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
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
      {rules && (
        <MenuGroup title="Aparelhos">
          <MenuRow icon={RefreshCw} label="Trocas de aparelho" detail={`${rules.swap_limit === 1 ? '1 troca' : `${rules.swap_limit} trocas`} a cada ${rules.swap_days === 1 ? '1 dia' : `${rules.swap_days} dias`}`} onClick={() => { setError(''); setEditingRules(true); }} />
        </MenuGroup>
      )}
      {people ? (
        <MenuGroup title={people.length === 1 ? '1 pessoa liberada' : `${people.length} pessoas liberadas`}>
          {people.map((p) => (
            <div key={p.email} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <Avatar name={p.email} className="size-10" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold wrap-anywhere">{p.email}</p>
                <p className="text-sm text-musgo wrap-anywhere">{status(p)}</p>
              </div>
              {!p.is_admin && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-xl text-musgo hover:bg-cal" aria-label={`Opções de ${p.email}`} disabled={busy} onClick={() => { setError(''); setOpened(p.email); }}><ChevronRight className="size-5" aria-hidden /></button>}
            </div>
          ))}
        </MenuGroup>
      ) : !error && <p className="mt-7 px-2 text-musgo">Carregando a lista…</p>}

      {editingRules && rules && (
        <DeviceRulesSheet rules={rules} busy={busy} error={error} onClose={() => { setError(''); setEditingRules(false); }} onSave={(next) => void run(() => setDeviceRules(next), 'Regra de trocas salva.').then((ok) => ok && setEditingRules(false))} />
      )}
      {person && !blocking && (
        <PersonSheet
          person={person} swapLimit={rules?.swap_limit ?? 0} busy={busy} error={error}
          onLimit={(n) => void run(() => setDeviceLimit(person.email, n), `${person.email}: ${n === 1 ? '1 aparelho' : `até ${n} aparelhos`}.`)}
          onSwap={() => void run(() => allowSwap(person.email), `Troca extra liberada para ${person.email}.`)}
          onBlock={() => { setError(''); setBlocking(person); }}
          onClose={() => { setError(''); setOpened(''); }}
        />
      )}
      {blocking && (
        <Sheet title="Bloquear esta pessoa?" onClose={() => setBlocking(null)} busy={busy}>
          <div className="space-y-4">
            <p><strong className="wrap-anywhere">{blocking.email}</strong> deixa de usar o EntrAI. Os imóveis dessa pessoa não são apagados, e os links que ela já enviou continuam abrindo.</p>
            <div className="flex gap-2">
              <button type="button" className="btn-borda flex-1" onClick={() => setBlocking(null)} disabled={busy}>Cancelar</button>
              <button type="button" className="btn-perigo flex-1" disabled={busy} onClick={() => void run(() => revokeAccess(blocking.email), `${blocking.email} bloqueado.`).then(() => { setOpened(''); setBlocking(null); })}>Bloquear</button>
            </div>
          </div>
        </Sheet>
      )}
    </MenuPage>
  );
}
