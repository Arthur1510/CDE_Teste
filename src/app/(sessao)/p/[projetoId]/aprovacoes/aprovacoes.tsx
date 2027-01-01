"use client";

import { cn } from "cn";
import { ListFilter, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { Abas } from "@/components/domain/Abas";
import { SUPERFICIE } from "@/components/domain/Cartao";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { ACIONA_A_LINHA, DataTable, PaginasDaTabela, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { MenuDaLista } from "@/components/domain/MenuDaLista";
import { EtiquetaDeDevolvida, RevisionStatusBadge } from "@/components/domain/RevisionStatusBadge";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { Button, buttonVariants } from "@/components/ui/button";
import type { MaisNova } from "./decisao";
import { podar, type ResultadoDoLote } from "./lote";
import { COLUNA_DE_QUANDO, COLUNA_DO_DOCUMENTO, LARGURA_DA_MESA } from "./largura";
import { contarSelecionados } from "./lote";
import { Mesa } from "./mesa";
import { ResultadoNaMesa, ResumoDoLote } from "./resumo-do-lote";
import type { ItemNaTela, TelaDeAprovacoes, VazioDaFila } from "./tela";

const idDaLinha = (revisaoId: string) => `item-${revisaoId}`;

const SeloDaMaisNova = ({ maisNova: { rxx, pedido } }: { maisNova: MaisNova }) =>
  pedido === "DEVOLVIDO" ? (
    <EtiquetaDeDevolvida rxx={rxx} />
  ) : (
    <RevisionStatusBadge estado="WIP" rxx={rxx} pendente={pedido === "PENDENTE"} />
  );

const colunasDe = (tipo: TelaDeAprovacoes["tipo"], abrir: (item: ItemNaTela) => void): Coluna<ItemNaTela>[] => [
  {
    titulo: "Documento",
    className: COLUNA_DO_DOCUMENTO,
    celula: (item) => (
      <span className="grid gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link
            id={idDaLinha(item.revisaoId)}
            href={item.endereco}
            prefetch={false}
            scroll={false}
            onNavigate={(evento) => {
              evento.preventDefault();
              abrir(item);
            }}
            className={cn(ACIONA_A_LINHA, "flex min-w-0 items-baseline gap-1.5 text-primary")}
          >
            <CodigoDocumento codigo={item.codigo} className="min-w-0 text-xs md:max-w-[clamp(6rem,38cqw,16rem)]" />
            <span className="shrink-0 font-mono text-xs text-foreground">
              {item.rxx}
              {item.versao && <span className="font-normal text-muted-foreground">{` ${item.versao}`}</span>}
            </span>
          </Link>
          {item.apontamentosEmAberto && (
            <span
              title={`${item.apontamentosEmAberto} ${item.apontamentosEmAberto === 1 ? "apontamento em aberto" : "apontamentos em aberto"}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-status-wip-fg/60 bg-status-wip-bg px-1.5 py-0.5 text-xs leading-none font-semibold text-status-wip-fg tabular-nums"
            >
              <TriangleAlert aria-hidden className="size-3 shrink-0" />
              {item.apontamentosEmAberto}
              <span className="sr-only">
                {item.apontamentosEmAberto === 1 ? " apontamento em aberto" : " apontamentos em aberto"}
              </span>
            </span>
          )}
        </span>
        <bdi className="wrap-anywhere">{item.titulo}</bdi>
        {item.maisNova && (
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <SeloDaMaisNova maisNova={item.maisNova} />
          </span>
        )}
      </span>
    ),
  },
  {
    titulo: tipo === "PEDIDO" ? "Pedido" : "Compartilhada",
    semRotuloNaLista: true,
    className: COLUNA_DE_QUANDO,
    celula: ({ haQuanto, quando, quem }) => (
      <span className="flex flex-col max-md:flex-row max-md:flex-wrap max-md:gap-x-2">
        <span>{haQuanto}</span>
        <span className="text-xs text-muted-foreground tabular-nums md:whitespace-nowrap">{quando}</span>
        {quem && <bdi className="text-xs text-muted-foreground wrap-anywhere md:w-max md:max-w-44 md:self-end">{quem}</bdi>}
      </span>
    ),
  },
];

function SemItens({ tipo, vazio }: { tipo: TelaDeAprovacoes["tipo"]; vazio: VazioDaFila }) {
  const acao = (rotulo: string, endereco: string) => (
    <Link href={endereco} className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 md:h-10")}>
      {rotulo}
    </Link>
  );
  const deQue = tipo === "PEDIDO" ? "Nenhum pedido espera decisão" : "Nenhuma revisão compartilhada";
  switch (vazio.motivo) {
    case "NADA":
      return (
        <EstadoVazio titulo={deQue}>
          {tipo === "PEDIDO"
            ? "Quando uma equipe pedir a aprovação de uma revisão, ela aparecerá aqui."
            : "As revisões que você aprovar aparecerão aqui, até serem publicadas."}
        </EstadoVazio>
      );
    case "FILTRO":
      return (
        <EstadoVazio titulo={`${deQue} nesta disciplina`} acao={acao("Limpar filtro", vazio.limpar)}>
          O filtro está em “{vazio.disciplina}”.
        </EstadoVazio>
      );
    case "PAGINA":
      return (
        <EstadoVazio titulo="Não há mais itens" acao={acao("Ir para a primeira página", vazio.primeira)}>
          A lista tem menos páginas do que o endereço pede.
        </EstadoVazio>
      );
  }
}

const BarraDaSelecao = ({
  tipo,
  quantos,
  aoVer,
  aoLimpar,
}: Pick<TelaDeAprovacoes, "tipo"> & { quantos: number; aoVer: () => void; aoLimpar: () => void }) => (
  <div
    className={
      quantos > 0 ? "flex min-h-12 shrink-0 flex-wrap items-center bg-selected py-1 pr-1 pl-4" : "sr-only"
    }
  >
    {/* Já na página antes da primeira marca: sem isso, leitores de tela não a anunciam. */}
    <p role="status" className="mr-auto font-semibold">
      {quantos > 0 && contarSelecionados(tipo, quantos)}
    </p>
    {quantos > 0 && (
      <>
        <Button variant="ghost" onClick={aoVer} className="px-2 text-primary max-md:h-11">
          Ver resumo
        </Button>
        <Button variant="ghost" onClick={aoLimpar} className="px-2 text-primary max-md:h-11">
          Limpar seleção
        </Button>
      </>
    )}
  </div>
);

/** `AO_LADO`: há marcadas, e o resumo só aparece onde cabe com a lista. `ABERTO`: a pessoa pediu para vê-lo. */
type Lote = "FORA" | "AO_LADO" | "ABERTO";

export function Aprovacoes({ projetoId, tela }: { projetoId: string; tela: TelaDeAprovacoes }) {
  const { tipo, itens, vazio } = tela;
  const router = useRouter();
  const [, navegar] = useTransition();
  // A mesa responde ao clique, e não à chegada dos dados: a prancha anterior fecha já.
  const [item, mostrarItem] = useOptimistic(tela.item);
  const irPara = (endereco: string, proximo: string | null) =>
    navegar(() => {
      mostrarItem(proximo);
      router.push(endereco, { scroll: false });
    });

  const [selecao, setSelecao] = useState<{ lista: string; marcadas: ReadonlySet<string> }>({ lista: tela.lista, marcadas: new Set() });
  const [lote, setLote] = useState<Lote>("FORA");
  const [doLote, setDoLote] = useState<(ResultadoDoLote & { readonly lista: string }) | null>(null);
  const resultado = doLote?.lista === tela.lista ? doLote : null;
  const marcadas = selecao.lista === tela.lista ? podar(selecao.marcadas, itens) : [];
  const selecionar = (novas: ReadonlySet<string>) => {
    setDoLote(null);
    setSelecao({ lista: tela.lista, marcadas: novas });
    setLote(novas.size > 0 ? "AO_LADO" : "FORA");
  };

  const voltarALinha = (revisaoId: string | null) =>
    revisaoId && document.getElementById(idDaLinha(revisaoId))?.focus();
  const seguir = (endereco: string) => {
    router.replace(endereco, { scroll: false });
    router.refresh();
  };

  const comLote = marcadas.length > 0 && lote !== "FORA";
  const painel = resultado ? (
    <ResultadoNaMesa key="resultado" resultado={resultado} aoFechar={() => setDoLote(null)} />
  ) : comLote ? (
    <ResumoDoLote
      key="lote"
      projetoId={projetoId}
      tipo={tipo}
      acoes={tela.acoes}
      itens={itens.filter(({ revisaoId }) => marcadas.includes(revisaoId))}
      aoDecidir={(feito) => {
        setDoLote({ ...feito, lista: tela.lista });
        setSelecao({ lista: tela.lista, marcadas: new Set() });
        setLote("FORA");
        seguir(tela.semItem);
      }}
      aoFechar={() => setLote("FORA")}
      soAoLado={lote === "AO_LADO"}
    />
  ) : item ? (
    <Mesa
      key={item}
      projetoId={projetoId}
      situacao={item === tela.item ? tela.mesa : "CARREGANDO"}
      tituloDaLinha={itens.find(({ revisaoId }) => revisaoId === item)?.titulo}
      proximo={tela.proximo}
      aoDecidir={seguir}
      aoFechar={() => {
        voltarALinha(item);
        irPara(tela.semItem, null);
      }}
    />
  ) : (
    itens.length > 0 && (
      <div className={cn(SUPERFICIE, LARGURA_DA_MESA, "max-lg:hidden")}>
        <p className="px-4 py-12 text-center text-muted-foreground">Escolha um item da lista para decidir, ou marque vários.</p>
      </div>
    )
  );

  return (
    <ListaComPainel
      titulo={<TituloDaPagina>Aprovações</TituloDaPagina>}
      acoes={
        <MenuDaLista
          opcoes={tela.filtro.opcoes}
          botao={<Button variant="outline" aria-label={`Disciplina: ${tela.filtro.emVigor}`} className="max-w-full max-md:h-11" />}
        >
          <ListFilter aria-hidden />
          <span className="truncate">{tela.filtro.emVigor}</span>
        </MenuDaLista>
      }
      topo={
        <>
          <Abas rotulo="Aprovações" abas={tela.abas} className="mx-0 px-1 md:mx-0" />
          <BarraDaSelecao
            tipo={tipo}
            quantos={marcadas.length}
            aoVer={() => {
              setDoLote(null);
              setLote("ABERTO");
            }}
            aoLimpar={() => selecionar(new Set())}
          />
        </>
      }
      rodape={<PaginasDaTabela {...tela.paginas} />}
      painel={painel}
      painelNoLugarDaLista={resultado !== null || (comLote ? lote === "ABERTO" : item !== null)}
    >
      <DataTable
        rotulo={tipo === "PEDIDO" ? "Pedidos" : "Compartilhadas"}
        colunas={colunasDe(tipo, (aberto) => {
          setDoLote(null);
          setLote("FORA");
          if (aberto.revisaoId !== item) irPara(aberto.endereco, aberto.revisaoId);
        })}
        itens={itens}
        chave={({ revisaoId }) => revisaoId}
        selecionado={resultado || comLote ? null : item}
        selecao={{
          marcadas: new Set(marcadas),
          aoMudar: selecionar,
          rotulo: ({ codigo, rxx }) => `Selecionar ${codigo} ${rxx}`,
        }}
        vazio={vazio && <SemItens tipo={tipo} vazio={vazio} />}
      />
    </ListaComPainel>
  );
}
