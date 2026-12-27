// Identifica este aparelho para a regra de um aparelho por conta. Quem decide
// é o banco (enter_device), pela sessão do login; aqui só se diz qual é.

// Fora do prefixo de offline.ts: sair da conta não pode apagar, senão entrar
// de novo no mesmo aparelho gastaria uma troca.
const KEY = 'entrai-aparelho';
let current = '';

export function deviceId(): string {
  try {
    current ||= localStorage.getItem(KEY) ?? '';
    if (!current) localStorage.setItem(KEY, (current = crypto.randomUUID()));
  } catch {
    current ||= crypto.randomUUID(); // armazenamento bloqueado: vale até fechar
  }
  return current;
}

/** Nome que a pessoa reconhece: "Samsung SM-S911B", "iPhone", "Computador Windows". */
export function nameDevice(userAgent: string, touchPoints: number, model = ''): string {
  if (model) return /^SM-/i.test(model) ? `Samsung ${model}` : model;
  if (/iPhone/.test(userAgent)) return 'iPhone';
  // O iPad se apresenta como Mac, mas tem tela de toque.
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'iPad';
  if (/Android/.test(userAgent)) return 'Celular Android';
  if (/Windows/.test(userAgent)) return 'Computador Windows';
  if (/Macintosh/.test(userAgent)) return 'Computador Mac';
  if (/CrOS|Linux/.test(userAgent)) return 'Computador';
  return 'Aparelho';
}

type Hints = { getHighEntropyValues: (hints: string[]) => Promise<{ model?: string }> };

export async function deviceName(): Promise<string> {
  const hints = (navigator as { userAgentData?: Hints }).userAgentData;
  const { model } = (await hints?.getHighEntropyValues(['model']).catch(() => null)) ?? {};
  return nameDevice(navigator.userAgent, navigator.maxTouchPoints, model).slice(0, 60);
}

/** Sessão do login dentro do token. Muda a cada entrada na conta, não a cada renovação. */
export function sessionOf(token: string): string {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return String((JSON.parse(atob(payload)) as { session_id?: string }).session_id ?? '');
  } catch {
    return '';
  }
}
