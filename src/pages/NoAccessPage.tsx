import { useState } from 'react';
import { FullScreenMessage } from '../components/Feedback';
import { useAuth } from '../hooks/useAuth';
import { errorMessage } from '../lib/api';
import { forgetEverything } from '../lib/offline';
import { supabase } from '../lib/supabase';

/** A conta existe, mas foi bloqueada. O banco já não entrega nada a ela. */
export function NoAccessPage() {
  const { profile, checkAccess } = useAuth();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  async function retry() {
    setBusy(true);
    setNote('');
    try {
      await checkAccess();
      setNote('Ainda não foi liberado.');
    } catch (err) {
      setNote(errorMessage(err));
    }
    setBusy(false);
  }

  async function signOut() {
    setBusy(true);
    await supabase.auth.signOut({ scope: 'local' });
    await forgetEverything();
  }

  return (
    <FullScreenMessage
      title="Seu acesso não está liberado"
      action={
        <div className="flex flex-col gap-3">
          <p role="status" className="min-h-6 text-sm text-white/80">{note}</p>
          <button type="button" className="btn-luz" onClick={() => void retry()} disabled={busy}>Verificar de novo</button>
          <button type="button" className="btn" onClick={() => void signOut()} disabled={busy}>Sair da conta</button>
        </div>
      }
    >
      Peça a quem administra o EntrAI para liberar <strong className="wrap-anywhere">{profile?.email}</strong>. Seus imóveis não foram apagados.
    </FullScreenMessage>
  );
}
