import { ChevronRight, DoorOpen, ImagePlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { ErrorText } from '../components/Feedback';
import { MenuGroup, MenuPage } from '../components/Menu';
import { useAuth } from '../hooks/useAuth';
import { errorMessage, listAllHouses } from '../lib/api';
import type { ListedHouse } from '../types';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Voltar de um imóvel mostra a lista na hora, enquanto busca a nova. */
let last: { userId: string; houses: ListedHouse[] } | null = null;

export function AllHousesPage() {
  const { userId, access } = useAuth();
  const [houses, setHouses] = useState(() => (last?.userId === userId ? last.houses : null));
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!access.admin || !userId) return;
    let cancelled = false;
    listAllHouses(userId)
      .then((list) => {
        last = { userId, houses: list };
        if (!cancelled) setHouses(list);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => { cancelled = true; };
  }, [userId, access.admin]);

  if (!access.admin) return <Navigate to="/ajustes" replace />;

  const words = plain(search).split(/\s+/).filter(Boolean);
  const found = (houses ?? []).filter((h) => words.every((w) => plain(`${h.title} ${h.ownerEmail}`).includes(w)));

  return (
    <MenuPage title="Todos os imóveis">
      <p className="px-2">Toque num imóvel para visitar. Os que são de outras pessoas abrem só para ver.</p>
      <div className="mt-5">
        <label className="rotulo" htmlFor="buscar-imovel">Buscar por imóvel ou e-mail</label>
        <input id="buscar-imovel" type="search" className="campo" autoComplete="off" autoCapitalize="none" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="mt-4 empty:hidden"><ErrorText>{error}</ErrorText></div>
      {!houses && !error && <p role="status" className="mt-7 px-2 text-musgo">Carregando os imóveis…</p>}
      {houses && found.length === 0 && <p role="status" className="mt-7 px-2 text-musgo">{houses.length === 0 ? 'Nenhum imóvel cadastrado ainda.' : 'Nenhum imóvel encontrado.'}</p>}
      {found.length > 0 && (
        <MenuGroup title={found.length === 1 ? '1 imóvel' : `${found.length} imóveis`}>
          {found.map((h) => (
            <Link key={h.id} to={`/imovel/${h.id}`} className="flex items-center gap-3.5 px-3 py-3 transition-colors hover:bg-cal/60 active:bg-cal">
              <span className="grid h-16 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-noite text-luz">
                {h.coverSrc ? <img src={h.coverSrc} alt="" crossOrigin="anonymous" loading="lazy" className="size-full object-cover" /> : h.roomCount ? <DoorOpen className="size-6" aria-hidden /> : <ImagePlus className="size-6" aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-semibold wrap-anywhere">{h.title}</span>
                <span className="block truncate text-sm text-musgo">{h.shared ? h.ownerEmail : 'Seu imóvel'}</span>
                <span className="block text-sm text-musgo">{h.roomCount === 0 ? 'Sem cômodos' : h.roomCount === 1 ? '1 cômodo' : `${h.roomCount} cômodos`}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-musgo" aria-hidden />
            </Link>
          ))}
        </MenuGroup>
      )}
    </MenuPage>
  );
}
