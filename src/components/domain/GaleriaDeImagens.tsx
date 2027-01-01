"use client";

import { cn } from "cn";
import { ChevronLeft, ChevronRight, ImagePlus, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { Confirmacao } from "./Confirmacao";
import type { ImagemNaGaleria } from "./apontamento-tipos";

const TIPOS_ACEITOS = "image/png,image/jpeg,image/webp";

interface EnvioNaFila {
  readonly chave: string;
  readonly arquivo: File;
  readonly progresso: number;
  readonly status: "ENVIANDO" | "FALHOU";
  readonly erro: string | null;
}

export function GaleriaDeImagens({
  imagens,
  podeAnexar,
  podeRemover,
  limiteDeImagens = 10,
  aoEnviarArquivo,
  aoRemoverImagem,
  aoAtualizar,
}: {
  readonly imagens: readonly ImagemNaGaleria[];
  readonly podeAnexar: boolean;
  readonly podeRemover: boolean;
  readonly limiteDeImagens?: number;
  /** Faz upload em 2 fases (hash + signed URL PUT + confirmação). */
  readonly aoEnviarArquivo?: (
    arquivo: File,
    sinal: AbortSignal,
    aoProgredir: (percentual: number) => void,
  ) => Promise<void>;
  readonly aoRemoverImagem?: (imagemId: string) => Promise<ResultadoDaAction<void>>;
  readonly aoAtualizar?: () => void;
}) {
  const tituloId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const controladores = useRef(new Map<string, AbortController>());

  const [indiceAberto, setIndiceAberto] = useState<number | null>(null);
  const [removendo, setRemovendo] = useState<ImagemNaGaleria | null>(null);
  const [fila, setFila] = useState<readonly EnvioNaFila[]>([]);

  useEffect(() => {
    const mapa = controladores.current;
    return () => {
      for (const controlador of mapa.values()) controlador.abort();
      mapa.clear();
    };
  }, []);

  const imagemAberta = indiceAberto !== null ? (imagens[indiceAberto] ?? null) : null;

  useEffect(() => {
    if (imagemAberta) {
      lightboxRef.current?.focus();
    }
  }, [imagemAberta]);

  useEffect(() => {
    if (indiceAberto === null) return;
    function aoPressionar(evento: KeyboardEvent) {
      if (evento.key === "Escape") {
        evento.preventDefault();
        evento.stopPropagation();
        setIndiceAberto(null);
      } else if (evento.key === "ArrowLeft") {
        evento.preventDefault();
        setIndiceAberto((atual) => (atual === null ? null : (atual - 1 + imagens.length) % imagens.length));
      } else if (evento.key === "ArrowRight") {
        evento.preventDefault();
        setIndiceAberto((atual) => (atual === null ? null : (atual + 1) % imagens.length));
      }
    }
    window.addEventListener("keydown", aoPressionar, true);
    return () => window.removeEventListener("keydown", aoPressionar, true);
  }, [indiceAberto, imagens.length]);

  const restantes = Math.max(0, limiteDeImagens - imagens.length);

  async function executarEnvio(chave: string, arquivo: File) {
    if (!aoEnviarArquivo) return;
    const controlador = new AbortController();
    controladores.current.set(chave, controlador);
    setFila((atual) =>
      atual.map((item) =>
        item.chave === chave ? { ...item, status: "ENVIANDO", progresso: 0, erro: null } : item,
      ),
    );
    try {
      await aoEnviarArquivo(arquivo, controlador.signal, (progresso) => {
        setFila((atual) => atual.map((item) => (item.chave === chave ? { ...item, progresso } : item)));
      });
      setFila((atual) => atual.filter((item) => item.chave !== chave));
      toast.success("Imagem anexada");
      aoAtualizar?.();
    } catch (falha) {
      if (controlador.signal.aborted) return;
      const mensagem = falha instanceof Error ? falha.message : "Não foi possível enviar a imagem. Tente de novo.";
      setFila((atual) =>
        atual.map((item) => (item.chave === chave ? { ...item, status: "FALHOU", erro: mensagem } : item)),
      );
    } finally {
      controladores.current.delete(chave);
    }
  }

  function enfileirarArquivos(lista: FileList | readonly File[]) {
    if (!podeAnexar || !aoEnviarArquivo) return;
    const arquivos = Array.from(lista).filter((arquivo) => arquivo.size > 0);
    if (arquivos.length === 0) return;

    const ocupados = imagens.length + fila.length;
    const disponiveis = Math.max(0, limiteDeImagens - ocupados);
    if (disponiveis === 0) {
      toast.error(`Cada apontamento aceita até ${limiteDeImagens} imagens.`);
      return;
    }
    const aceitos = arquivos.slice(0, disponiveis);
    if (arquivos.length > disponiveis) {
      toast.error(`Apenas ${disponiveis} imagem(ns) foram enfileiradas (limite de ${limiteDeImagens}).`);
    }

    const novos: EnvioNaFila[] = aceitos.map((arquivo) => ({
      chave: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      arquivo,
      progresso: 0,
      status: "ENVIANDO",
      erro: null,
    }));
    setFila((atual) => [...atual, ...novos]);
    for (const item of novos) {
      void executarEnvio(item.chave, item.arquivo);
    }
  }

  function aoColar(evento: React.ClipboardEvent) {
    if (!podeAnexar || !aoEnviarArquivo) return;
    const arquivos: File[] = [];
    for (const item of Array.from(evento.clipboardData.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const arquivo = item.getAsFile();
        if (arquivo) arquivos.push(arquivo);
      }
    }
    if (arquivos.length > 0) {
      evento.preventDefault();
      enfileirarArquivos(arquivos);
    }
  }

  return (
    <section aria-labelledby={tituloId} onPaste={aoColar} className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={tituloId} className="text-sm font-bold text-foreground">
          Imagens ({imagens.length}/{limiteDeImagens})
        </h3>
        {podeAnexar && aoEnviarArquivo && restantes > 0 && (
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept={TIPOS_ACEITOS}
              multiple
              className="sr-only"
              onChange={(evento) => {
                if (evento.target.files) enfileirarArquivos(evento.target.files);
                evento.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => inputRef.current?.click()}
              className="max-md:h-11"
            >
              <ImagePlus aria-hidden />
              Anexar imagem
            </Button>
          </div>
        )}
      </div>

      {podeAnexar && aoEnviarArquivo && restantes > 0 && (
        <p className="text-xs text-muted-foreground">
          PNG, JPEG ou WEBP. Você também pode colar uma captura aqui com Ctrl+V.
        </p>
      )}

      {fila.length > 0 && (
        <ul aria-label="Envios de imagem em andamento" className="grid gap-2">
          {fila.map((item) => (
            <li
              key={item.chave}
              className={cn(
                "grid gap-1.5 rounded-lg border p-2.5 text-xs",
                item.status === "FALHOU"
                  ? "border-destructive bg-validation-error-bg/50"
                  : "border-divider bg-surface",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-semibold text-foreground">{item.arquivo.name || "Imagem colada"}</span>
                {item.status === "ENVIANDO" ? (
                  <span className="shrink-0 tabular-nums text-muted-foreground">{item.progresso}%</span>
                ) : (
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => void executarEnvio(item.chave, item.arquivo)}
                    >
                      <RotateCcw aria-hidden />
                      Tentar de novo
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Dispensar envio com falha"
                      onClick={() => setFila((atual) => atual.filter((x) => x.chave !== item.chave))}
                    >
                      <X />
                    </Button>
                  </div>
                )}
              </div>
              {item.status === "ENVIANDO" && (
                <div className="h-1.5 overflow-hidden rounded-full bg-divider">
                  <div
                    className="h-full bg-primary transition-[width] duration-150"
                    style={{ width: `${item.progresso}%` }}
                  />
                </div>
              )}
              {item.erro && (
                <p role="alert" className="text-validation-error-fg">
                  {item.erro}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {imagens.length === 0 ? (
        <p className="rounded-lg bg-surface px-3 py-4 text-center text-xs text-muted-foreground">
          Sem imagem anexada.
        </p>
      ) : (
        <div className="grid gap-2">
          {imagens[0]?.url && (
            <button
              type="button"
              onClick={() => setIndiceAberto(0)}
              aria-label={`Ampliar imagem principal ${imagens[0].nomeOriginal}`}
              className="group relative block aspect-16/10 w-full overflow-hidden rounded-lg bg-surface outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagens[0].url}
                alt={imagens[0].nomeOriginal}
                className="size-full object-cover transition-transform duration-150 group-hover:scale-[1.02]"
              />
            </button>
          )}
          <ul aria-label="Galeria de imagens do apontamento" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {imagens.map((imagem, indice) => (
              <li key={imagem.id} className="group relative overflow-hidden rounded-lg border border-divider bg-surface">
                <button
                  type="button"
                  onClick={() => setIndiceAberto(indice)}
                  aria-label={`Ampliar imagem ${imagem.nomeOriginal}`}
                  className="block aspect-4/3 w-full overflow-hidden outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {imagem.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imagem.url}
                      alt={imagem.nomeOriginal}
                      className="size-full object-cover transition-transform duration-150 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : (
                    <span className="grid size-full place-items-center p-2 text-center text-xs text-muted-foreground">
                      {imagem.nomeOriginal}
                    </span>
                  )}
                </button>
                {podeRemover && aoRemoverImagem && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    aria-label={`Remover imagem ${imagem.nomeOriginal}`}
                    onClick={() => setRemovendo(imagem)}
                    className="absolute top-1.5 right-1.5 shadow-cartao max-md:size-11"
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {removendo && aoRemoverImagem && (
        <div className="border-t border-divider pt-3">
          <Confirmacao
            titulo={`Remover “${removendo.nomeOriginal}”?`}
            rotulo="Remover imagem"
            destrutiva
            confirmar={() => aoRemoverImagem(removendo.id)}
            aoConcluir={() => {
              setRemovendo(null);
              toast.success("Imagem removida");
              aoAtualizar?.();
            }}
            aoDesistir={() => setRemovendo(null)}
          >
            A imagem será excluída deste apontamento e não poderá ser recuperada.
          </Confirmacao>
        </div>
      )}

      {imagemAberta && indiceAberto !== null && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Visualizar imagem: ${imagemAberta.nomeOriginal}`}
          tabIndex={-1}
          onClick={(evento) => {
            if (evento.target === evento.currentTarget) setIndiceAberto(null);
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-foreground/85 p-4 outline-none"
        >
          <div className="flex w-full max-w-4xl items-center justify-between gap-3 pb-3 text-primary-foreground">
            <div className="min-w-0">
              <p className="truncate font-semibold">{imagemAberta.nomeOriginal}</p>
              <p className="text-xs opacity-85 tabular-nums">
                {indiceAberto + 1} de {imagens.length} · Enviada por {imagemAberta.autorNome} em{" "}
                {imagemAberta.criadoEmTexto}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Fechar visualização"
              onClick={() => setIndiceAberto(null)}
            >
              <X />
            </Button>
          </div>

          <div className="relative flex w-full max-w-4xl flex-1 items-center justify-center overflow-hidden">
            {imagens.length > 1 && (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Imagem anterior"
                onClick={() => setIndiceAberto((indiceAberto - 1 + imagens.length) % imagens.length)}
                className="absolute left-2 z-10 shadow-barra"
              >
                <ChevronLeft />
              </Button>
            )}

            {imagemAberta.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imagemAberta.url}
                alt={imagemAberta.nomeOriginal}
                className="max-h-[78vh] max-w-full rounded-lg bg-card object-contain shadow-barra"
              />
            ) : (
              <div className="rounded-lg bg-card p-6 text-sm text-foreground">
                Imagem indisponível para visualização neste ambiente.
              </div>
            )}

            {imagens.length > 1 && (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Próxima imagem"
                onClick={() => setIndiceAberto((indiceAberto + 1) % imagens.length)}
                className="absolute right-2 z-10 shadow-barra"
              >
                <ChevronRight />
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
