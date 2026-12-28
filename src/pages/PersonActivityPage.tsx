import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { ErrorText } from '../components/Feedback';
import { MenuPage } from '../components/Menu';
import { useAuth } from '../hooks/useAuth';
import { listActivity, PAGE, personActivity } from '../lib/activity';
import { errorMessage } from '../lib/api';
import { clock, describe, moment, toVisits, type Seen } from '../lib/visits';

/** Tudo o que uma pessoa abriu, separado por acesso. Só para quem administra. */
export function PersonActivityPage() {
  const userId = useParams().userId!;
  const { access } = useAuth();
  const [email, setEmail] = useState('');
  const [seen, setSeen] = useState<Seen[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load(offset: number) {
    setBusy(true);
    setError('');
    try {
      const page = await personActivity(userId, offset);
      // Uma tela aberta entre uma página e outra empurra a lista: não repete.
      setSeen((old) => (offset && old ? [...old, ...page.filter((s) => !old.some((o) => o.id === s.id))] : page));
      setMore(page.length === PAGE);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  useEffect(() => {
    if (!access.admin) return;
    void load(0);
    listActivity().then((list) => setEmail(list.find((p) => p.user_id === userId)?.email ?? '')).catch(() => {});
  }, [access.admin, userId]);

  if (!access.admin) return <Navigate to="/ajustes" replace />;

  const visits = toVisits(seen ?? []);
  return (
    <MenuPage title="Navegação da pessoa">
      <p className="min-h-6 px-2 font-semibold wrap-anywhere">{email}</p>
      <div className="mt-4 empty:hidden"><ErrorText>{error}</ErrorText></div>
      {!seen && !error && <p role="status" className="mt-7 px-2 text-musgo">Carregando a navegação…</p>}
      {seen?.length === 0 && <p role="status" className="mt-7 px-2 text-musgo">Nenhum acesso nos últimos 90 dias.</p>}
      <div className="mt-4 space-y-3">
        {visits.map((v, i) => (
          <details key={v.seen[0].id} open={i === 0} className="group overflow-hidden rounded-3xl border border-linha/70 bg-white shadow-sm">
            <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{moment(v.start)}{clock(v.end) !== clock(v.start) && ` às ${clock(v.end)}`}</span>
                <span className="block text-sm text-musgo wrap-anywhere">{v.device && `${v.device}, `}{v.seen.length === 1 ? '1 tela' : `${v.seen.length} telas`}</span>
              </span>
              <ChevronDown className="size-5 shrink-0 text-musgo transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ol className="border-t border-linha/70 px-4 py-2">
              {v.seen.map((s) => (
                <li key={s.id} className={`flex gap-3 py-1.5 ${s.screen === 'comodo' ? 'pl-4' : ''}`}>
                  <time dateTime={s.at} className="shrink-0 text-sm leading-6 text-musgo tabular-nums">{clock(s.at)}</time>
                  <span className="min-w-0 wrap-anywhere">{describe(s)}</span>
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>
      {more && <button type="button" className="btn-borda mt-4 w-full" onClick={() => void load(seen!.length)} disabled={busy}>{busy ? 'Carregando…' : 'Mostrar mais antigos'}</button>}
    </MenuPage>
  );
}
