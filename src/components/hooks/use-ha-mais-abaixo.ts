import { useEffect, useRef, useState } from "react";

/** O respiro do fim não conta: sem texto escondido, não há o que avisar. */
const RESPIRO_EM_PX = 24;

/** Para uma área que rola e tem um só filho, com tudo dentro: diz se parte dele está abaixo do que se vê. */
export function useHaMaisAbaixo<T extends HTMLElement>() {
  const area = useRef<T>(null);
  const [haMais, setHaMais] = useState(false);
  useEffect(() => {
    const alvo = area.current!;
    const medir = () => setHaMais(alvo.scrollHeight - alvo.clientHeight - alvo.scrollTop > RESPIRO_EM_PX);
    const aoMudarDeAltura = new ResizeObserver(medir);
    aoMudarDeAltura.observe(alvo);
    aoMudarDeAltura.observe(alvo.firstElementChild!);
    alvo.addEventListener("scroll", medir, { passive: true });
    return () => {
      aoMudarDeAltura.disconnect();
      alvo.removeEventListener("scroll", medir);
    };
  }, []);
  return [area, haMais] as const;
}
