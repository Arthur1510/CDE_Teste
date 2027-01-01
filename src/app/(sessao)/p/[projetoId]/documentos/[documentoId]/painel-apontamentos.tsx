"use client";

import { cn } from "cn";
import { ArrowLeft, Calendar, Camera, ExternalLink, MapPin, MessageSquare, Plus, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { ApontamentoDetalhe } from "@/components/domain/ApontamentoDetalhe";
import { ApontamentoForm } from "@/components/domain/ApontamentoForm";
import { ApontamentoStatusBadge, SeloDeVisibilidade } from "@/components/domain/ApontamentoStatusBadge";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import type { PontoNaPrancha } from "@/components/domain/PranchaViewer";
import type {
  ApontamentoDetalheNaUi,
  OpcoesParaApontamentoNaUi,
} from "@/components/domain/apontamento-tipos";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import {
  abrirApontamentoAction,
  alterarStatusApontamentoAction,
  alterarVisibilidadeApontamentoAction,
  atualizarApontamentoAction,
  comentarApontamentoAction,
  criarApontamentoAction,
  prepararNovoApontamentoAction,
  removerImagemApontamentoAction,
  vincularPranchaApontamentoAction,
} from "../../apontamentos/actions";
import { enviarImagemEmDuasFases } from "../../apontamentos/upload-imagem";
import type { ApontamentoNaPagina } from "./tela";

interface PropriedadesDoPainelDeApontamentos {
  readonly projetoId: string;
  readonly documentoId: string;
  readonly disciplinaId: string;
  readonly revisaoId: string;
  readonly codigo: string;
  readonly rxx: string;
  readonly estadoDaRevisao: EstadoDaRevisao;
  readonly pdfArquivoId: string | null;
  readonly apontamentos: readonly ApontamentoNaPagina[];
  readonly podeCriarApontamento: boolean;
  readonly selecionadoId: string | null;
  readonly detalheInicial: ApontamentoDetalheNaUi | null;
  readonly criando: boolean;
  readonly marcandoPonto: boolean;
  readonly pontoProvisorio: PontoNaPrancha | null;
  readonly aoSelecionar: (apontamentoId: string | null) => void;
  readonly aoAbrirCriar: () => void;
  readonly aoFecharCriar: () => void;
  readonly aoIniciarMarcacao: () => void;
  readonly aoCancelarMarcacao: () => void;
  readonly aoLimparPontoProvisorio: () => void;
  readonly aoDestacarPino: (apontamentoId: string) => void;
}

export function PainelDeApontamentos({
  projetoId,
  documentoId,
  disciplinaId,
  revisaoId,
  codigo,
  rxx,
  estadoDaRevisao,
  pdfArquivoId,
  apontamentos,
  podeCriarApontamento,
  selecionadoId,
  detalheInicial,
  criando,
  marcandoPonto,
  pontoProvisorio,
  aoSelecionar,
  aoAbrirCriar,
  aoFecharCriar,
  aoIniciarMarcacao,
  aoCancelarMarcacao,
  aoLimparPontoProvisorio,
  aoDestacarPino,
}: PropriedadesDoPainelDeApontamentos) {
  const router = useRouter();
  const [atualizando, iniciarAtualizacao] = useTransition();
  const [opcoes, setOpcoes] = useState<OpcoesParaApontamentoNaUi | null>(null);
  const [versaoRecarga, setVersaoRecarga] = useState(0);
  const [detalheCarregado, setDetalheCarregado] = useState<{
    readonly id: string;
    readonly versao: number;
    readonly detalhe: ApontamentoDetalheNaUi | null;
  } | null>(null);

  const carregarOpcoes = useCallback(async (): Promise<OpcoesParaApontamentoNaUi | null> => {
    if (opcoes) return opcoes;
    const resposta = await prepararNovoApontamentoAction({ projetoId });
    if (resposta.ok) {
      setOpcoes(resposta.dados);
      return resposta.dados;
    }
    toast.error(resposta.erro.mensagem);
    return null;
  }, [opcoes, projetoId]);

  useEffect(() => {
    if (!criando || opcoes) return;
    let ativo = true;
    void prepararNovoApontamentoAction({ projetoId }).then((resposta) => {
      if (!ativo) return;
      if (resposta.ok) setOpcoes(resposta.dados);
      else toast.error(resposta.erro.mensagem);
    });
    return () => {
      ativo = false;
    };
  }, [criando, opcoes, projetoId]);

  const temDetalheCarregado =
    selecionadoId !== null && detalheCarregado?.id === selecionadoId && detalheCarregado.versao === versaoRecarga;
  const usaDetalheInicial =
    selecionadoId !== null && versaoRecarga === 0 && detalheInicial?.id === selecionadoId;
  const precisaCarregarDetalhe = selecionadoId !== null && !temDetalheCarregado && !usaDetalheInicial;

  useEffect(() => {
    if (!precisaCarregarDetalhe || !selecionadoId) return;
    let ativo = true;
    void abrirApontamentoAction({ projetoId, apontamentoId: selecionadoId }).then((resposta) => {
      if (!ativo) return;
      setDetalheCarregado({
        id: selecionadoId,
        versao: versaoRecarga,
        detalhe: resposta.ok ? resposta.dados : null,
      });
    });
    return () => {
      ativo = false;
    };
  }, [precisaCarregarDetalhe, projetoId, selecionadoId, versaoRecarga]);

  // Salva ponto marcado no PDF quando o usuário está no detalhe ajustando/marcando posição (C38)
  useEffect(() => {
    if (criando || !selecionadoId || !pontoProvisorio || !pdfArquivoId) return;
    let ativo = true;
    void atualizarApontamentoAction({
      projetoId,
      apontamentoId: selecionadoId,
      posicao: {
        tipo: "PRANCHA",
        arquivoId: pdfArquivoId,
        pagina: pontoProvisorio.pagina,
        x: pontoProvisorio.x,
        y: pontoProvisorio.y,
      },
    }).then((resposta) => {
      if (!ativo) return;
      aoLimparPontoProvisorio();
      aoCancelarMarcacao();
      if (!resposta.ok) {
        toast.error(resposta.erro.mensagem);
        return;
      }
      toast.success("Marca salva na prancha");
      setVersaoRecarga((atual) => atual + 1);
      router.refresh();
    });
    return () => {
      ativo = false;
    };
  }, [
    criando,
    selecionadoId,
    pontoProvisorio,
    pdfArquivoId,
    projetoId,
    aoLimparPontoProvisorio,
    aoCancelarMarcacao,
    router,
  ]);

  const atualizarTudo = useCallback(() => {
    setVersaoRecarga((atual) => atual + 1);
    router.refresh();
  }, [router]);

  // Modo 1: Formulário de criação no contexto do documento e revisão aberta
  if (criando) {
    return (
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-foreground">Novo apontamento</h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              aoCancelarMarcacao();
              aoLimparPontoProvisorio();
              aoFecharCriar();
            }}
          >
            Voltar
          </Button>
        </div>

        {!opcoes ? (
          <div role="status" className="grid gap-3">
            <span className="sr-only">Carregando formulário…</span>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : (
          <ApontamentoForm
            opcoes={opcoes}
            contextoDePrancha={{
              disciplinaId,
              documentoId,
              revisaoId,
              codigo,
              rxx,
              estadoDaRevisao,
              posicao:
                pontoProvisorio && pdfArquivoId
                  ? {
                      tipo: "PRANCHA",
                      arquivoId: pdfArquivoId,
                      pagina: pontoProvisorio.pagina,
                      x: pontoProvisorio.x,
                      y: pontoProvisorio.y,
                    }
                  : null,
              temPdf: pdfArquivoId !== null,
              marcandoPonto,
              aoIniciarMarcacao,
              aoCancelarMarcacao,
              aoLimparPosicao: aoLimparPontoProvisorio,
            }}
            aoCriar={(dados) =>
              criarApontamentoAction({
                projetoId,
                ...dados,
                equipesVisiveisIds: [...dados.equipesVisiveisIds],
              })
            }
            aoEnviarImagem={async (apontamentoId, arquivo, sinal, aoProgredir) => {
              await enviarImagemEmDuasFases({ projetoId, apontamentoId, arquivo, sinal, aoProgredir });
            }}
            aoConcluir={(apontamentoId, manterAberto) => {
              aoCancelarMarcacao();
              aoLimparPontoProvisorio();
              iniciarAtualizacao(() => {
                router.refresh();
                if (!manterAberto) {
                  aoFecharCriar();
                  setVersaoRecarga((atual) => atual + 1);
                  aoSelecionar(apontamentoId);
                }
              });
            }}
            aoDesistir={() => {
              aoCancelarMarcacao();
              aoLimparPontoProvisorio();
              aoFecharCriar();
            }}
          />
        )}
      </div>
    );
  }

  // Modo 2: Detalhe de um apontamento selecionado
  if (selecionadoId) {
    const detalheAtivo = temDetalheCarregado
      ? detalheCarregado.detalhe
      : usaDetalheInicial
        ? detalheInicial
        : null;
    const detalheNaoEncontrado = temDetalheCarregado && detalheCarregado.detalhe === null;
    const podeMarcarAqui = Boolean(
      pdfArquivoId &&
        detalheAtivo?.prancha &&
        detalheAtivo.prancha.documentoId === documentoId &&
        detalheAtivo.prancha.revisaoId === revisaoId,
    );
    const pinoEstaNestePdf = Boolean(pdfArquivoId && detalheAtivo?.posicao?.arquivoId === pdfArquivoId);

    return (
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2 border-b border-divider pb-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={atualizando}
            onClick={() => {
              aoCancelarMarcacao();
              aoLimparPontoProvisorio();
              aoSelecionar(null);
            }}
            className="-ml-2"
          >
            <ArrowLeft aria-hidden />
            Todos os apontamentos ({apontamentos.length})
          </Button>
        </div>

        {precisaCarregarDetalhe ? (
          <div role="status" className="grid gap-3">
            <span className="sr-only">Carregando apontamento…</span>
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : detalheNaoEncontrado || !detalheAtivo ? (
          <div className="grid gap-2 rounded-lg bg-surface p-4 text-sm text-muted-foreground">
            <p>Este apontamento não existe ou você não tem acesso a ele.</p>
          </div>
        ) : (
          <div className="grid gap-3">
            <h2 className="text-base font-bold wrap-anywhere text-foreground">
              <bdi>{detalheAtivo.titulo}</bdi>
            </h2>
            <ApontamentoDetalhe
              key={`${detalheAtivo.id}-${detalheAtivo.atualizadoEmTexto}-${detalheAtivo.imagens.length}-${detalheAtivo.comentarios.length}`}
              apontamento={detalheAtivo}
              opcoesIniciais={opcoes}
              acoes={{
                aoAlterarStatus: (acao, resolvidoNaRevisaoId) =>
                  alterarStatusApontamentoAction(
                    acao === "RESOLVER"
                      ? { projetoId, apontamentoId: detalheAtivo.id, acao, resolvidoNaRevisaoId }
                      : { projetoId, apontamentoId: detalheAtivo.id, acao },
                  ),
                aoAtualizar: (dados) =>
                  atualizarApontamentoAction({ projetoId, apontamentoId: detalheAtivo.id, ...dados }),
                aoVincularPrancha: (dados) =>
                  vincularPranchaApontamentoAction({ projetoId, apontamentoId: detalheAtivo.id, ...dados }),
                aoAlterarVisibilidade: (dados) =>
                  alterarVisibilidadeApontamentoAction({
                    projetoId,
                    apontamentoId: detalheAtivo.id,
                    ...dados,
                    equipesVisiveisIds: [...dados.equipesVisiveisIds],
                  }),
                aoComentar: (texto) =>
                  comentarApontamentoAction({ projetoId, apontamentoId: detalheAtivo.id, texto }),
                aoEnviarImagem: async (arquivo, sinal, aoProgredir) => {
                  await enviarImagemEmDuasFases({
                    projetoId,
                    apontamentoId: detalheAtivo.id,
                    arquivo,
                    sinal,
                    aoProgredir,
                  });
                },
                aoRemoverImagem: (imagemId) =>
                  removerImagemApontamentoAction({ projetoId, apontamentoId: detalheAtivo.id, imagemId }),
                aoCarregarOpcoes: carregarOpcoes,
                aoAtualizarTela: atualizarTudo,
                podeMarcarPosicaoNestaPrancha: podeMarcarAqui,
                marcandoPosicao: marcandoPonto,
                aoIniciarMarcacaoPosicao: aoIniciarMarcacao,
                aoCancelarMarcacaoPosicao: () => {
                  aoCancelarMarcacao();
                  aoLimparPontoProvisorio();
                },
                ...(pinoEstaNestePdf && {
                  aoDestacarNaPrancha: () => aoDestacarPino(detalheAtivo.id),
                }),
              }}
            />
          </div>
        )}
      </div>
    );
  }

  // Modo 3: Lista de apontamentos do documento
  const emAberto = apontamentos.filter(({ estaEmAberto }) => estaEmAberto).length;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          {apontamentos.length === 0
            ? "Nenhum apontamento"
            : `${emAberto} em aberto de ${apontamentos.length}`}
        </p>
        {podeCriarApontamento && (
          <Button type="button" onClick={aoAbrirCriar} className="max-md:h-11">
            <Plus aria-hidden />
            Novo apontamento
          </Button>
        )}
      </div>

      {apontamentos.length === 0 ? (
        <EstadoVazio titulo="Nenhum apontamento neste documento">
          {podeCriarApontamento
            ? "Crie um apontamento para registrar ajustes ou dúvidas sobre esta revisão."
            : "Ainda não há apontamentos visíveis para este documento."}
        </EstadoVazio>
      ) : (
        <ul aria-label="Apontamentos deste documento" className="grid divide-y divide-divider">
          {apontamentos.map((item) => {
            const noPdfAtual = Boolean(pdfArquivoId && item.posicao?.arquivoId === pdfArquivoId);
            return (
              <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                <div className="grid gap-1">
                  <button
                    type="button"
                    onClick={() => aoSelecionar(item.id)}
                    className={cn(
                      "grid w-full gap-1.5 rounded-lg p-2 text-left outline-none transition-colors hover:bg-surface focus-visible:ring-3 focus-visible:ring-ring",
                    )}
                  >
                    <div className="flex items-start gap-2">
                      {noPdfAtual && (
                        <span
                          title={`Marca ${item.numero} na página ${item.posicao!.pagina}`}
                          className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums"
                        >
                          {item.numero}
                        </span>
                      )}
                      <bdi className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere text-foreground">
                        {item.titulo}
                      </bdi>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <ApontamentoStatusBadge status={item.status} />
                      <SeloDeVisibilidade
                        visibilidade={item.visibilidade}
                        quantidadeDeEquipes={item.equipesVisiveis.length}
                      />
                      {item.relacao === "FASE_SEGUINTE" && (
                        <span className="rounded-sm bg-surface px-1.5 py-0.5 text-xs text-muted-foreground">
                          Fase anterior
                          {item.revisaoOrigemRxx ? ` · ${item.revisaoOrigemRxx}` : ""}
                          {item.documentoOrigemCodigo ? ` (${item.documentoOrigemCodigo})` : ""}
                        </span>
                      )}
                      {item.relacao === "RELACIONADO" && (
                        <span className="rounded-sm bg-surface px-1.5 py-0.5 text-xs text-muted-foreground">
                          Documento relacionado
                        </span>
                      )}
                      {item.relacao === "ORIGEM" && item.revisaoOrigemRxx && item.revisaoOrigemRxx !== rxx && (
                        <span className="rounded-sm bg-surface px-1.5 py-0.5 text-xs text-muted-foreground">
                          Origem <span className="font-mono">{item.revisaoOrigemRxx}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span>{item.pavimento}</span>
                      <span className="inline-flex items-center gap-1">
                        <User aria-hidden className="size-3" />
                        <bdi>{item.responsavel.nome}</bdi>
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 tabular-nums",
                          item.estaVencido && "font-semibold text-destructive",
                        )}
                      >
                        <Calendar aria-hidden className="size-3" />
                        {item.prazoFormatado}
                        {item.estaVencido && " · Vencido"}
                      </span>
                      {item.posicao && !noPdfAtual && (
                        <span className="inline-flex items-center gap-0.5 text-primary">
                          <MapPin aria-hidden className="size-3" />
                          Pág. {item.posicao.pagina}
                        </span>
                      )}
                      {item.totalImagens > 0 && (
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          <Camera aria-hidden className="size-3" />
                          {item.totalImagens}
                        </span>
                      )}
                      {item.totalComentarios > 0 && (
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          <MessageSquare aria-hidden className="size-3" />
                          {item.totalComentarios}
                        </span>
                      )}
                    </div>
                  </button>

                  {item.enderecoDaRevisaoDeOrigem && item.posicao && !noPdfAtual && (
                    <Link
                      href={item.enderecoDaRevisaoDeOrigem}
                      prefetch={false}
                      className="inline-flex w-fit items-center gap-1 px-2 text-xs font-semibold text-primary hover:underline"
                    >
                      <ExternalLink aria-hidden className="size-3" />
                      Ver marca na {item.revisaoOrigemRxx}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
