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

/** Uma caixa por linha e, no cabeçalho, a de todas. Quem usa a tabela guarda o que está marcado. */
export interface SelecaoDaTabela<T> {
  /** As de `chave`. */
  readonly marcadas: ReadonlySet<string>;
  readonly aoMudar: (marcadas: ReadonlySet<string>) => void;
  /** Para leitores de tela: o que a caixa da linha marca. */
  readonly rotulo: (item: T) => string;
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
const FIXA = "md:sticky md:bg-card";
/**
 * Só a primeira das fixas: diz que há colunas escondidas atrás dela, e some ao chegar ao fim da rolagem.
 * No respiro da própria coluna: fora dela, cobriria o fim da vizinha.
 */
const BORDA_DAS_FIXAS =
  "md:after:borda-de-rolagem md:after:pointer-events-none md:after:absolute md:after:inset-y-0 md:after:left-0 md:after:w-2 md:after:border-l md:after:border-border md:after:bg-linear-to-r md:after:from-foreground/15 md:after:to-transparent";

/** Acima do link que cobre a linha, e com 44 px de alvo. */
const Caixa = ({
  rotulo,
  marcada,
  parcial = false,
  aoMudar,
}: {
  rotulo: string;
  marcada: boolean;
  parcial?: boolean;
  aoMudar: (marcada: boolean) => void;
}) => (
  <label className="grid size-11 cursor-pointer place-items-center">
    <input
      type="checkbox"
      aria-label={rotulo}
      checked={marcada}
      ref={(caixa) => {
        if (caixa) caixa.indeterminate = parcial;
      }}
      onChange={({ target }) => aoMudar(target.checked)}
      className="size-4.5 shrink-0 rounded-sm accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring"
    />
  </label>
);

/** O que a lista mostra continua à direita da caixa também quando a tabela vira lista. */
const CELULA_DA_CAIXA = "z-1 max-md:absolute max-md:top-1 max-md:left-1 md:relative md:w-11 md:pl-1";

export function DataTable<T>({
  rotulo,
  colunas,
  itens,
  chave,
  selecionado,
  selecao,
  vazio,
}: {
  rotulo: string;
  colunas: readonly Coluna<T>[];
  itens: readonly T[];
  chave: (item: T) => string;
  selecionado?: string | null;
  /** Sem ela, a tabela não tem caixas. */
  selecao?: SelecaoDaTabela<T>;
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

  const marcadasAqui = selecao ? itens.filter((item) => selecao.marcadas.has(chave(item))).length : 0;
  const marcar = (item: T, marcada: boolean) => {
    const marcadas = new Set(selecao!.marcadas);
    if (marcada) marcadas.add(chave(item));
    else marcadas.delete(chave(item));
    selecao!.aoMudar(marcadas);
  };

  const primeiraFixa = colunas.findIndex(({ fixaADireita }) => fixaADireita);
  return (
    <table role="table" aria-label={rotulo} className={TABELA}>
      <thead role="rowgroup" className="max-md:hidden">
        <tr role="row">
          {selecao && (
            <th role="columnheader" scope="col" className={cn(CABECALHO, "w-11 py-0 pr-0 pl-1")}>
              <Caixa
                rotulo="Selecionar todos desta página"
                marcada={marcadasAqui === itens.length}
                parcial={marcadasAqui > 0 && marcadasAqui < itens.length}
                aoMudar={(todas) => selecao.aoMudar(new Set(todas ? itens.map(chave) : []))}
              />
            </th>
          )}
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
              selecao && "max-md:pl-13",
              "not-aria-[current=true]:has-[a,button]:hover:bg-surface aria-[current=true]:bg-selected aria-[current=true]:shadow-[inset_3px_0_0_var(--primary)]",
            )}
          >
            {selecao && (
              <td role="cell" className={CELULA_DA_CAIXA}>
                <Caixa
                  rotulo={selecao.rotulo(item)}
                  marcada={selecao.marcadas.has(chave(item))}
                  aoMudar={(marcada) => marcar(item, marcada)}
                />
              </td>
            )}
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

interface ColunaCarregando extends Pick<Coluna<never>, "titulo" | "className"> {
  /** A barra é um bloco, e não segue o alinhamento do texto. */
  readonly aDireita?: boolean;
}

export function DataTableCarregando({
  colunas: titulosOuColunas,
  comCaixas = false,
  alturaDaLinha,
}: {
  colunas: readonly (string | ColunaCarregando)[];
  /** A tabela que vem tem seleção. */
  comCaixas?: boolean;
  /** A das linhas que vêm, em classe, quando têm mais de uma de texto: a lista não salta ao chegar. */
  alturaDaLinha?: string;
}) {
  const colunas = titulosOuColunas.map((coluna): ColunaCarregando => (typeof coluna === "string" ? { titulo: coluna } : coluna));
  const caixa = (
    <div className="grid size-11 place-items-center">
      <Skeleton className="size-4.5" />
    </div>
  );
  return (
    <div role="status">
      <span className="sr-only">Carregando…</span>
      <table aria-hidden className={TABELA}>
        <thead className="max-md:hidden">
          <tr>
            {comCaixas && <th className={cn(CABECALHO, "w-11 py-0 pr-0 pl-1")}>{caixa}</th>}
            {colunas.map(({ titulo, className }) => (
              <th key={titulo} className={cn(CABECALHO, className)}>
                {titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-md:block">
          {Array.from({ length: 5 }, (_, linha) => (
            <tr key={linha} className={cn(LINHA, comCaixas && "max-md:pl-13", alturaDaLinha)}>
              {comCaixas && <td className={CELULA_DA_CAIXA}>{caixa}</td>}
              {colunas.map(({ titulo, className, aDireita }) => (
                <td key={titulo} className={cn(CELULA, className)}>
                  <Skeleton className={cn("h-4 w-2/3", aDireita && "md:ml-auto")} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AvisoDeFalha({ titulo, tentarDeNovo }: { titulo?: ReactNode; tentarDeNovo: () => void }) {
  return (
    <div className={cn("grid gap-4 p-4 md:p-6", titulo && "pt-3 md:pt-5")}>
      {titulo && <div className="flex min-h-10 items-center">{titulo}</div>}
      <Cartao role="alert" className="grid justify-items-start gap-3">
        <p>Não foi possível carregar a lista. Pode ser uma falha passageira.</p>
        <Button variant="outline" onClick={tentarDeNovo} className="h-11 md:h-10">
          Tentar de novo
        </Button>
      </Cartao>
    </div>
  );
}

/** Em volta de quem carrega os dados: a falha fica na tabela, e o resto da tela continua. `titulo`: o da página, se ele também está dentro. */
export const DataTableComFalha = catchError(({ titulo }: { titulo?: ReactNode }, { retry }: ErrorInfo) => (
  <AvisoDeFalha titulo={titulo} tentarDeNovo={() => retry()} />
));
