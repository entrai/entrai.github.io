import { supabase } from './supabase';

export interface Access {
  /** A conta está na lista de liberados. */
  allowed: boolean;
  /** Pode liberar e bloquear pessoas. */
  admin: boolean;
}

export interface Listed {
  email: string;
  is_admin: boolean;
  has_account: boolean;
}

export async function myAccess(): Promise<Access> {
  const { data, error } = await supabase.rpc('my_access').single<Access>();
  if (error) throw error;
  return data;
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
