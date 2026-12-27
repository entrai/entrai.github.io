import type { Listed } from '../lib/access';
import { ErrorText } from './Feedback';
import { Sheet } from './Sheet';

interface Props {
  person: Listed;
  swapLimit: number;
  busy: boolean;
  error: string;
  onLimit: (limit: number) => void;
  onSwap: () => void;
  onBlock: () => void;
  onClose: () => void;
}

const when = (date: string) => new Date(date).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

/** Aparelhos de uma pessoa: quantos pode usar, quais usa e a troca extra. */
export function PersonSheet({ person, swapLimit, busy, error, onLimit, onSwap, onBlock, onClose }: Props) {
  return (
    <Sheet title="Aparelhos da pessoa" onClose={onClose} busy={busy}>
      <div className="space-y-5">
        <p className="font-semibold wrap-anywhere">{person.email}</p>
        <fieldset disabled={busy}>
          <legend className="rotulo">Quantos aparelhos pode usar</legend>
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((n) => (
              <label key={n} className="btn-borda cursor-pointer has-checked:border-noite has-checked:bg-noite has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-luz">
                <input type="radio" name="limite" className="sr-only" checked={person.device_limit === n} onChange={() => onLimit(n)} /> {n}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-sm text-musgo">Ao diminuir, fica conectado o que foi usado por último.</p>
        </fieldset>
        <div>
          <h3 className="rotulo">Em uso</h3>
          {person.devices.length === 0 && <p className="text-musgo">Nenhum aparelho registrado ainda.</p>}
          <ul className="space-y-2">
            {person.devices.map((d) => (
              <li key={d.since + d.label} className="rounded-xl border border-linha bg-white px-4 py-2.5">
                <span className="block font-semibold wrap-anywhere">{d.label || 'Aparelho'}</span>
                <span className="block text-sm text-musgo">Desde {when(d.since)}. Último uso em {when(d.last_used)}.</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="rotulo">Trocas de aparelho</h3>
          <p>{person.swaps_used} de {swapLimit} usadas no período.{person.extra_swaps > 0 && ' Há 1 troca extra liberada.'}</p>
          <button type="button" className="btn-borda mt-2 w-full" onClick={onSwap} disabled={busy || person.extra_swaps > 0}>{person.extra_swaps > 0 ? 'Troca extra liberada' : 'Liberar 1 troca extra'}</button>
        </div>
        <ErrorText>{error}</ErrorText>
        <button type="button" className="btn-perigo w-full" onClick={onBlock} disabled={busy}>Bloquear esta pessoa</button>
      </div>
    </Sheet>
  );
}
