"use client";

import { cn } from "cn";
import { ImagePlus, MapPin, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type {
  PosicaoNaPrancha,
  PrioridadeDoApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { Falha } from "./ActionBar";
import { CodigoDocumento } from "./CodigoDocumento";
import { SeletorDeEquipesVisiveis } from "./SeletorDeEquipesVisiveis";
import {
  responsavelEnxergaNaUi,
  type OpcoesParaApontamentoNaUi,
} from "./apontamento-tipos";

const TIPOS_ACEITOS = "image/png,image/jpeg,image/webp";
const LIMITE_IMAGENS = 10;

export interface ContextoDePranchaParaCriar {
  readonly disciplinaId: string;
  readonly documentoId: string;
  readonly revisaoId: string;
  readonly codigo: string;
  readonly rxx: string;
  readonly estadoDaRevisao: EstadoDaRevisao;
  readonly posicao?: PosicaoNaPrancha | null;
  /** Verdadeiro quando o PDF da revisão está aberto e aceita marcação de pino. */
  readonly temPdf?: boolean;
  readonly marcandoPonto?: boolean;
  readonly aoIniciarMarcacao?: () => void;
  readonly aoCancelarMarcacao?: () => void;
  readonly aoLimparPosicao?: () => void;
}

export interface PayloadCriarApontamento {
  readonly disciplinaId?: string;
  readonly documentoId?: string | null;
  readonly revisaoId?: string | null;
  readonly titulo: string;
  readonly descricao?: string | null;
  readonly pavimento: string;
  readonly local?: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly responsavelId: string;
  readonly prazo: string;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds: readonly string[];
  readonly posicao?: PosicaoNaPrancha | null;
  readonly documentoRelacionadoId?: string | null;
}

interface ImagemPendente {
  readonly chave: string;
  readonly arquivo: File;
  readonly previaUrl: string;
  readonly progresso: number;
  readonly status: "AGUARDANDO" | "ENVIANDO" | "CONCLUIDA" | "FALHOU";
  readonly erro: string | null;
}

function criarPrevia(arquivo: File): string {
  return typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
    ? URL.createObjectURL(arquivo)
    : "";
}

export function ApontamentoForm({
  opcoes,
  contextoDePrancha = null,
  aoCriar,
  aoEnviarImagem,
  aoConcluir,
  aoDesistir,
}: {
  readonly opcoes: OpcoesParaApontamentoNaUi;
  readonly contextoDePrancha?: ContextoDePranchaParaCriar | null;
  readonly aoCriar: (dados: PayloadCriarApontamento) => Promise<ResultadoDaAction<{ readonly apontamentoId: string }>>;
  readonly aoEnviarImagem: (
    apontamentoId: string,
    arquivo: File,
    sinal: AbortSignal,
    aoProgredir: (percentual: number) => void,
  ) => Promise<void>;
  /** `manterAberto`: verdadeiro quando o usuário escolheu "Criar e adicionar outro". */
  readonly aoConcluir: (apontamentoId: string, manterAberto: boolean) => void;
  readonly aoDesistir: () => void;
}) {
  const idBase = useId();
  const pavimentosListId = `${idBase}-pavimentos`;
  const inputArquivoRef = useRef<HTMLInputElement>(null);
  const tituloInputRef = useRef<HTMLInputElement>(null);
  const controladores = useRef(new Map<string, AbortController>());

  const [modoPrancha, setModoPrancha] = useState<"AVULSO" | "PRANCHA">(
    contextoDePrancha ? "PRANCHA" : "AVULSO",
  );
  const [disciplinaId, setDisciplinaId] = useState<string>(
    contextoDePrancha?.disciplinaId ?? opcoes.disciplinas[0]?.id ?? "",
  );
  const [documentoId, setDocumentoId] = useState<string>(contextoDePrancha?.documentoId ?? "");
  const [revisaoId, setRevisaoId] = useState<string>(contextoDePrancha?.revisaoId ?? "");

  const [visibilidade, setVisibilidade] = useState<VisibilidadeDoApontamento>(
    contextoDePrancha?.estadoDaRevisao === "WIP" ? "INTERNO" : "TODAS_EQUIPES",
  );
  const [equipesVisiveisIds, setEquipesVisiveisIds] = useState<string[]>([]);

  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [pavimento, setPavimento] = useState("");
  const [local, setLocal] = useState("");
  const [responsavelId, setResponsavelId] = useState("");
  const [prazo, setPrazo] = useState("");
  const [prioridade, setPrioridade] = useState<PrioridadeDoApontamento>("MEDIA");
  const [documentoRelacionadoId, setDocumentoRelacionadoId] = useState("");

  const [imagens, setImagens] = useState<readonly ImagemPendente[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [erroCampo, setErroCampo] = useState<{ readonly campo: string; readonly mensagem: string } | null>(null);
  /** Preenchido apenas se o apontamento já foi salvo e alguma imagem falhou (permite retry sem recriar). */
  const [criadoComFalhaDeImagem, setCriadoComFalhaDeImagem] = useState<{
    readonly apontamentoId: string;
    readonly adicionarOutro: boolean;
  } | null>(null);

  useEffect(() => {
    const mapa = controladores.current;
    return () => {
      for (const controlador of mapa.values()) controlador.abort();
      mapa.clear();
    };
  }, []);

  const disciplinaAtual = useMemo(
    () => opcoes.disciplinas.find((item) => item.id === disciplinaId) ?? null,
    [opcoes.disciplinas, disciplinaId],
  );

  const documentosDaDisciplina = useMemo(
    () =>
      opcoes.documentos.filter(
        (doc) => doc.disciplinaId === disciplinaId && doc.revisoesParaPrancha.length > 0,
      ),
    [opcoes.documentos, disciplinaId],
  );

  const documentoAtual = useMemo(
    () => documentosDaDisciplina.find((doc) => doc.documentoId === documentoId) ?? null,
    [documentosDaDisciplina, documentoId],
  );

  const revisaoAtual = useMemo(
    () => documentoAtual?.revisoesParaPrancha.find((rev) => rev.revisaoId === revisaoId) ?? null,
    [documentoAtual, revisaoId],
  );

  const estadoDaRevisaoSelecionada: EstadoDaRevisao | null = contextoDePrancha
    ? contextoDePrancha.estadoDaRevisao
    : modoPrancha === "PRANCHA"
      ? (revisaoAtual?.estado ?? null)
      : null;

  const bloqueadoEmWip = estadoDaRevisaoSelecionada === "WIP";
  const visibilidadeEfetiva: VisibilidadeDoApontamento = bloqueadoEmWip ? "INTERNO" : visibilidade;
  const equipesEfetivas = useMemo<readonly string[]>(
    () => (bloqueadoEmWip ? [] : equipesVisiveisIds),
    [bloqueadoEmWip, equipesVisiveisIds],
  );

  const equipeDaDisciplina = disciplinaAtual?.equipeId
    ? { id: disciplinaAtual.equipeId, nome: disciplinaAtual.equipeNome ?? "Equipe da disciplina" }
    : null;

  const responsaveisFiltrados = useMemo(
    () =>
      opcoes.responsaveisElegiveis.filter((pessoa) =>
        responsavelEnxergaNaUi(
          pessoa,
          disciplinaAtual?.equipeId ?? null,
          visibilidadeEfetiva,
          equipesEfetivas,
        ),
      ),
    [opcoes.responsaveisElegiveis, disciplinaAtual?.equipeId, visibilidadeEfetiva, equipesEfetivas],
  );

  const documentosRelacionaveis = useMemo(
    () =>
      opcoes.documentos.filter(
        (doc) => doc.podeSerRelacionado && (modoPrancha !== "PRANCHA" || doc.documentoId !== documentoId),
      ),
    [opcoes.documentos, modoPrancha, documentoId],
  );

  const responsavelValidoAtual = responsaveisFiltrados.some((pessoa) => pessoa.usuarioId === responsavelId)
    ? responsavelId
    : "";

  function mudarDisciplina(novaDisciplinaId: string) {
    setDisciplinaId(novaDisciplinaId);
    setDocumentoId("");
    setRevisaoId("");
    // Se o ator for projetista de outra disciplina e estava em INTERNO, garante visibilidade válida.
    const disc = opcoes.disciplinas.find((item) => item.id === novaDisciplinaId);
    if (opcoes.equipeDoAtorId && disc && opcoes.equipeDoAtorId !== disc.equipeId && visibilidade === "INTERNO") {
      setVisibilidade("TODAS_EQUIPES");
      setEquipesVisiveisIds([]);
    }
  }

  function mudarDocumento(novoDocumentoId: string) {
    setDocumentoId(novoDocumentoId);
    const doc = documentosDaDisciplina.find((item) => item.documentoId === novoDocumentoId);
    const primeiraRev = doc?.revisoesParaPrancha[0] ?? null;
    setRevisaoId(primeiraRev?.revisaoId ?? "");
    if (primeiraRev?.estado === "WIP") {
      setVisibilidade("INTERNO");
      setEquipesVisiveisIds([]);
    }
    if (documentoRelacionadoId === novoDocumentoId) {
      setDocumentoRelacionadoId("");
    }
  }

  function mudarRevisao(novaRevisaoId: string) {
    setRevisaoId(novaRevisaoId);
    const rev = documentoAtual?.revisoesParaPrancha.find((item) => item.revisaoId === novaRevisaoId);
    if (rev?.estado === "WIP") {
      setVisibilidade("INTERNO");
      setEquipesVisiveisIds([]);
    }
  }

  function adicionarArquivos(lista: FileList | readonly File[]) {
    const arquivos = Array.from(lista).filter((arquivo) => arquivo.size > 0);
    if (arquivos.length === 0) return;
    const disponiveis = Math.max(0, LIMITE_IMAGENS - imagens.length);
    if (disponiveis === 0) {
      toast.error(`Cada apontamento aceita até ${LIMITE_IMAGENS} imagens.`);
      return;
    }
    const aceitos = arquivos.slice(0, disponiveis);
    if (arquivos.length > disponiveis) {
      toast.error(`Apenas ${disponiveis} imagem(ns) foram adicionadas (limite de ${LIMITE_IMAGENS}).`);
    }
    setImagens((atual) => [
      ...atual,
      ...aceitos.map((arquivo) => ({
        chave: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        arquivo,
        previaUrl: criarPrevia(arquivo),
        progresso: 0,
        status: "AGUARDANDO" as const,
        erro: null,
      })),
    ]);
  }

  function removerImagemPendente(chave: string) {
    setImagens((atual) => {
      const alvo = atual.find((item) => item.chave === chave);
      if (alvo?.previaUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(alvo.previaUrl);
      }
      return atual.filter((item) => item.chave !== chave);
    });
  }

  function aoColar(evento: React.ClipboardEvent) {
    if (criadoComFalhaDeImagem) return;
    const arquivos: File[] = [];
    for (const item of Array.from(evento.clipboardData.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const arquivo = item.getAsFile();
        if (arquivo) arquivos.push(arquivo);
      }
    }
    if (arquivos.length > 0) {
      evento.preventDefault();
      adicionarArquivos(arquivos);
    }
  }

  async function enviarUmaImagem(apontamentoId: string, item: ImagemPendente): Promise<boolean> {
    const controlador = new AbortController();
    controladores.current.set(item.chave, controlador);
    setImagens((atual) =>
      atual.map((x) => (x.chave === item.chave ? { ...x, status: "ENVIANDO", progresso: 0, erro: null } : x)),
    );
    try {
      await aoEnviarImagem(apontamentoId, item.arquivo, controlador.signal, (progresso) => {
        setImagens((atual) => atual.map((x) => (x.chave === item.chave ? { ...x, progresso } : x)));
      });
      setImagens((atual) =>
        atual.map((x) => (x.chave === item.chave ? { ...x, status: "CONCLUIDA", progresso: 100, erro: null } : x)),
      );
      return true;
    } catch (falha) {
      const mensagem = falha instanceof Error ? falha.message : "Não foi possível enviar esta imagem.";
      setImagens((atual) =>
        atual.map((x) => (x.chave === item.chave ? { ...x, status: "FALHOU", erro: mensagem } : x)),
      );
      return false;
    } finally {
      controladores.current.delete(item.chave);
    }
  }

  function finalizarFluxo(apontamentoId: string, adicionarOutro: boolean) {
    for (const item of imagens) {
      if (item.previaUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(item.previaUrl);
      }
    }
    setCriadoComFalhaDeImagem(null);
    toast.success("Apontamento criado");
    if (adicionarOutro) {
      // Mantém contexto: disciplina/prancha, visibilidade, pavimento, local, responsável e prazo.
      setTitulo("");
      setDescricao("");
      setImagens([]);
      setErroGeral(null);
      setErroCampo(null);
      contextoDePrancha?.aoLimparPosicao?.();
      aoConcluir(apontamentoId, true);
      requestAnimationFrame(() => tituloInputRef.current?.focus());
    } else {
      aoConcluir(apontamentoId, false);
    }
  }

  async function submeter(adicionarOutro: boolean) {
    if (enviando) return;
    setErroGeral(null);
    setErroCampo(null);

    if (modoPrancha === "PRANCHA" && (!documentoId || !revisaoId)) {
      setErroCampo({ campo: "revisaoId", mensagem: "Escolha o documento e a revisão para vincular a prancha." });
      return;
    }

    setEnviando(true);
    try {
      const resultado = await aoCriar({
        disciplinaId: disciplinaId || undefined,
        documentoId: modoPrancha === "PRANCHA" ? documentoId : null,
        revisaoId: modoPrancha === "PRANCHA" ? revisaoId : null,
        titulo,
        descricao: descricao.trim() === "" ? null : descricao,
        pavimento,
        local: local.trim() === "" ? null : local,
        prioridade,
        responsavelId: responsavelValidoAtual,
        prazo,
        visibilidade: visibilidadeEfetiva,
        equipesVisiveisIds: [...equipesEfetivas],
        posicao: contextoDePrancha?.posicao ?? null,
        documentoRelacionadoId: documentoRelacionadoId || null,
      });

      if (!resultado.ok) {
        if (resultado.erro.campo) {
          setErroCampo({ campo: resultado.erro.campo, mensagem: resultado.erro.mensagem });
        } else {
          setErroGeral(resultado.erro.mensagem);
        }
        return;
      }

      const { apontamentoId } = resultado.dados;
      if (imagens.length === 0) {
        finalizarFluxo(apontamentoId, adicionarOutro);
        return;
      }

      let houveFalha = false;
      for (const item of imagens) {
        const ok = await enviarUmaImagem(apontamentoId, item);
        if (!ok) houveFalha = true;
      }

      if (houveFalha) {
        setCriadoComFalhaDeImagem({ apontamentoId, adicionarOutro });
        toast.error("Apontamento criado, mas algumas imagens falharam. Tente enviar novamente.");
      } else {
        finalizarFluxo(apontamentoId, adicionarOutro);
      }
    } catch {
      setErroGeral("Não foi possível concluir. Confira a sua conexão e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function tentarReenviarImagem(item: ImagemPendente) {
    if (!criadoComFalhaDeImagem) return;
    setEnviando(true);
    try {
      await enviarUmaImagem(criadoComFalhaDeImagem.apontamentoId, item);
    } finally {
      setEnviando(false);
    }
  }

  const erroDe = (campo: string) => (erroCampo?.campo === campo ? erroCampo.mensagem : null);

  if (criadoComFalhaDeImagem) {
    const pendentes = imagens.filter((item) => item.status !== "CONCLUIDA");
    return (
      <div className="grid gap-4">
        <div className="rounded-lg bg-status-wip-bg px-3 py-2.5 text-sm text-status-wip-fg">
          <p className="font-semibold">Apontamento criado!</p>
          <p className="mt-0.5 text-xs">
            Algumas imagens não puderam ser enviadas. Tente reenviar individualmente ou conclua agora.
          </p>
        </div>

        <ul className="grid gap-2">
          {imagens.map((item) => (
            <li
              key={item.chave}
              className={cn(
                "grid gap-1.5 rounded-lg border p-2.5 text-xs",
                item.status === "FALHOU"
                  ? "border-destructive bg-validation-error-bg/50"
                  : item.status === "CONCLUIDA"
                    ? "border-status-publicado-fg/40 bg-status-publicado-bg/40"
                    : "border-divider bg-surface",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-foreground">{item.arquivo.name || "Imagem"}</span>
                {item.status === "CONCLUIDA" && (
                  <span className="shrink-0 font-semibold text-status-publicado-fg">Enviada</span>
                )}
                {item.status === "ENVIANDO" && (
                  <span className="shrink-0 tabular-nums text-muted-foreground">{item.progresso}%</span>
                )}
                {item.status === "FALHOU" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={enviando}
                    onClick={() => void tentarReenviarImagem(item)}
                  >
                    <RotateCcw aria-hidden />
                    Tentar de novo
                  </Button>
                )}
              </div>
              {item.erro && (
                <p role="alert" className="text-validation-error-fg">
                  {item.erro}
                </p>
              )}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={enviando}
            onClick={() =>
              finalizarFluxo(criadoComFalhaDeImagem.apontamentoId, criadoComFalhaDeImagem.adicionarOutro)
            }
            className="h-11 md:h-10"
          >
            {pendentes.length === 0 ? "Concluir" : "Concluir sem as pendentes"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        void submeter(false);
      }}
      onPaste={aoColar}
      noValidate
      className="grid gap-4"
    >
      {erroGeral && <Falha mensagem={erroGeral} />}

      {/* 1. Disciplina / Prancha e revisão */}
      {contextoDePrancha ? (
        <div className="grid gap-2 rounded-lg bg-surface p-3 text-xs">
          <span className="font-semibold text-muted-foreground">Prancha vinculada</span>
          <div className="flex flex-wrap items-center gap-1.5 text-foreground">
            <CodigoDocumento codigo={contextoDePrancha.codigo} />
            <span className="font-mono font-semibold">{contextoDePrancha.rxx}</span>
            {contextoDePrancha.posicao && (
              <span className="inline-flex items-center gap-1 font-semibold text-primary">
                <MapPin aria-hidden className="size-3.5" />
                Ponto marcado (pág. {contextoDePrancha.posicao.pagina})
              </span>
            )}
          </div>
          {contextoDePrancha.temPdf && contextoDePrancha.aoIniciarMarcacao && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {contextoDePrancha.marcandoPonto ? (
                <>
                  <span className="font-semibold text-primary">
                    Clique sobre o PDF para marcar o ponto (opcional).
                  </span>
                  {contextoDePrancha.aoCancelarMarcacao && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={enviando}
                      onClick={contextoDePrancha.aoCancelarMarcacao}
                      className="max-md:h-11"
                    >
                      Cancelar marcação
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={enviando}
                    onClick={contextoDePrancha.aoIniciarMarcacao}
                    className="max-md:h-11"
                  >
                    <MapPin aria-hidden />
                    {contextoDePrancha.posicao ? "Reposicionar ponto no PDF" : "Marcar ponto no PDF"}
                  </Button>
                  {contextoDePrancha.posicao && contextoDePrancha.aoLimparPosicao && (
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={enviando}
                      onClick={contextoDePrancha.aoLimparPosicao}
                      className="max-md:h-11"
                    >
                      Remover ponto
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <span className="text-sm font-semibold text-foreground">Origem do apontamento</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Origem do apontamento">
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold",
                  modoPrancha === "AVULSO" ? "border-primary bg-selected/50 text-primary" : "border-input bg-card",
                )}
              >
                <input
                  type="radio"
                  name={`${idBase}-modo`}
                  checked={modoPrancha === "AVULSO"}
                  onChange={() => {
                    setModoPrancha("AVULSO");
                    setDocumentoId("");
                    setRevisaoId("");
                  }}
                  className="size-4 accent-primary"
                />
                Avulso (disciplina)
              </label>
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold",
                  modoPrancha === "PRANCHA" ? "border-primary bg-selected/50 text-primary" : "border-input bg-card",
                )}
              >
                <input
                  type="radio"
                  name={`${idBase}-modo`}
                  checked={modoPrancha === "PRANCHA"}
                  onChange={() => setModoPrancha("PRANCHA")}
                  className="size-4 accent-primary"
                />
                Em uma prancha
              </label>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${idBase}-disciplina`}>Disciplina</Label>
            <NativeSelect
              id={`${idBase}-disciplina`}
              value={disciplinaId}
              aria-invalid={erroDe("disciplinaId") ? true : undefined}
              onChange={({ target }) => mudarDisciplina(target.value)}
              className="w-full max-md:[&_select]:h-11"
            >
              <NativeSelectOption value="">Selecione a disciplina…</NativeSelectOption>
              {opcoes.disciplinas.map((disc) => (
                <NativeSelectOption key={disc.id} value={disc.id}>
                  {disc.codigo} · {disc.nome}
                  {disc.equipeNome ? ` (${disc.equipeNome})` : ""}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {erroDe("disciplinaId") && (
              <p role="alert" className="text-xs text-destructive">
                {erroDe("disciplinaId")}
              </p>
            )}
          </div>

          {modoPrancha === "PRANCHA" && (
            <div className="grid gap-3 rounded-lg bg-surface p-3">
              <div className="grid gap-1.5">
                <Label htmlFor={`${idBase}-doc`}>Documento</Label>
                <NativeSelect
                  id={`${idBase}-doc`}
                  value={documentoId}
                  onChange={({ target }) => mudarDocumento(target.value)}
                  className="w-full bg-card max-md:[&_select]:h-11"
                >
                  <NativeSelectOption value="">
                    {documentosDaDisciplina.length === 0
                      ? "Nenhum documento elegível nesta disciplina"
                      : "Selecione o documento…"}
                  </NativeSelectOption>
                  {documentosDaDisciplina.map((doc) => (
                    <NativeSelectOption key={doc.documentoId} value={doc.documentoId}>
                      {doc.codigo} — {doc.titulo}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>

              {documentoAtual && (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${idBase}-rev`}>Revisão</Label>
                  <NativeSelect
                    id={`${idBase}-rev`}
                    value={revisaoId}
                    aria-invalid={erroDe("revisaoId") ? true : undefined}
                    onChange={({ target }) => mudarRevisao(target.value)}
                    className="w-full bg-card max-md:[&_select]:h-11"
                  >
                    {documentoAtual.revisoesParaPrancha.map((rev) => (
                      <NativeSelectOption key={rev.revisaoId} value={rev.revisaoId}>
                        {rev.rxx} ({rev.estado})
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              )}

              {erroDe("revisaoId") && (
                <p role="alert" className="text-xs text-destructive">
                  {erroDe("revisaoId")}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. Quem vê */}
      <div className="grid gap-1">
        <SeletorDeEquipesVisiveis
          visibilidade={visibilidadeEfetiva}
          equipesVisiveisIds={equipesEfetivas}
          equipes={opcoes.equipes}
          equipeDaDisciplina={equipeDaDisciplina}
          equipeObrigatoriaId={opcoes.equipeDoAtorId}
          bloqueadoEmWip={bloqueadoEmWip}
          desabilitado={enviando}
          onChange={(novoModo, novasEquipes) => {
            setVisibilidade(novoModo);
            setEquipesVisiveisIds(novasEquipes);
          }}
        />
        {erroDe("visibilidade") && (
          <p role="alert" className="text-xs text-destructive">
            {erroDe("visibilidade")}
          </p>
        )}
      </div>

      {/* 3. Imagens (selecionar ou Ctrl+V) */}
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            Imagens ({imagens.length}/{LIMITE_IMAGENS})
          </span>
          <input
            ref={inputArquivoRef}
            type="file"
            accept={TIPOS_ACEITOS}
            multiple
            className="sr-only"
            onChange={(evento) => {
              if (evento.target.files) adicionarArquivos(evento.target.files);
              evento.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={enviando || imagens.length >= LIMITE_IMAGENS}
            onClick={() => inputArquivoRef.current?.click()}
            className="max-md:h-11"
          >
            <ImagePlus aria-hidden />
            Anexar imagem
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          PNG, JPEG ou WEBP. Você também pode colar capturas de tela com Ctrl+V em qualquer campo do formulário.
        </p>

        {imagens.length > 0 && (
          <ul aria-label="Imagens para anexar" className="grid grid-cols-3 gap-2">
            {imagens.map((item) => (
              <li
                key={item.chave}
                className="relative overflow-hidden rounded-lg border border-divider bg-surface"
              >
                {item.previaUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.previaUrl}
                    alt={item.arquivo.name || "Imagem selecionada"}
                    className="aspect-4/3 w-full object-cover"
                  />
                ) : (
                  <div className="grid aspect-4/3 place-items-center p-2 text-center text-xs text-muted-foreground">
                    {item.arquivo.name || "Imagem"}
                  </div>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-xs"
                  aria-label={`Remover ${item.arquivo.name || "imagem"}`}
                  disabled={enviando}
                  onClick={() => removerImagemPendente(item.chave)}
                  className="absolute top-1 right-1 shadow-cartao"
                >
                  {enviando ? <X /> : <Trash2 />}
                </Button>
                {item.status === "ENVIANDO" && (
                  <div className="absolute inset-x-0 bottom-0 h-1.5 bg-divider">
                    <div className="h-full bg-primary" style={{ width: `${item.progresso}%` }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 4. Título */}
      <div className="grid gap-1.5">
        <Label htmlFor={`${idBase}-titulo`}>Título</Label>
        <Input
          ref={tituloInputRef}
          id={`${idBase}-titulo`}
          name="titulo"
          value={titulo}
          onChange={({ target }) => setTitulo(target.value)}
          maxLength={120}
          placeholder="Ex.: Interferência de viga com duto no shaft"
          aria-invalid={erroDe("titulo") ? true : undefined}
          className="h-11 md:h-10"
          required
        />
        {erroDe("titulo") && (
          <p role="alert" className="text-xs text-destructive">
            {erroDe("titulo")}
          </p>
        )}
      </div>

      {/* 5. Descrição */}
      <div className="grid gap-1.5">
        <Label htmlFor={`${idBase}-descricao`}>Descrição (opcional)</Label>
        <Textarea
          id={`${idBase}-descricao`}
          name="descricao"
          value={descricao}
          onChange={({ target }) => setDescricao(target.value)}
          maxLength={1000}
          rows={3}
          placeholder="Detalhe o problema encontrado e o ajuste esperado…"
          aria-invalid={erroDe("descricao") ? true : undefined}
        />
        {erroDe("descricao") && (
          <p role="alert" className="text-xs text-destructive">
            {erroDe("descricao")}
          </p>
        )}
      </div>

      {/* 6. Pavimento e Local */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-pavimento`}>Pavimento</Label>
          <Input
            id={`${idBase}-pavimento`}
            name="pavimento"
            list={pavimentosListId}
            value={pavimento}
            onChange={({ target }) => setPavimento(target.value)}
            maxLength={120}
            placeholder="Ex.: Térreo"
            aria-invalid={erroDe("pavimento") ? true : undefined}
            className="h-11 md:h-10"
            required
          />
          <datalist id={pavimentosListId}>
            {opcoes.pavimentos.map((sugestao) => (
              <option key={sugestao} value={sugestao} />
            ))}
          </datalist>
          {erroDe("pavimento") && (
            <p role="alert" className="text-xs text-destructive">
              {erroDe("pavimento")}
            </p>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-local`}>Local (opcional)</Label>
          <Input
            id={`${idBase}-local`}
            name="local"
            value={local}
            onChange={({ target }) => setLocal(target.value)}
            maxLength={120}
            placeholder="Ex.: Eixo B-3 / Shaft 02"
            aria-invalid={erroDe("local") ? true : undefined}
            className="h-11 md:h-10"
          />
          {erroDe("local") && (
            <p role="alert" className="text-xs text-destructive">
              {erroDe("local")}
            </p>
          )}
        </div>
      </div>

      {/* 7. Responsável */}
      <div className="grid gap-1.5">
        <Label htmlFor={`${idBase}-responsavel`}>Responsável</Label>
        <NativeSelect
          id={`${idBase}-responsavel`}
          name="responsavelId"
          value={responsavelValidoAtual}
          onChange={({ target }) => setResponsavelId(target.value)}
          aria-invalid={erroDe("responsavelId") ? true : undefined}
          className="w-full max-md:[&_select]:h-11"
        >
          <NativeSelectOption value="">Selecione o responsável…</NativeSelectOption>
          {responsaveisFiltrados.map((pessoa) => (
            <NativeSelectOption key={pessoa.usuarioId} value={pessoa.usuarioId}>
              {pessoa.nome}
              {pessoa.equipeNome ? ` (${pessoa.equipeNome})` : pessoa.papelNome ? ` (${pessoa.papelNome})` : ""}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {erroDe("responsavelId") && (
          <p role="alert" className="text-xs text-destructive">
            {erroDe("responsavelId")}
          </p>
        )}
      </div>

      {/* 8. Prazo e Prioridade */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-prazo`}>Prazo</Label>
          <Input
            id={`${idBase}-prazo`}
            name="prazo"
            type="date"
            value={prazo}
            onChange={({ target }) => setPrazo(target.value)}
            aria-invalid={erroDe("prazo") ? true : undefined}
            className="h-11 tabular-nums md:h-10"
            required
          />
          {erroDe("prazo") && (
            <p role="alert" className="text-xs text-destructive">
              {erroDe("prazo")}
            </p>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-prioridade`}>Prioridade</Label>
          <NativeSelect
            id={`${idBase}-prioridade`}
            name="prioridade"
            value={prioridade}
            onChange={({ target }) => setPrioridade(target.value as PrioridadeDoApontamento)}
            className="w-full max-md:[&_select]:h-11"
          >
            <NativeSelectOption value="BAIXA">Baixa</NativeSelectOption>
            <NativeSelectOption value="MEDIA">Média</NativeSelectOption>
            <NativeSelectOption value="ALTA">Alta</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>

      {/* 9. Documento relacionado (opcional) */}
      <div className="grid gap-1.5">
        <Label htmlFor={`${idBase}-relacionado`}>Documento relacionado (opcional)</Label>
        <NativeSelect
          id={`${idBase}-relacionado`}
          name="documentoRelacionadoId"
          value={documentoRelacionadoId}
          onChange={({ target }) => setDocumentoRelacionadoId(target.value)}
          aria-invalid={erroDe("documentoRelacionadoId") ? true : undefined}
          className="w-full max-md:[&_select]:h-11"
        >
          <NativeSelectOption value="">Nenhum</NativeSelectOption>
          {documentosRelacionaveis.map((doc) => (
            <NativeSelectOption key={doc.documentoId} value={doc.documentoId}>
              {doc.codigo} — {doc.titulo}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {erroDe("documentoRelacionadoId") && (
          <p role="alert" className="text-xs text-destructive">
            {erroDe("documentoRelacionadoId")}
          </p>
        )}
      </div>

      {/* 10. Ações */}
      <div className="flex flex-wrap items-center gap-2 border-t border-divider pt-4">
        <Button type="submit" disabled={enviando} className="h-11 md:h-10">
          {enviando ? "Criando…" : "Criar apontamento"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={enviando}
          onClick={() => void submeter(true)}
          className="h-11 md:h-10"
        >
          Criar e adicionar outro
        </Button>
        <Button type="button" variant="ghost" disabled={enviando} onClick={aoDesistir} className="h-11 md:h-10">
          Voltar
        </Button>
      </div>
    </form>
  );
}
