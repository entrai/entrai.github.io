import { expect, it } from 'vitest';
import { describe as text, moment, screenOf, toVisits, type Seen } from './visits';

const seen = (minute: number, device = 'Pixel', extra: Partial<Seen> = {}): Seen =>
  ({ id: `${minute}${device}`, at: new Date(2026, 11, 28, 10, minute).toISOString(), screen: 'inicio', house_title: null, room_name: null, device, ...extra });

it('separa os acessos por meia hora parada ou por aparelho', () => {
  const visits = toVisits([seen(100), seen(59), seen(30), seen(5), seen(101, 'iPhone')]);
  expect(visits.map((v) => [v.device, v.seen.length])).toEqual([['iPhone', 1], ['Pixel', 1], ['Pixel', 3]]);
  expect(visits[2].start).toBe(seen(5).at);
  expect(visits[2].end).toBe(seen(59).at);
  expect(toVisits([])).toEqual([]);
  // Na mesma hora, vale a ordem em que o banco entregou.
  const [same] = toVisits([seen(1, 'Pixel', { screen: 'comodo' }), seen(1, 'Pixel', { screen: 'imovel' })]);
  expect(same.seen.map((s) => s.screen)).toEqual(['imovel', 'comodo']);
});

it('reconhece a tela pelo endereço', () => {
  expect(screenOf('/')).toBe('inicio');
  expect(screenOf('/atividade/abc')).toBe('atividade');
  expect(screenOf('/imovel/abc')).toBeNull();
  expect(screenOf('/tour/abc')).toBeNull();
});

it('descreve em português', () => {
  expect(text(seen(1, '', { screen: 'comodo', room_name: 'Sala' }))).toBe('Cômodo: Sala');
  expect(text(seen(1, '', { screen: 'imovel' }))).toBe('Abriu um imóvel');
  const now = new Date(2026, 11, 28, 0, 10);
  expect(moment(new Date(2026, 11, 28, 0, 5).toISOString(), now)).toBe('Hoje, 00:05');
  expect(moment(new Date(2026, 11, 27, 23, 50).toISOString(), now)).toBe('Ontem, 23:50');
  expect(moment(new Date(2026, 11, 12, 18, 30).toISOString(), now)).toMatch(/^12 de dez.*18:30$/);
});
