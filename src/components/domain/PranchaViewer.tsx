"use client";

import { cn } from "cn";
import { FileText, MapPin, Maximize2, Minimize2, Minus, Plus, TriangleAlert } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import type { StatusDoApontamento } from "@/core/domain/apontamento";
import { avisoDaFalha, type AvisoDaPrancha } from "../lib/falha-da-prancha";
import type { FalhaDoLeitor, Leitor, Zoom } from "../lib/leitor-de-pdf";
import { SUPERFICIE } from "./Cartao";

export type EnderecoDaPrancha =
  | { readonly url: string }
  | { readonly recusa: AvisoDaPrancha };

export interface MarcaNaPrancha {
  readonly id: string;
  readonly numero: number;
  readonly titulo: string;
  readonly pagina: number;
  readonly x: number;
  readonly y: number;
  readonly status?: StatusDoApontamento;
}

export interface PontoNaPrancha {
  readonly pagina: number;
  readonly x: number;
  readonly y: number;
}

const limitar = (valor: number) => Math.round(Math.min(1, Math.max(0, valor)) * 10_000) / 10_000;

type Situacao =
  | { readonly etapa: "ABRINDO"; readonly fracao: number | null; readonly demorando: boolean }
  | { readonly etapa: "PRONTA"; readonly leitor: Leitor }
  | ({ readonly etapa: "FALHOU" } & AvisoDaPrancha);

const NO_COMECO: Situacao = { etapa: "ABRINDO", fracao: null, demorando: false };
/** Sem nenhum avanço. Uma A0 leva de 2 a 4 segundos no computador, depois de transferida. */
const DEMORA_EM_MS = 15_000;
/** A das folhas A0 a A4 deitadas, que são quase todas as pranchas. */
const PROPORCAO_COMUM = Math.SQRT2;
const PORCENTAGEM = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

const MOLDURA = "flex min-h-0 min-w-0 flex-col";
/** Abaixo de 1024 px, a página rola, e a área tem a altura da folha. A partir daí, a que sobra na tela. */
const FUNDO_COMUM = "aspect-(--folha) max-h-[60dvh] min-h-40 lg:aspect-auto lg:max-h-none lg:min-h-0 lg:flex-1";

const Saidas = ({ repetir, baixar }: { repetir: (() => void) | null; baixar: ReactNode }) => (
  <div className="flex flex-wrap justify-center gap-2">
    {repetir && (
      <Button variant="outline" onClick={repetir} className="max-md:h-11">
        Tentar de novo
      </Button>
    )}
    {baixar}
  </div>
);

/** `role="progressbar"` sem valor diz que o tamanho ainda não é conhecido. */
const Abrindo = ({
  fracao,
  demorando,
  repetir,
  baixar,
}: {
  fracao: number | null;
  demorando: boolean;
  repetir: () => void;
  baixar: ReactNode;
}) => (
  <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 overflow-auto p-4 text-center">
    <p>Carregando a prancha{fracao === null ? "…" : `: ${PORCENTAGEM.format(fracao)}`}</p>
    <div
      role="progressbar"
      aria-label="Carregando a prancha"
      aria-valuenow={fracao === null ? undefined : Math.round(fracao * 100)}
      className="h-2 w-48 overflow-hidden rounded-sm bg-card"
    >
      <div
        className={cn("h-full bg-primary", fracao === null && "w-1/3 animate-pulse")}
        style={fracao === null ? undefined : { width: `${fracao * 100}%` }}
      />
    </div>
    <p role="status" className="max-w-100 text-balance empty:hidden">
      {demorando && "Está demorando mais do que o normal. Você pode esperar, tentar de novo ou baixar o arquivo."}
    </p>
    {demorando && <Saidas repetir={repetir} baixar={baixar} />}
  </div>
);

const Falhou = ({ mensagem, repetir, baixar }: { mensagem: string; repetir: (() => void) | null; baixar: ReactNode }) => (
  <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 overflow-auto p-4 text-center">
    <TriangleAlert aria-hidden className="size-6 text-destructive" />
    <p role="alert" className="max-w-100 text-balance">
      {mensagem}
    </p>
    <Saidas repetir={repetir} baixar={baixar} />
  </div>
);

/**
 * Monte-o com uma `key` por arquivo. `pedirEndereco` registra que a pessoa abriu a prancha: só é chamado com o leitor já
 * carregado e na tela. As bibliotecas do leitor só são baixadas aqui, nunca pelas páginas sem PDF.
 */
export function PranchaViewer({
  pedirEndereco,
  baixar,
  cabecalhoTelaCheia,
  marcas = [],
  marcaAtivaId = null,
  aoSelecionarMarca,
  modoMarcarPonto = false,
  marcaProvisoria = null,
  aoMarcarPonto,
  aoCancelarMarcacao,
  className,
}: {
  pedirEndereco: () => Promise<EnderecoDaPrancha>;
  baixar: ReactNode;
  /** Exibido no topo quando o visualizador está em tela cheia (ex.: código, revisão e aviso de ressalva). */
  cabecalhoTelaCheia?: ReactNode;
  /** Marcas de apontamentos visíveis cujo arquivo corresponde ao PDF aberto. */
  marcas?: readonly MarcaNaPrancha[];
  marcaAtivaId?: string | null;
  aoSelecionarMarca?: (id: string) => void;
  /** Quando verdadeiro, clicar sobre qualquer folha captura `(pagina, x, y)` em `[0, 1]`. */
  modoMarcarPonto?: boolean;
  marcaProvisoria?: PontoNaPrancha | null;
  aoMarcarPonto?: (ponto: PontoNaPrancha) => void;
  aoCancelarMarcacao?: () => void;
  className?: string;
}) {
  const moldura = useRef<HTMLElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const botaoTelaCheia = useRef<HTMLButtonElement>(null);
  const [situacao, setSituacao] = useState<Situacao>(NO_COMECO);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [proporcao, setProporcao] = useState(PROPORCAO_COMUM);
  const [telaCheia, setTelaCheia] = useState(false);

  const pedir = useEffectEvent(() => pedirEndereco());

  useEffect(() => {
    const controle = new AbortController();
    const sinal = controle.signal;
    const abrir = async () => {
      const { abrirLeitor } = await import("../lib/leitor-de-pdf");
      if (sinal.aborted) return;
      const endereco = await pedir();
      if (sinal.aborted) return;
      if ("recusa" in endereco) return setSituacao({ etapa: "FALHOU", ...endereco.recusa });
      const leitor = await abrirLeitor({
        area: area.current!,
        url: endereco.url,
        sinal,
        aoTransferir: (fracao) => !sinal.aborted && setSituacao({ etapa: "ABRINDO", fracao, demorando: false }),
        // Já, e não no próximo desenho do React: o leitor mede a área logo em seguida.
        aoConhecerFolha: (medida) => flushSync(() => setProporcao(medida)),
        aoMudarZoom: setZoom,
      });
      if (!sinal.aborted) setSituacao({ etapa: "PRONTA", leitor });
    };
    abrir().catch((erro: Partial<FalhaDoLeitor>) => {
      if (sinal.aborted) return;
      controle.abort();
      setSituacao({ etapa: "FALHOU", ...avisoDaFalha(erro.motivo) });
    });
    return () => controle.abort();
  }, [tentativa]);

  // Só avisa, sem desistir: em um aparelho lento, a prancha ainda pode aparecer.
  useEffect(() => {
    if (situacao.etapa !== "ABRINDO" || situacao.demorando) return;
    const relogio = setTimeout(() => setSituacao({ ...situacao, demorando: true }), DEMORA_EM_MS);
    return () => clearTimeout(relogio);
  }, [situacao]);

  useEffect(() => {
    if (!modoMarcarPonto || !aoCancelarMarcacao) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      evento.preventDefault();
      evento.stopPropagation();
      aoCancelarMarcacao();
    };
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [modoMarcarPonto, aoCancelarMarcacao]);

  useEffect(() => {
    if (!telaCheia) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      evento.preventDefault();
      evento.stopPropagation();
      setTelaCheia(false);
      botaoTelaCheia.current?.focus();
    };
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [telaCheia]);

  const repetir = () => {
    // O botão acionado some, e o foco se perderia com ele.
    moldura.current?.focus();
    setSituacao(NO_COMECO);
    setTentativa(tentativa + 1);
  };
  const comAviso = situacao.etapa === "FALHOU" || (situacao.etapa === "ABRINDO" && situacao.demorando);
  const leitor = situacao.etapa === "PRONTA" ? situacao.leitor : null;

  const marcaAtiva = marcaAtivaId ? (marcas.find((item) => item.id === marcaAtivaId) ?? null) : null;
  useEffect(() => {
    if (!leitor || !marcaAtiva) return;
    leitor.rolarParaMarca(marcaAtiva.pagina, marcaAtiva.x, marcaAtiva.y);
  }, [leitor, marcaAtiva]);

  const clicarNaFolha = (pagina: number, evento: MouseEvent<HTMLDivElement>) => {
    if (!modoMarcarPonto || !aoMarcarPonto) return;
    const rect = evento.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    evento.preventDefault();
    evento.stopPropagation();
    aoMarcarPonto({
      pagina,
      x: limitar((evento.clientX - rect.left) / rect.width),
      y: limitar((evento.clientY - rect.top) / rect.height),
    });
  };
  return (
    <section
      ref={moldura}
      aria-label="Prancha"
      tabIndex={-1}
      className={cn(MOLDURA, "outline-none", telaCheia ? "fixed inset-0 z-50 gap-2 bg-background p-3" : className)}
    >
      {telaCheia && cabecalhoTelaCheia && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-card px-4 py-2 shadow-barra">
          {cabecalhoTelaCheia}
        </div>
      )}
      <div
        style={{ "--folha": proporcao } as CSSProperties}
        className={cn(
          "relative overflow-hidden rounded-xl bg-border/60",
          telaCheia ? "min-h-0 flex-1" : FUNDO_COMUM,
          !telaCheia && comAviso && "max-lg:min-h-72",
          "has-[>[tabindex]:focus-visible]:ring-3 has-[>[tabindex]:focus-visible]:ring-ring",
        )}
      >
        {/* O leitor escreve aqui dentro: o React não pode ter filhos na `div` interna. */}
        <div
          ref={area}
          role="group"
          aria-label="Desenho"
          tabIndex={leitor ? 0 : -1}
          className={cn("absolute inset-0 overflow-auto outline-none", !leitor && "invisible")}
        >
          <div className="pdfViewer flex min-h-full flex-col justify-center" />
        </div>
        {leitor && modoMarcarPonto && (
          <div
            role="status"
            className="absolute top-3 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-selected/95 px-3 py-1.5 text-xs text-foreground shadow-barra backdrop-blur-sm"
          >
            <MapPin aria-hidden className="size-4 shrink-0 text-primary" />
            <span className="font-semibold">
              {marcaProvisoria
                ? `Ponto marcado na pág. ${marcaProvisoria.pagina}. Clique em outro lugar para ajustar.`
                : "Clique na prancha para marcar o ponto"}
            </span>
            {aoCancelarMarcacao && (
              <Button type="button" variant="outline" size="xs" onClick={aoCancelarMarcacao} className="bg-card">
                Cancelar
              </Button>
            )}
          </div>
        )}
        {leitor &&
          Array.from(leitor.camadasDeMarcas.entries()).map(([pagina, camada]) => {
            const marcasDaPagina = marcas.filter((item) => item.pagina === pagina);
            const provisoriaNaPagina = marcaProvisoria?.pagina === pagina ? marcaProvisoria : null;
            if (!modoMarcarPonto && marcasDaPagina.length === 0 && !provisoriaNaPagina) return null;
            return createPortal(
              <div
                data-pagina-marcas={pagina}
                onClick={modoMarcarPonto ? (evento) => clicarNaFolha(pagina, evento) : undefined}
                className={cn(
                  "absolute inset-0 select-none",
                  modoMarcarPonto ? "pointer-events-auto cursor-crosshair" : "pointer-events-none",
                )}
              >
                {marcasDaPagina.map((marca) => {
                  const ativa = marca.id === marcaAtivaId;
                  const encerrado = marca.status === "ENCERRADO";
                  return (
                    <button
                      key={marca.id}
                      type="button"
                      tabIndex={-1}
                      data-marca-id={marca.id}
                      aria-label={`Apontamento ${marca.numero}: ${marca.titulo}`}
                      aria-pressed={ativa}
                      title={`${marca.numero}. ${marca.titulo}`}
                      onClick={(evento) => {
                        if (modoMarcarPonto) return;
                        evento.stopPropagation();
                        aoSelecionarMarca?.(marca.id);
                      }}
                      style={{ left: `${marca.x * 100}%`, top: `${marca.y * 100}%` }}
                      className={cn(
                        "absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-card text-xs font-bold tabular-nums shadow-barra outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring",
                        modoMarcarPonto ? "pointer-events-none opacity-65" : "pointer-events-auto cursor-pointer hover:scale-110",
                        ativa
                          ? "z-20 scale-125 bg-highlight text-highlight-foreground ring-4 ring-primary/40"
                          : encerrado
                            ? "z-10 bg-status-arquivado-fg text-card opacity-85"
                            : "z-10 bg-primary text-primary-foreground",
                      )}
                    >
                      {marca.numero}
                    </button>
                  );
                })}
                {provisoriaNaPagina && (
                  <span
                    aria-label={`Ponto provisório na página ${pagina}`}
                    data-marca-provisoria
                    style={{ left: `${provisoriaNaPagina.x * 100}%`, top: `${provisoriaNaPagina.y * 100}%` }}
                    className="pointer-events-none absolute z-30 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-card bg-highlight text-highlight-foreground shadow-barra ring-4 ring-primary/50"
                  >
                    <MapPin aria-hidden className="size-4" />
                  </span>
                )}
              </div>,
              camada,
              `marcas-p-${pagina}`,
            );
          })}
        {leitor && (
          <div
            role="group"
            aria-label="Zoom"
            className="absolute bottom-3 left-1/2 z-10 flex h-10 -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border/80 bg-card/95 px-2 shadow-barra backdrop-blur-sm max-md:h-auto max-md:min-h-11 max-md:px-1"
          >
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Diminuir"
              disabled={zoom?.noMinimo}
              focusableWhenDisabled
              onClick={leitor.afastar}
              className="text-primary data-disabled:opacity-50 max-md:size-11"
            >
              <Minus />
            </Button>
            <span role="status" className="w-12 text-center text-xs font-semibold tabular-nums">
              {zoom && PORCENTAGEM.format(zoom.escala)}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Aumentar"
              disabled={zoom?.noMaximo}
              focusableWhenDisabled
              onClick={leitor.aproximar}
              className="text-primary data-disabled:opacity-50 max-md:size-11"
            >
              <Plus />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={leitor.ajustar}
              className="text-primary max-md:h-11 max-md:px-2.5 max-md:text-sm"
            >
              Ajustar
            </Button>
            <span aria-hidden className="mx-1 h-5 w-px bg-divider" />
            <Button
              ref={botaoTelaCheia}
              variant="ghost"
              size="icon-sm"
              aria-label={telaCheia ? "Sair da tela cheia" : "Tela cheia"}
              title={telaCheia ? "Sair da tela cheia" : "Tela cheia"}
              onClick={() => setTelaCheia((anterior) => !anterior)}
              className="text-primary max-md:size-11"
            >
              {telaCheia ? <Minimize2 /> : <Maximize2 />}
            </Button>
          </div>
        )}
        {situacao.etapa === "ABRINDO" && (
          <Abrindo fracao={situacao.fracao} demorando={situacao.demorando} repetir={repetir} baixar={baixar} />
        )}
        {situacao.etapa === "FALHOU" && (
          <Falhou mensagem={situacao.mensagem} repetir={situacao.podeRepetir ? repetir : null} baixar={baixar} />
        )}
      </div>
    </section>
  );
}

/** No lugar da prancha, quando a revisão não tem PDF. */
export const SemPrancha = ({
  arquivos,
  baixar,
  className,
}: {
  arquivos: readonly {
    readonly id: string;
    readonly nome: string;
    readonly nomeDoFormato: string;
    readonly tamanho: string;
  }[];
  baixar: ReactNode;
  className?: string;
}) => (
  <section aria-label="Arquivos" className={cn(MOLDURA, className)}>
    <div className={cn(SUPERFICIE, "grid flex-1 place-content-center justify-items-center gap-4 overflow-auto p-4 md:p-6")}>
      <FileText aria-hidden className="size-8 text-muted-foreground" />
      <div className="grid gap-1 text-center">
        <h2 className="text-base font-bold">Esta revisão não tem PDF</h2>
        <p className="text-balance text-muted-foreground">Baixe o arquivo para abri-lo no programa em que foi feito.</p>
      </div>
      <ul className="grid gap-3">
        {arquivos.map(({ id, nome, nomeDoFormato, tamanho }) => (
          <li key={id} className="border-t border-divider pt-3">
            <bdi className="block font-mono text-xs wrap-anywhere">{nome}</bdi>
            <span className="text-xs text-muted-foreground tabular-nums">
              {nomeDoFormato} · {tamanho}
            </span>
          </li>
        ))}
      </ul>
      {baixar}
    </div>
  </section>
);
