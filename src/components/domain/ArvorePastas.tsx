"use client";

import { cn } from "cn";
import { ChevronRight, Files, Folder } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { PastaDaArvore } from "@/core/domain/estrutura-pastas";
import { IconeDoEstado } from "./RevisionStatusBadge";

/** Só leitura, com todos os níveis abertos. São todos gerais: as subpastas não entram na prévia. */
export function ArvorePastas({ rotulo, pastas }: { rotulo?: string; pastas: readonly PastaDaArvore[] }) {
  return (
    <ul aria-label={rotulo} className="grid gap-0.5">
      {pastas.map(({ chave, nome, codigo, pastas: filhas }) => (
        <li key={chave} className="grid gap-0.5">
          <span className="flex min-h-7 items-center gap-2">
            <Folder aria-hidden className="size-4 shrink-0 fill-current text-primary" />
            {codigo && <span className="font-mono text-xs">{codigo}</span>}
            <span className="min-w-0 wrap-anywhere">{nome}</span>
          </span>
          {filhas.length > 0 && (
            <div className="ml-2 border-l pl-4">
              <ArvorePastas pastas={filhas} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export interface PastaNavegavel {
  /** Única na árvore inteira, e a mesma quando só a ordem da lista muda. */
  readonly chave: string;
  readonly nome: string;
  readonly endereco: string;
  readonly icone: EstadoDaRevisao | "TODOS" | "NIVEL_GERAL" | "SUBPASTA";
  /** Calculado no servidor. */
  readonly documentos: number;
  readonly atual: boolean;
  /** A aberta está dentro desta. */
  readonly noCaminho: boolean;
  readonly pastas: readonly PastaNavegavel[];
}

function IconeDaPasta({ icone }: Pick<PastaNavegavel, "icone">) {
  if (icone === "TODOS") return <Files aria-hidden className="size-4 shrink-0 text-primary" />;
  if (icone === "NIVEL_GERAL") return <Folder aria-hidden className="size-4 shrink-0 fill-current text-primary" />;
  if (icone === "SUBPASTA") return <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
  return <IconeDoEstado estado={icone} />;
}

const emOrdem = (pastas: readonly PastaNavegavel[]): PastaNavegavel[] =>
  pastas.flatMap((pasta) => [pasta, ...emOrdem(pasta.pastas)]);

/** Links, e não um `tree`: cada pasta é um endereço, e o Tab basta para chegar a todas. A aberta já vem à vista. */
export function NavegacaoDePastas({
  pastas,
  aoEscolher,
}: {
  pastas: readonly PastaNavegavel[];
  aoEscolher?: () => void;
}) {
  const atual = emOrdem(pastas).find((pasta) => pasta.atual)?.chave;
  const [visto, setVisto] = useState(atual);
  const [escolhidas, setEscolhidas] = useState<Readonly<Record<string, boolean>>>({});
  if (atual !== visto) {
    setVisto(atual);
    // O que foi fechado à mão não pode esconder a pasta que a pessoa acabou de abrir.
    setEscolhidas(Object.fromEntries(Object.entries(escolhidas).filter(([, aberta]) => aberta)));
  }

  const nivel = (irmas: readonly PastaNavegavel[]) => (
    <ul className="grid gap-0.5 in-[ul]:ml-3">
      {irmas.map((pasta) => {
        const temFilhas = pasta.pastas.length > 0;
        const aberta = temFilhas && (escolhidas[pasta.chave] ?? (pasta.atual || pasta.noCaminho));
        return (
          <li key={pasta.chave} className="grid gap-0.5">
            <div className="flex items-center">
              {temFilhas ? (
                <button
                  type="button"
                  aria-expanded={aberta}
                  aria-label={`Pastas de ${pasta.nome}`}
                  onClick={() => setEscolhidas((antes) => ({ ...antes, [pasta.chave]: !aberta }))}
                  className="flex h-9 w-6 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring max-md:size-11"
                >
                  <ChevronRight aria-hidden className={cn("size-4", aberta && "rotate-90")} />
                </button>
              ) : (
                <span className="w-6 shrink-0 max-md:w-11" />
              )}
              <Link
                href={pasta.endereco}
                prefetch={false}
                scroll={false}
                aria-current={pasta.atual ? "page" : undefined}
                onNavigate={() => {
                  setEscolhidas((antes) => ({ ...antes, [pasta.chave]: true }));
                  aoEscolher?.();
                }}
                className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:bg-selected aria-[current=page]:font-bold aria-[current=page]:text-primary-strong max-md:min-h-11"
              >
                <IconeDaPasta icone={pasta.icone} />
                <span className="min-w-0 flex-1 wrap-anywhere">{pasta.nome}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {pasta.documentos}
                  <span className="sr-only"> {pasta.documentos === 1 ? "documento" : "documentos"}</span>
                </span>
              </Link>
            </div>
            {aberta && nivel(pasta.pastas)}
          </li>
        );
      })}
    </ul>
  );

  return <nav aria-label="Pastas">{nivel(pastas)}</nav>;
}
