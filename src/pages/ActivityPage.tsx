import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { ErrorText } from '../components/Feedback';
import { Avatar, MenuGroup, MenuPage } from '../components/Menu';
import { useAuth } from '../hooks/useAuth';
import { listActivity, type PersonSummary } from '../lib/activity';
import { errorMessage } from '../lib/api';
import { moment } from '../lib/visits';

const visits = (n: number) => (n === 0 ? 'Nenhum acesso em 30 dias' : n === 1 ? '1 acesso em 30 dias' : `${n} acessos em 30 dias`);

function Person({ person: p }: { person: PersonSummary }) {
  return (
    <>
      <Avatar name={p.email} className="size-10" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold wrap-anywhere">{p.email}</span>
        <span className="block text-sm text-musgo">{!p.user_id ? 'Ainda não criou a conta' : p.last_at ? `${moment(p.last_at)}${p.last_device ? `, ${p.last_device}` : ''}` : 'Nenhum acesso registrado'}</span>
        {p.last_at && <span className="block text-sm text-musgo">{visits(p.visits)}</span>}
      </span>
    </>
  );
}

/** Último acesso de cada pessoa. Só para quem administra. */
export function ActivityPage() {
  const { access } = useAuth();
  const [people, setPeople] = useState<PersonSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (access.admin) listActivity().then(setPeople).catch((err) => setError(errorMessage(err)));
  }, [access.admin]);

  if (!access.admin) return <Navigate to="/ajustes" replace />;

  return (
    <MenuPage title="Acessos e navegação">
      <p className="px-2">Quando cada pessoa usou o EntrAI e o que abriu, nos últimos 90 dias. As visitas dos clientes pelo link não entram aqui.</p>
      <div className="mt-4 empty:hidden"><ErrorText>{error}</ErrorText></div>
      {!people && !error && <p role="status" className="mt-7 px-2 text-musgo">Carregando os acessos…</p>}
      {people && (
        <MenuGroup title={people.length === 1 ? '1 pessoa' : `${people.length} pessoas`}>
          {people.map((p) => (p.last_at ? (
            <Link key={p.email} to={`/atividade/${p.user_id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-cal/60 active:bg-cal">
              <Person person={p} />
              <ChevronRight className="size-5 shrink-0 text-musgo" aria-hidden />
            </Link>
          ) : <div key={p.email} className="flex min-h-16 items-center gap-3 px-4 py-3"><Person person={p} /></div>))}
        </MenuGroup>
      )}
    </MenuPage>
  );
}
