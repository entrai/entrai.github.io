import { useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'react-router';
import { startActivity, track } from '../lib/activity';
import { screenOf } from '../lib/visits';

/** Registra as telas que a conta abre. Sem conta liberada, não registra nada. */
export function useActivity(userId: string | null) {
  const { pathname } = useLocation();
  // Antes dos efeitos das telas: o imóvel que abre na hora já encontra o registro ligado.
  useLayoutEffect(() => (userId ? startActivity(userId) : undefined), [userId]);
  useEffect(() => {
    const screen = userId && screenOf(pathname);
    if (screen) track(screen);
  }, [userId, pathname]);
}
