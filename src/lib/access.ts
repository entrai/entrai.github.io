import { deviceId, deviceName } from './device';
import { supabase } from './supabase';

/** Aparelho que ocupa a vaga, e as trocas que restam. */
export interface OtherDevice {
  label: string;
  since: string;
  device_limit: number;
  swaps_left: number;
  swap_limit: number;
  swap_days: number;
  free_at: string | null;
}

export interface Access {
  /** A conta está na lista de liberados e pode ser usada neste aparelho. */
  allowed: boolean;
  /** Pode liberar e bloquear pessoas. */
  admin: boolean;
  /** Só quando o motivo de não abrir é a conta estar em outro aparelho. */
  device?: OtherDevice;
}

export interface Listed {
  email: string;
  is_admin: boolean;
  has_account: boolean;
  device_limit: number;
  extra_swaps: number;
  swaps_used: number;
  devices: { label: string; since: string; last_used: string }[];
}

export interface DeviceRules {
  swap_limit: number;
  swap_days: number;
}

/** Registra este aparelho e diz se a conta pode ser usada nele. `replace` confirma a troca. */
export async function enterDevice(replace = false): Promise<Access> {
  const { data, error } = await supabase.rpc('enter_device', { p_device: deviceId(), p_label: await deviceName(), p_replace: replace });
  if (error) throw error;
  return data as Access;
}

export async function listAccess(): Promise<Listed[]> {
  const { data, error } = await supabase.rpc('list_access');
  if (error) throw error;
  return data as Listed[];
}

export async function allowAccess(email: string) {
  const { error } = await supabase.rpc('allow_access', { p_email: email });
  if (error) throw error;
}

export async function revokeAccess(email: string) {
  const { error } = await supabase.rpc('revoke_access', { p_email: email });
  if (error) throw error;
}

export async function setDeviceLimit(email: string, limit: number) {
  const { error } = await supabase.rpc('set_device_limit', { p_email: email, p_limit: limit });
  if (error) throw error;
}

export async function allowSwap(email: string) {
  const { error } = await supabase.rpc('allow_swap', { p_email: email });
  if (error) throw error;
}

export async function getDeviceRules(): Promise<DeviceRules> {
  const { data, error } = await supabase.rpc('get_device_rules').single<DeviceRules>();
  if (error) throw error;
  return data;
}

export async function setDeviceRules(rules: DeviceRules) {
  const { error } = await supabase.rpc('set_device_rules', { p_swap_limit: rules.swap_limit, p_swap_days: rules.swap_days });
  if (error) throw error;
}
