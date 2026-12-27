import { useState } from 'react';
import { FullScreenMessage } from '../components/Feedback';
import { useAuth } from '../hooks/useAuth';
import { usePending } from '../hooks/useQueue';
import { type OtherDevice } from '../lib/access';
import { errorMessage } from '../lib/api';
import { forgetEverything } from '../lib/offline';
import { supabase } from '../lib/supabase';

const day = (date: string) => new Date(date).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
const swaps = (n: number) => (n === 1 ? '1 troca' : `${n} trocas`);
const days = (n: number) => (n === 1 ? '1 dia' : `${n} dias`);

/** A conta já está no número de aparelhos permitido. O banco não entrega nada a este até a troca. */
export function DevicePage({ other }: { other: OtherDevice }) {
  const { userId, checkAccess } = useAuth();
  const pending = usePending(userId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function enter(replace: boolean) {
    setBusy(true);
    setError('');
    try {
      await checkAccess(replace); // liberado, esta página some sozinha
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  async function signOut() {
    setBusy(true);
    await supabase.auth.signOut({ scope: 'local' });
    await forgetEverything();
  }

  const name = other.label || 'outro aparelho';
  const canSwap = other.swaps_left > 0;
  return (
    <FullScreenMessage
      title={other.device_limit === 1 ? 'Sua conta está em outro aparelho' : `Sua conta já está em ${other.device_limit} aparelhos`}
      action={
        <div className="flex flex-col gap-3">
          {pending.length > 0 && <p className="rounded-xl bg-white/10 px-4 py-3 text-sm">Há fotos por enviar neste aparelho. Elas continuam guardadas e sobem quando você voltar a usar a conta aqui.</p>}
          {canSwap && <p className="text-sm text-white/80">Você ainda pode fazer {swaps(other.swaps_left)}.{other.swap_limit > 0 && ` O limite é de ${swaps(other.swap_limit)} a cada ${days(other.swap_days)}.`}</p>}
          <p role="alert" className="text-sm font-semibold text-luz empty:hidden">{error}</p>
          {canSwap
            ? <button type="button" className="btn-luz" onClick={() => void enter(true)} disabled={busy}>{busy ? 'Aguarde…' : 'Usar neste aparelho'}</button>
            : <button type="button" className="btn-luz" onClick={() => void enter(false)} disabled={busy}>{busy ? 'Aguarde…' : 'Verificar de novo'}</button>}
          <button type="button" className="btn" onClick={() => void signOut()} disabled={busy}>Sair da conta</button>
        </div>
      }
    >
      {canSwap ? (
        <>Se continuar aqui, <strong className="wrap-anywhere">{name}</strong>, em uso desde {day(other.since)}, será desconectado. Seus imóveis continuam salvos.</>
      ) : (
        <>
          Ela está em uso em <strong className="wrap-anywhere">{name}</strong>
          {other.swap_limit > 0 ? `, e o limite de ${swaps(other.swap_limit)} em ${days(other.swap_days)} já foi usado.` : '.'}
          {other.free_at && ` A próxima troca fica livre em ${day(other.free_at)}.`} Para trocar{other.free_at && ' antes'}, peça a quem administra o EntrAI.
        </>
      )}
    </FullScreenMessage>
  );
}
