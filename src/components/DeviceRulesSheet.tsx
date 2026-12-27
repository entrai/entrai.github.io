import { useState, type FormEvent } from 'react';
import type { DeviceRules } from '../lib/access';
import { ErrorText } from './Feedback';
import { Sheet } from './Sheet';

interface Props {
  rules: DeviceRules;
  busy: boolean;
  error: string;
  onSave: (rules: DeviceRules) => void;
  onClose: () => void;
}

/** Quantas trocas de aparelho cada pessoa pode fazer, e em quantos dias. */
export function DeviceRulesSheet({ rules, busy, error, onSave, onClose }: Props) {
  const [swapLimit, setSwapLimit] = useState(String(rules.swap_limit));
  const [swapDays, setSwapDays] = useState(String(rules.swap_days));

  function save(e: FormEvent) {
    e.preventDefault();
    onSave({ swap_limit: Number(swapLimit), swap_days: Number(swapDays) });
  }

  return (
    <Sheet title="Trocas de aparelho" onClose={onClose} busy={busy}>
      <form className="space-y-4" onSubmit={save}>
        <p>Vale para todas as pessoas, menos para quem administra.</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="rotulo" htmlFor="trocas">Trocas</label>
            <input id="trocas" type="number" inputMode="numeric" className="campo" required min={0} max={50} step={1} value={swapLimit} onChange={(e) => setSwapLimit(e.target.value)} />
          </div>
          <div>
            <label className="rotulo" htmlFor="dias">A cada quantos dias</label>
            <input id="dias" type="number" inputMode="numeric" className="campo" required min={1} max={365} step={1} value={swapDays} onChange={(e) => setSwapDays(e.target.value)} />
          </div>
        </div>
        <p className="text-sm text-musgo">Com 0 trocas, ninguém muda de aparelho sem você liberar.</p>
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="btn-luz w-full" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
      </form>
    </Sheet>
  );
}
