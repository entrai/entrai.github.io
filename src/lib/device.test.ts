import { describe, expect, it } from 'vitest';
import { nameDevice, sessionOf } from './device';

describe('aparelho', () => {
  it('tem um nome que a pessoa reconhece', () => {
    expect(nameDevice('Android', 5, 'SM-S911B')).toBe('Samsung SM-S911B');
    expect(nameDevice('Android', 5, 'Pixel 7')).toBe('Pixel 7');
    expect(nameDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', 5)).toBe('iPhone');
    expect(nameDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('iPad');
    expect(nameDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('Computador Mac');
    expect(nameDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('Computador Windows');
    expect(nameDevice('Mozilla/5.0 (Linux; Android 10; K)', 5)).toBe('Celular Android');
  });

  it('lê a sessão do token, mesmo com acento no nome', () => {
    const token = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;
    expect(sessionOf(token({ session_id: 'abc', name: 'João ção ÿþ' }))).toBe('abc');
    expect(sessionOf(token({}))).toBe('');
    expect(sessionOf('lixo')).toBe('');
  });
});
