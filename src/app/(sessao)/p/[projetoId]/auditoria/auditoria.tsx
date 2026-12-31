"use client";

import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { DataTable, PaginasDaTabela, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { MenuDaLista } from "@/components/domain/MenuDaLista";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { Button, buttonVariants } from "@/components/ui/button";
import type { FiltroDaAuditoria, RegistroNaTela, TelaDeAuditoria, VazioDaAuditoria } from "./tela";

export const COLUNAS_CARREGANDO = [
  { titulo: "Quando", className: "md:w-40" },
  { titulo: "Quem", className: "md:w-48" },
  { titulo: "Ação", className: "md:w-48" },
  { titulo: "Alvo" },
] as const;

const COLUNAS: readonly Coluna<RegistroNaTela>[] = [
  {
    titulo: "Quando",
    className: "md:w-40 md:whitespace-nowrap",
    celula: ({ quando }) => <span className="text-muted-foreground tabular-nums">{quando}</span>,
  },
  {
    titulo: "Quem",
    className: "md:w-48",
    celula: ({ quem }) => <bdi className="font-semibold wrap-anywhere">{quem}</bdi>,
  },
  {
    titulo: "Ação",
    className: "md:w-48",
    celula: ({ acao, conteudoProprio }) => (
      <span className="grid gap-0.5">
        <span>{acao}</span>
        {conteudoProprio && <span className="text-xs text-muted-foreground">Conteúdo próprio</span>}
      </span>
    ),
  },
  {
    titulo: "Alvo",
    celula: ({ alvo, alvoEmCodigo, detalhe }) => (
      <div className="grid gap-1">
        <bdi className={cn("wrap-anywhere", alvoEmCodigo && "font-mono text-xs")}>{alvo}</bdi>
        {detalhe && (
          <p className="text-xs whitespace-pre-line text-muted-foreground wrap-anywhere">
            <span className="font-semibold text-foreground">{detalhe.rotulo}:</span> {detalhe.texto}
          </p>
        )}
      </div>
    ),
  },
];

const BotaoDeFiltro = ({ rotulo, filtro }: { rotulo: string; filtro: FiltroDaAuditoria }) => (
  <MenuDaLista
    opcoes={filtro.opcoes}
    botao={
      <Button
        variant="outline"
        aria-label={`${rotulo}: ${filtro.emVigor}`}
        className="max-w-full justify-between gap-2 border-input text-foreground hover:bg-surface sm:max-w-72 max-md:h-11"
      />
    }
  >
    <span className="truncate">{filtro.emVigor}</span>
    <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
  </MenuDaLista>
);

function SemRegistros({ vazio }: { vazio: VazioDaAuditoria }) {
  const acao = (rotulo: string, endereco: string) => (
    <Link href={endereco} className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 md:h-10")}>
      {rotulo}
    </Link>
  );
  switch (vazio.motivo) {
    case "NADA":
      return (
        <EstadoVazio titulo="Ainda não há registros">
          As ações feitas neste projeto aparecerão aqui, em ordem cronológica.
        </EstadoVazio>
      );
    case "PERIODO":
      return (
        <EstadoVazio
          titulo="Nenhum registro neste período"
          acao={acao("Ver todo o histórico", vazio.verTudo)}
        >
          Não há ações registradas em “{vazio.periodo}”.
        </EstadoVazio>
      );
    case "FILTRO":
      return (
        <EstadoVazio titulo="Nenhum registro para o filtro" acao={acao("Limpar filtros", vazio.limpar)}>
          Altere ou limpe os filtros para ver outros registros do projeto.
        </EstadoVazio>
      );
    case "PAGINA":
      return (
        <EstadoVazio titulo="Não há mais registros" acao={acao("Ir para a primeira página", vazio.primeira)}>
          A auditoria tem menos páginas do que o endereço pede.
        </EstadoVazio>
      );
  }
}

export const TituloDaAuditoria = () => (
  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
    <TituloDaPagina>Auditoria</TituloDaPagina>
    <span className="text-xs text-muted-foreground">Não pode ser editada nem excluída</span>
  </div>
);

export function Auditoria({ tela }: { tela: TelaDeAuditoria }) {
  const { filtros, registros, vazio, paginas } = tela;
  return (
    <ListaComPainel
      titulo={<TituloDaAuditoria />}
      acoes={
        <>
          <BotaoDeFiltro rotulo="Pessoa" filtro={filtros.pessoa} />
          <BotaoDeFiltro rotulo="Ações" filtro={filtros.grupo} />
          <BotaoDeFiltro rotulo="Período" filtro={filtros.periodo} />
          {filtros.limpar && (
            <Link
              href={filtros.limpar}
              className={cn(buttonVariants({ variant: "ghost" }), "px-2 text-primary max-md:h-11")}
            >
              Limpar filtros
            </Link>
          )}
        </>
      }
      rodape={<PaginasDaTabela {...paginas} />}
    >
      <DataTable
        rotulo="Auditoria"
        colunas={COLUNAS}
        itens={registros}
        chave={({ id }) => String(id)}
        vazio={vazio && <SemRegistros vazio={vazio} />}
      />
    </ListaComPainel>
  );
}
