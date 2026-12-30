"use client";

import { cn } from "cn";
import { ArrowDown, ArrowUp } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Cartao } from "./Cartao";

export interface Coluna<T> {
  readonly titulo: string;
  /** Só para leitores de tela: o que está na célula já se explica. */
  readonly tituloOculto?: boolean;
  /** Quando dois títulos podem ser iguais. */
  readonly chave?: string;
  /** Fica à vista quando a tabela rola de lado. A distância, em classe, é a largura das fixas à direita desta. */
  readonly fixaADireita?: "md:right-0" | "md:right-24";
  /** `posicao`: a da linha na tela, a partir de zero. */
  readonly celula: (item: T, posicao: number) => ReactNode;
  /** Presente: a pessoa pode ordenar por esta coluna. */
  readonly ordenarPor?: (item: T) => string;
  /** No lugar de `ordenarPor`, quando quem ordena é o servidor: a página já veio na ordem, e outra é outro endereço. */
  readonly ordemNoServidor?: { readonly direcao: "ascending" | "descending" | null; readonly endereco: string };
  /** Na lista das telas estreitas, a célula aparece sem o título na frente. */
  readonly semRotuloNaLista?: boolean;
  /** Do cabeçalho e das células: quando a coluna aparece, por exemplo. */
  readonly className?: string;
}

/** Para o botão ou link da primeira coluna: a linha inteira passa a acioná-lo. */
export const ACIONA_A_LINHA =
  "rounded-sm text-left font-semibold outline-none wrap-anywhere after:absolute after:inset-0 hover:underline focus-visible:ring-3 focus-visible:ring-ring";

// Em telas estreitas a tabela vira lista, e `display` tira os papéis de tabela que o navegador daria sozinho.
const TABELA = "w-full border-collapse max-md:block";
const CABECALHO =
  "sticky top-0 z-10 h-11 bg-card px-4 py-1.5 text-left text-xs font-bold text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]";
const LINHA = "relative border-b border-divider last:border-b-0 max-md:grid max-md:gap-1 max-md:px-4 max-md:py-3 md:h-12";
const CELULA = "md:px-4 md:py-1.5";
const ORDENAVEL =
  "flex w-fit items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring";
/** O degradê encobre aos poucos o que passa por baixo, e some sozinho quando a tabela cabe na tela. */
const FIXA =
  "md:sticky md:bg-card md:before:pointer-events-none md:before:absolute md:before:top-0 md:before:bottom-px md:before:-left-4 md:before:w-4 md:before:bg-linear-to-l md:before:from-card md:before:to-transparent";
/** Só a primeira das fixas: diz que há colunas escondidas atrás dela, e some ao chegar ao fim da rolagem. */
const BORDA_DAS_FIXAS =
  "md:after:borda-de-rolagem md:after:pointer-events-none md:after:absolute md:after:inset-y-0 md:after:-left-2 md:after:w-2 md:after:border-r md:after:border-border md:after:bg-linear-to-l md:after:from-foreground/15 md:after:to-transparent";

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

  const primeiraFixa = colunas.findIndex(({ fixaADireita }) => fixaADireita);
  return (
    <table role="table" aria-label={rotulo} className={TABELA}>
      <thead role="rowgroup" className="max-md:hidden">
        <tr role="row">
          {colunas.map((coluna, indice) => {
            const { titulo, tituloOculto, chave: chaveDaColuna = titulo, ordenarPor, ordemNoServidor, fixaADireita } = coluna;
            const daTela = ordem?.coluna === indice ? (ordem.crescente ? "ascending" : "descending") : undefined;
            const direcao = ordemNoServidor ? (ordemNoServidor.direcao ?? undefined) : daTela;
            const Seta = direcao === "descending" ? ArrowDown : ArrowUp;
            const comSeta = (
              <>
                {titulo}
                <Seta aria-hidden className={cn("size-3", !direcao && "invisible")} />
              </>
            );
            return (
              <th
                key={chaveDaColuna}
                role="columnheader"
                scope="col"
                aria-sort={direcao}
                className={cn(
                  CABECALHO,
                  fixaADireita && [FIXA, "md:z-20", fixaADireita],
                  indice === primeiraFixa && BORDA_DAS_FIXAS,
                  coluna.className,
                )}
              >
                {ordemNoServidor ? (
                  <Link href={ordemNoServidor.endereco} prefetch={false} scroll={false} className={ORDENAVEL}>
                    {comSeta}
                  </Link>
                ) : ordenarPor ? (
                  <button type="button" onClick={() => ordenar(indice)} className={ORDENAVEL}>
                    {comSeta}
                  </button>
                ) : tituloOculto ? (
                  <span className="sr-only">{titulo}</span>
                ) : (
                  titulo
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {ordenados.map((item, posicao) => (
          <tr
            key={chave(item)}
            role="row"
            aria-current={chave(item) === selecionado ? "true" : undefined}
            className={cn(
              LINHA,
              "not-aria-[current=true]:has-[a,button]:hover:bg-surface aria-[current=true]:bg-selected aria-[current=true]:shadow-[inset_3px_0_0_var(--primary)]",
            )}
          >
            {colunas.map(({ titulo, tituloOculto, chave: chaveDaColuna = titulo, celula, fixaADireita, ...coluna }, indice) => (
              <td
                key={chaveDaColuna}
                role="cell"
                className={cn(
                  CELULA,
                  fixaADireita && [FIXA, "md:z-1", fixaADireita],
                  indice === primeiraFixa && BORDA_DAS_FIXAS,
                  coluna.className,
                )}
              >
                {indice > 0 && !tituloOculto && !coluna.semRotuloNaLista && (
                  <span className="text-xs text-muted-foreground md:hidden">{titulo}: </span>
                )}
                {celula(item, posicao)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const PAGINA =
  "inline-flex h-11 items-center rounded-lg px-3 font-semibold text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring md:h-10";

/** O rodapé de uma tabela que o servidor entrega em páginas. */
export const PaginasDaTabela = ({
  resumo,
  anterior,
  proxima,
}: {
  /** Quantos itens há e quais estão na tela. */
  resumo: string;
  anterior: string | null;
  proxima: string | null;
}) => (
  <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-4 border-t border-divider px-4 py-1">
    <p role="status" className="text-xs text-muted-foreground tabular-nums">
      {resumo}
    </p>
    {(anterior || proxima) && (
      <nav aria-label="Páginas" className="-mr-3 flex">
        {anterior && (
          <Link href={anterior} prefetch={false} className={PAGINA}>
            Anterior
          </Link>
        )}
        {proxima && (
          <Link href={proxima} prefetch={false} className={PAGINA}>
            Próxima página
          </Link>
        )}
      </nav>
    )}
  </div>
);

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
