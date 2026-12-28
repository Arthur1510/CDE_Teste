"use client";

import { cn } from "cn";
import { ArrowDown, ArrowUp } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Cartao } from "./Cartao";

export interface Coluna<T> {
  readonly titulo: string;
  readonly celula: (item: T) => ReactNode;
  /** Presente: a pessoa pode ordenar por esta coluna. */
  readonly ordenarPor?: (item: T) => string;
}

/** Para o botão ou link da primeira coluna: a linha inteira passa a acioná-lo. */
export const ACIONA_A_LINHA =
  "rounded-sm text-left font-semibold outline-none wrap-anywhere after:absolute after:inset-0 hover:underline focus-visible:ring-3 focus-visible:ring-ring";

// Em telas estreitas a tabela vira lista, e `display` tira os papéis de tabela que o navegador daria sozinho.
const TABELA = "w-full border-collapse max-md:block";
const CABECALHO =
  "sticky top-0 z-10 h-11 bg-card px-4 text-left text-xs font-bold text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]";
const LINHA = "relative border-b border-divider last:border-b-0 max-md:grid max-md:gap-1 max-md:px-4 max-md:py-3 md:h-12";
const CELULA = "md:px-4 md:py-1.5";

export function DataTable<T>({
  rotulo,
  colunas,
  itens,
  chave,
  selecionado,
  vazio,
}: {
  rotulo: string;
  colunas: readonly Coluna<T>[];
  itens: readonly T[];
  chave: (item: T) => string;
  selecionado?: string | null;
  vazio: ReactNode;
}) {
  const [ordem, setOrdem] = useState<{ coluna: number; crescente: boolean } | null>(null);
  if (itens.length === 0) return vazio;

  const valor = ordem && colunas[ordem.coluna].ordenarPor;
  const ordenados = valor
    ? itens.toSorted((a, b) => valor(a).localeCompare(valor(b), "pt-BR") * (ordem.crescente ? 1 : -1))
    : itens;
  const ordenar = (coluna: number) =>
    setOrdem({ coluna, crescente: ordem?.coluna === coluna ? !ordem.crescente : true });

  return (
    <table role="table" aria-label={rotulo} className={TABELA}>
      <thead role="rowgroup" className="max-md:hidden">
        <tr role="row">
          {colunas.map(({ titulo, ordenarPor }, indice) => {
            const direcao = ordem?.coluna === indice ? (ordem.crescente ? "ascending" : "descending") : undefined;
            const Seta = direcao === "descending" ? ArrowDown : ArrowUp;
            return (
              <th key={titulo} role="columnheader" scope="col" aria-sort={direcao} className={CABECALHO}>
                {ordenarPor ? (
                  <button
                    type="button"
                    onClick={() => ordenar(indice)}
                    className="flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
                  >
                    {titulo}
                    <Seta aria-hidden className={cn("size-3", !direcao && "invisible")} />
                  </button>
                ) : (
                  titulo
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {ordenados.map((item) => (
          <tr
            key={chave(item)}
            role="row"
            aria-current={chave(item) === selecionado ? "true" : undefined}
            className={cn(
              LINHA,
              "not-aria-[current=true]:has-[a,button]:hover:bg-surface aria-[current=true]:bg-selected aria-[current=true]:shadow-[inset_3px_0_0_var(--primary)]",
            )}
          >
            {colunas.map(({ titulo, celula }, indice) => (
              <td key={titulo} role="cell" className={CELULA}>
                {indice > 0 && <span className="text-xs text-muted-foreground md:hidden">{titulo}: </span>}
                {celula(item)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function DataTableCarregando({ colunas }: { colunas: readonly string[] }) {
  return (
    <div role="status">
      <span className="sr-only">Carregando…</span>
      <table aria-hidden className={TABELA}>
        <thead className="max-md:hidden">
          <tr>
            {colunas.map((titulo) => (
              <th key={titulo} className={CABECALHO}>
                {titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-md:block">
          {Array.from({ length: 5 }, (_, linha) => (
            <tr key={linha} className={LINHA}>
              {colunas.map((titulo) => (
                <td key={titulo} className={CELULA}>
                  <Skeleton className="h-4 w-2/3" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AvisoDeFalha({ tentarDeNovo }: { tentarDeNovo: () => void }) {
  return (
    <div className="p-4 md:p-6">
      <Cartao role="alert" className="grid justify-items-start gap-3">
        <p>Não foi possível carregar a lista. Pode ser uma falha passageira.</p>
        <Button variant="outline" onClick={tentarDeNovo} className="h-11 md:h-10">
          Tentar de novo
        </Button>
      </Cartao>
    </div>
  );
}

/** Em volta de quem carrega os dados: a falha fica na tabela, e o resto da tela continua. */
export const DataTableComFalha = catchError((_: object, { retry }: ErrorInfo) => (
  <AvisoDeFalha tentarDeNovo={() => retry()} />
));
