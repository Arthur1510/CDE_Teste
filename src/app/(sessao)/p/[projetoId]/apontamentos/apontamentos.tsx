"use client";

import { cn } from "cn";
import { Columns3, ImageIcon, LayoutGrid, MapPin, MessageSquare, Plus, Table } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { ActionBar } from "@/components/domain/ActionBar";
import { ApontamentoCard } from "@/components/domain/ApontamentoCard";
import { ApontamentoDetalhe } from "@/components/domain/ApontamentoDetalhe";
import { ApontamentoForm } from "@/components/domain/ApontamentoForm";
import { ApontamentoStatusBadge, SeloDeVisibilidade } from "@/components/domain/ApontamentoStatusBadge";
import type { ApontamentoResumoNaUi, OpcoesParaApontamentoNaUi } from "@/components/domain/apontamento-tipos";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { ACIONA_A_LINHA, DataTable, PaginasDaTabela, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { InspectorPanel } from "@/components/domain/InspectorPanel";
import { KanbanApontamentos } from "@/components/domain/KanbanApontamentos";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  alterarStatusApontamentoAction,
  alterarVisibilidadeApontamentoAction,
  atualizarApontamentoAction,
  comentarApontamentoAction,
  criarApontamentoAction,
  prepararNovoApontamentoAction,
  removerImagemApontamentoAction,
  vincularPranchaApontamentoAction,
} from "./actions";
import {
  enderecoDosApontamentos,
  lerEstadoDosApontamentos,
  type EstadoDosApontamentos,
  type VisaoDeApontamentos,
} from "./endereco";
import { FiltrosDeApontamentos } from "./filtros";
import type { TelaDeApontamentos, VazioDosApontamentos } from "./tela";
import { enviarImagemEmDuasFases } from "./upload-imagem";

const CHAVE_VISAO = "cde.apontamentos.visao";
const ouvintesDaVisao = new Set<() => void>();

function lerVisaoSalva(): VisaoDeApontamentos {
  if (typeof window === "undefined") return "cards";
  try {
    const salva = window.localStorage.getItem(CHAVE_VISAO);
    if (salva === "cards" || salva === "tabela" || salva === "kanban") return salva;
  } catch {
    // Armazenamento indisponível em contextos restritos.
  }
  return "cards";
}

function salvarVisaoLocal(visao: VisaoDeApontamentos) {
  try {
    window.localStorage.setItem(CHAVE_VISAO, visao);
  } catch {
    // Ignora falha de quota ou modo privado.
  }
  for (const notificar of ouvintesDaVisao) notificar();
}

function inscreverVisao(callback: () => void) {
  ouvintesDaVisao.add(callback);
  const aoMudarStorage = (evento: StorageEvent) => {
    if (evento.key === CHAVE_VISAO) callback();
  };
  window.addEventListener("storage", aoMudarStorage);
  return () => {
    ouvintesDaVisao.delete(callback);
    window.removeEventListener("storage", aoMudarStorage);
  };
}

const OPCOES_VISAO: readonly {
  readonly valor: VisaoDeApontamentos;
  readonly rotulo: string;
  readonly Icone: typeof LayoutGrid;
}[] = [
  { valor: "cards", rotulo: "Cards", Icone: LayoutGrid },
  { valor: "tabela", rotulo: "Tabela", Icone: Table },
  { valor: "kanban", rotulo: "Kanban", Icone: Columns3 },
];

function colunasDaTabela(abrir: (item: ApontamentoResumoNaUi) => void): readonly Coluna<ApontamentoResumoNaUi>[] {
  return [
    {
      titulo: "Apontamento",
      celula: (item) => (
        <div className="grid gap-0.5">
          <Link
            href={item.endereco}
            prefetch={false}
            scroll={false}
            onClick={(evento) => {
              if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
              evento.preventDefault();
              abrir(item);
            }}
            className={cn(ACIONA_A_LINHA, "text-primary")}
          >
            {item.titulo}
          </Link>
          <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span className="font-mono font-semibold text-foreground">{item.disciplina.codigo}</span>
            <span aria-hidden>·</span>
            {item.prancha ? (
              <span className="inline-flex items-center gap-1">
                <CodigoDocumento codigo={item.prancha.codigo} className="max-w-36 xl:max-w-44" />
                <span className="font-mono">{item.prancha.rxx}</span>
                {item.temPosicaoVisivel && <MapPin aria-label="Ponto marcado" className="size-3 text-primary" />}
              </span>
            ) : (
              <span>Avulso</span>
            )}
          </div>
        </div>
      ),
    },
    {
      titulo: "Pavimento",
      className: "hidden xl:table-cell",
      celula: (item) => (
        <span className="text-xs">
          {item.pavimento}
          {item.local && <span className="text-muted-foreground"> · {item.local}</span>}
        </span>
      ),
    },
    {
      titulo: "Prioridade",
      className: "hidden xl:table-cell",
      celula: (item) => <span className="text-xs font-semibold text-foreground">{item.prioridadeNome}</span>,
    },
    {
      titulo: "Responsável",
      celula: (item) => <span className="text-xs">{item.responsavel.nome}</span>,
    },
    {
      titulo: "Prazo",
      celula: (item) => (
        <span
          className={cn(
            "text-xs tabular-nums whitespace-nowrap",
            item.estaVencido ? "font-semibold text-destructive" : "text-foreground",
          )}
        >
          {item.prazoFormatado}
          {item.estaVencido && " · Vencido"}
        </span>
      ),
    },
    {
      titulo: "Status",
      celula: (item) => <ApontamentoStatusBadge status={item.status} />,
    },
    {
      titulo: "Visibilidade",
      className: "whitespace-nowrap",
      celula: (item) => (
        <SeloDeVisibilidade
          visibilidade={item.visibilidade}
          quantidadeDeEquipes={item.equipesVisiveis.length}
        />
      ),
    },
    {
      titulo: "Anexos",
      className: "hidden amplo:table-cell whitespace-nowrap",
      celula: (item) => (
        <span className="inline-flex items-center gap-2.5 text-xs text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-1" title="Imagens">
            <ImageIcon aria-hidden className="size-3.5" />
            {item.totalImagens}
          </span>
          <span className="inline-flex items-center gap-1" title="Comentários">
            <MessageSquare aria-hidden className="size-3.5" />
            {item.totalComentarios}
          </span>
        </span>
      ),
    },
  ];
}

function SemApontamentos({
  vazio,
  podeCriar,
  aoCriar,
}: {
  readonly vazio: VazioDosApontamentos;
  readonly podeCriar: boolean;
  readonly aoCriar: () => void;
}) {
  switch (vazio.motivo) {
    case "NADA":
      return (
        <EstadoVazio
          titulo="Ainda não há apontamentos"
          acao={
            podeCriar && (
              <Button type="button" onClick={aoCriar} className="mt-2 h-11 md:h-10">
                <Plus aria-hidden />
                Novo apontamento
              </Button>
            )
          }
        >
          Registre pendências por disciplina ou direto em uma prancha para acompanhar a resolução com as equipes.
        </EstadoVazio>
      );
    case "FILTRO":
      return (
        <EstadoVazio
          titulo="Nenhum apontamento encontrado"
          acao={
            <Link href={vazio.limpar} className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 md:h-10")}>
              Limpar filtros
            </Link>
          }
        >
          Tente ajustar os filtros aplicados ou limpar a busca para ver os apontamentos disponíveis.
        </EstadoVazio>
      );
    case "PAGINA":
      return (
        <EstadoVazio
          titulo="Não há mais apontamentos"
          acao={
            <Link href={vazio.primeira} className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 md:h-10")}>
              Ir para a primeira página
            </Link>
          }
        >
          A lista tem menos páginas do que o endereço pede.
        </EstadoVazio>
      );
  }
}

export function Apontamentos({ tela }: { readonly tela: TelaDeApontamentos }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, iniciarNavegacao] = useTransition();
  const visaoSalva = useSyncExternalStore(inscreverVisao, lerVisaoSalva, () => "cards" as const);
  const visao: VisaoDeApontamentos = tela.estado.visaoNaUrl ?? visaoSalva;

  const [criando, setCriando] = useState(false);
  const [opcoes, setOpcoes] = useState<OpcoesParaApontamentoNaUi | null>(null);
  const [carregandoOpcoes, setCarregandoOpcoes] = useState(false);
  const [erroOpcoes, setErroOpcoes] = useState<string | null>(null);

  function estadoAtualDaUrl(): EstadoDosApontamentos {
    const parametros: Record<string, string> = {};
    for (const [chave, valor] of searchParams.entries()) {
      parametros[chave] = valor;
    }
    const lido = lerEstadoDosApontamentos(parametros);
    return {
      visao: lido.visaoNaUrl,
      status: lido.status,
      disciplinaId: lido.disciplinaId,
      prioridade: lido.prioridade,
      responsavelId: lido.responsavelId,
      visibilidade: lido.visibilidade,
      vinculo: lido.vinculo,
      documentoId: lido.documentoId,
      busca: lido.busca,
      ordem: lido.ordem,
      sentido: lido.sentido,
      pagina: lido.pagina,
      apontamentoId: lido.apontamentoId,
    };
  }

  function navegar(mudancas: Partial<EstadoDosApontamentos>) {
    const destino = enderecoDosApontamentos(tela.projetoId, { ...estadoAtualDaUrl(), ...mudancas });
    iniciarNavegacao(() => {
      router.push(destino, { scroll: false });
    });
  }

  function trocarVisao(novaVisao: VisaoDeApontamentos) {
    salvarVisaoLocal(novaVisao);
    navegar({ visao: novaVisao === "cards" ? null : novaVisao });
  }

  async function carregarOpcoes(): Promise<OpcoesParaApontamentoNaUi | null> {
    if (opcoes) return opcoes;
    setCarregandoOpcoes(true);
    setErroOpcoes(null);
    try {
      const resultado = await prepararNovoApontamentoAction({ projetoId: tela.projetoId });
      if (!resultado.ok) {
        setErroOpcoes(resultado.erro.mensagem);
        return null;
      }
      setOpcoes(resultado.dados);
      return resultado.dados;
    } catch {
      setErroOpcoes("Não foi possível carregar as opções do formulário. Tente de novo.");
      return null;
    } finally {
      setCarregandoOpcoes(false);
    }
  }

  function abrirNovoFormulario() {
    setCriando(true);
    void carregarOpcoes();
  }

  function abrirItem(item: ApontamentoResumoNaUi) {
    setCriando(false);
    navegar({ apontamentoId: item.id });
  }

  const incluirEncerradoNoKanban =
    tela.estado.status === "TODOS" || tela.estado.status === "ENCERRADO";

  const painel = criando ? (
    <InspectorPanel titulo="Novo apontamento" aoFechar={() => setCriando(false)}>
      {carregandoOpcoes && !opcoes ? (
        <div role="status" className="grid gap-3">
          <span className="sr-only">Carregando formulário…</span>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : erroOpcoes && !opcoes ? (
        <div role="alert" className="grid gap-3">
          <p className="rounded-lg bg-validation-error-bg px-3 py-2 text-sm text-validation-error-fg">
            {erroOpcoes}
          </p>
          <div>
            <Button type="button" variant="outline" onClick={() => void carregarOpcoes()}>
              Tentar de novo
            </Button>
          </div>
        </div>
      ) : opcoes ? (
        <ApontamentoForm
          opcoes={opcoes}
          aoCriar={(dados) =>
            criarApontamentoAction({
              projetoId: tela.projetoId,
              ...dados,
              equipesVisiveisIds: [...dados.equipesVisiveisIds],
            })
          }
          aoEnviarImagem={(apontamentoId, arquivo, sinal, aoProgredir) =>
            enviarImagemEmDuasFases({
              projetoId: tela.projetoId,
              apontamentoId,
              arquivo,
              sinal,
              aoProgredir,
            }).then(() => undefined)
          }
          aoConcluir={(apontamentoId, manterAberto) => {
            router.refresh();
            if (!manterAberto) {
              setCriando(false);
              navegar({ apontamentoId });
            }
          }}
          aoDesistir={() => setCriando(false)}
        />
      ) : null}
    </InspectorPanel>
  ) : tela.apontamentoId ? (
    tela.detalhe ? (
      <InspectorPanel
        key={tela.detalhe.id}
        titulo={tela.detalhe.titulo}
        aoFechar={() => navegar({ apontamentoId: null })}
      >
        <ApontamentoDetalhe
          apontamento={tela.detalhe}
          opcoesIniciais={opcoes}
          acoes={{
            aoAlterarStatus: (acao, resolvidoNaRevisaoId) =>
              alterarStatusApontamentoAction(
                acao === "RESOLVER"
                  ? {
                      projetoId: tela.projetoId,
                      apontamentoId: tela.detalhe!.id,
                      acao: "RESOLVER",
                      resolvidoNaRevisaoId,
                    }
                  : {
                      projetoId: tela.projetoId,
                      apontamentoId: tela.detalhe!.id,
                      acao,
                    },
              ),
            aoAtualizar: (dados) =>
              atualizarApontamentoAction({
                projetoId: tela.projetoId,
                apontamentoId: tela.detalhe!.id,
                ...dados,
              }),
            aoVincularPrancha: (dados) =>
              vincularPranchaApontamentoAction({
                projetoId: tela.projetoId,
                apontamentoId: tela.detalhe!.id,
                ...dados,
              }),
            aoAlterarVisibilidade: (dados) =>
              alterarVisibilidadeApontamentoAction({
                projetoId: tela.projetoId,
                apontamentoId: tela.detalhe!.id,
                visibilidade: dados.visibilidade,
                equipesVisiveisIds: [...dados.equipesVisiveisIds],
                novoResponsavelId: dados.novoResponsavelId,
              }),
            aoComentar: (texto) =>
              comentarApontamentoAction({
                projetoId: tela.projetoId,
                apontamentoId: tela.detalhe!.id,
                texto,
              }),
            aoEnviarImagem: (arquivo, sinal, aoProgredir) =>
              enviarImagemEmDuasFases({
                projetoId: tela.projetoId,
                apontamentoId: tela.detalhe!.id,
                arquivo,
                sinal,
                aoProgredir,
              }).then(() => undefined),
            aoRemoverImagem: (imagemId) =>
              removerImagemApontamentoAction({
                projetoId: tela.projetoId,
                apontamentoId: tela.detalhe!.id,
                imagemId,
              }),
            aoCarregarOpcoes: carregarOpcoes,
            aoAtualizarTela: () => router.refresh(),
          }}
        />
      </InspectorPanel>
    ) : (
      <InspectorPanel titulo="Apontamento não encontrado" aoFechar={() => navegar({ apontamentoId: null })}>
        <p className="text-sm text-muted-foreground">
          Este apontamento não foi encontrado ou não está disponível para você.
        </p>
      </InspectorPanel>
    )
  ) : null;

  return (
    <ListaComPainel
      titulo={<TituloDaPagina>Apontamentos</TituloDaPagina>}
      semCartaoNaLista={(visao === "cards" || visao === "kanban") && tela.vazio === null}
      topoRolaNoCelular
      acoes={
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Modo de visualização"
            className="inline-flex h-10 items-stretch overflow-hidden rounded-lg border border-input bg-card max-md:h-11"
          >
            {OPCOES_VISAO.map(({ valor, rotulo, Icone }) => {
              const ativa = visao === valor;
              return (
                <Button
                  key={valor}
                  type="button"
                  variant="ghost"
                  aria-pressed={ativa}
                  onClick={() => trocarVisao(valor)}
                  className={cn(
                    "h-full rounded-none border-r border-divider px-3 last:border-r-0",
                    ativa ? "bg-selected text-primary hover:bg-selected" : "text-muted-foreground",
                  )}
                >
                  <Icone aria-hidden />
                  {rotulo}
                </Button>
              );
            })}
          </div>

          <ActionBar
            acoes={[
              {
                rotulo: "Novo apontamento",
                estado: tela.allowedActions.criar,
                tipo: "PRINCIPAL",
                abreFormulario: true,
                aoAcionar: abrirNovoFormulario,
              },
            ]}
          />
        </div>
      }
      topo={
        <FiltrosDeApontamentos
          estado={tela.estado}
          temFiltros={tela.temFiltros}
          disciplinas={tela.disciplinas}
          responsaveis={tela.responsaveis}
          aoMudar={(mudancas) => navegar(mudancas)}
          aoLimpar={() => {
            iniciarNavegacao(() => router.push(tela.limparFiltros, { scroll: false }));
          }}
        />
      }
      rodape={<PaginasDaTabela {...tela.paginas} />}
      painel={painel}
    >
      {tela.vazio ? (
        <SemApontamentos
          vazio={tela.vazio}
          podeCriar={tela.allowedActions.criar.permitida}
          aoCriar={abrirNovoFormulario}
        />
      ) : visao === "tabela" ? (
        <DataTable
          rotulo="Lista de apontamentos"
          colunas={colunasDaTabela(abrirItem)}
          itens={tela.itens}
          chave={({ id }) => id}
          selecionado={criando ? null : tela.apontamentoId}
          vazio={null}
        />
      ) : visao === "kanban" ? (
        <KanbanApontamentos
          itens={tela.itens}
          incluirEncerrado={incluirEncerradoNoKanban}
          selecionadoId={criando ? null : tela.apontamentoId}
          aoAbrir={abrirItem}
          aoMover={async (item, acao) => {
            const resultado = await alterarStatusApontamentoAction(
              acao === "RESOLVER"
                ? { projetoId: tela.projetoId, apontamentoId: item.id, acao: "RESOLVER", resolvidoNaRevisaoId: null }
                : { projetoId: tela.projetoId, apontamentoId: item.id, acao },
            );
            if (resultado.ok) router.refresh();
            return resultado;
          }}
        />
      ) : (
        <ul
          aria-label="Cartões de apontamentos"
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-stretch gap-4"
        >
          {tela.itens.map((item) => (
            <li key={item.id} className="h-full">
              <ApontamentoCard
                item={item}
                selecionado={!criando && item.id === tela.apontamentoId}
                aoAbrir={abrirItem}
              />
            </li>
          ))}
        </ul>
      )}
    </ListaComPainel>
  );
}
