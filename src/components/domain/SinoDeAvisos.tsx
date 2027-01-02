import { cn } from "cn";
import { Bell } from "lucide-react";
import Link from "next/link";
import { Contador } from "./Contador";

const nomeDoSino = (naoLidos: number) =>
  naoLidos === 0 ? "Avisos" : `Avisos, ${naoLidos} ${naoLidos === 1 ? "não lido" : "não lidos"}`;

/** O contador faz parte da largura do link: "99+" o alarga, em vez de passar por cima do botão da conta. */
export const SinoDeAvisos = ({ projetoId, naoLidos, atual }: { projetoId: string; naoLidos: number; atual: boolean }) => (
  <Link
    href={`/p/${projetoId}/avisos`}
    title="Avisos"
    aria-label={nomeDoSino(naoLidos)}
    aria-current={atual ? "page" : undefined}
    className={cn(
      "relative isolate flex h-11 min-w-11 shrink-0 items-start rounded-lg pl-3 outline-none focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:text-primary md:h-10 md:min-w-10 md:pl-2.5",
      // No celular, o fundo é menor que a área de toque, para não encostar no topo da tela nem na busca.
      "before:absolute before:inset-1 before:-z-10 before:rounded-lg hover:before:bg-muted aria-[current=page]:before:bg-selected md:before:inset-0",
    )}
  >
    <Bell aria-hidden className="my-auto size-5 shrink-0" />
    {naoLidos > 0 && <Contador contagem={naoLidos} className="static mt-0.5 -ml-2 shrink-0 md:mt-0 md:-ml-2.5" />}
  </Link>
);
