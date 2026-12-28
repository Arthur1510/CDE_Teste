"use client";

import { useSyncExternalStore } from "react";

/** No servidor, que não sabe a largura da tela, responde como em uma tela larga. */
export const useConsultaDeMidia = (consulta: string) =>
  useSyncExternalStore(
    (aoMudar) => {
      const midia = window.matchMedia(consulta);
      midia.addEventListener("change", aoMudar);
      return () => midia.removeEventListener("change", aoMudar);
    },
    () => window.matchMedia(consulta).matches,
    () => true,
  );
