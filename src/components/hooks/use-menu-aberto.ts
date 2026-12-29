"use client";

import { useSyncExternalStore } from "react";
import { COOKIE_DO_MENU } from "../lib/menu-lembrado";

const UM_ANO_EM_SEGUNDOS = 31_536_000;
const ouvintes = new Set<() => void>();

const ler = () => document.cookie.split("; ").includes(`${COOKIE_DO_MENU}=1`);

function lembrar(aberto: boolean) {
  document.cookie = `${COOKIE_DO_MENU}=${aberto ? 1 : 0}; path=/; max-age=${UM_ANO_EM_SEGUNDOS}; samesite=lax`;
  for (const avisar of ouvintes) avisar();
}

function assinar(aoMudar: () => void) {
  ouvintes.add(aoMudar);
  return () => void ouvintes.delete(aoMudar);
}

/** A escolha da pessoa neste navegador. Um cookie, e não o `localStorage`, para o servidor já desenhar a tela certa. */
export const useMenuAberto = (noServidor: boolean) =>
  [useSyncExternalStore(assinar, ler, () => noServidor), lembrar] as const;
