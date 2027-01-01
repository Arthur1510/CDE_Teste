"use client";

import { cn } from "cn";
import { ArrowRightLeft, GripVertical } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { StatusDoApontamento } from "@/core/domain/apontamento";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { ApontamentoCard } from "./ApontamentoCard";
import { ApontamentoStatusBadge, nomeDoStatusDoApontamento } from "./ApontamentoStatusBadge";
import type { ApontamentoResumoNaUi } from "./apontamento-tipos";

export type AcaoDeTransicaoNoKanban = "INICIAR" | "RESOLVER" | "ENCERRAR" | "REABRIR";

const COLUNAS_BASE: readonly StatusDoApontamento[] = ["ABERTO", "EM_ANDAMENTO", "RESOLVIDO"];
const COLUNAS_COM_ENCERRADO: readonly StatusDoApontamento[] = ["ABERTO", "EM_ANDAMENTO", "RESOLVIDO", "ENCERRADO"];

export function acaoParaTransicao(
  item: Pick<ApontamentoResumoNaUi, "status" | "allowedActions">,
  destino: StatusDoApontamento,
): { readonly acao: AcaoDeTransicaoNoKanban } | { readonly motivo: string } {
  if (item.status === destino) return { motivo: "O apontamento já está nesta coluna." };

  if (destino === "EM_ANDAMENTO") {
    if (item.status === "ABERTO") {
      return item.allowedActions.iniciar.permitida
        ? { acao: "INICIAR" }
        : { motivo: item.allowedActions.iniciar.motivoDoBloqueio ?? "Você não tem permissão para iniciar este apontamento." };
    }
    if (item.status === "RESOLVIDO" || item.status === "ENCERRADO") {
      return item.allowedActions.reabrir.permitida
        ? { acao: "REABRIR" }
        : { motivo: item.allowedActions.reabrir.motivoDoBloqueio ?? "Você não tem permissão para reabrir este apontamento." };
    }
  }

  if (destino === "RESOLVIDO" && (item.status === "ABERTO" || item.status === "EM_ANDAMENTO")) {
    return item.allowedActions.resolver.permitida
      ? { acao: "RESOLVER" }
      : { motivo: item.allowedActions.resolver.motivoDoBloqueio ?? "Você não tem permissão para resolver este apontamento." };
  }

  if (destino === "ENCERRADO" && item.status !== "ENCERRADO") {
    return item.allowedActions.encerrar.permitida
      ? { acao: "ENCERRAR" }
      : { motivo: item.allowedActions.encerrar.motivoDoBloqueio ?? "Só quem criou o apontamento ou a coordenação pode encerrá-lo." };
  }

  return { motivo: `Não é possível mover diretamente de ${nomeDoStatusDoApontamento(item.status)} para ${nomeDoStatusDoApontamento(destino)}.` };
}

export function KanbanApontamentos({
  itens,
  incluirEncerrado,
  selecionadoId,
  aoAbrir,
  aoMover,
}: {
  readonly itens: readonly ApontamentoResumoNaUi[];
  readonly incluirEncerrado: boolean;
  readonly selecionadoId: string | null;
  readonly aoAbrir: (item: ApontamentoResumoNaUi) => void;
  /** Executa a transição no servidor; o card só muda de coluna quando o servidor confirmar. */
  readonly aoMover: (
    item: ApontamentoResumoNaUi,
    acao: AcaoDeTransicaoNoKanban,
  ) => Promise<ResultadoDaAction<unknown>>;
}) {
  const colunas = incluirEncerrado ? COLUNAS_COM_ENCERRADO : COLUNAS_BASE;
  const [arrastadoId, setArrastadoId] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<StatusDoApontamento | null>(null);
  const [movendoId, setMovendoId] = useState<string | null>(null);
  const [erroInline, setErroInline] = useState<string | null>(null);

  async function tentarMover(item: ApontamentoResumoNaUi, destino: StatusDoApontamento) {
    setErroInline(null);
    const analise = acaoParaTransicao(item, destino);
    if ("motivo" in analise) {
      setErroInline(analise.motivo);
      toast.error(analise.motivo);
      return;
    }
    setMovendoId(item.id);
    try {
      const resultado = await aoMover(item, analise.acao);
      if (!resultado.ok) {
        setErroInline(resultado.erro.mensagem);
        toast.error(resultado.erro.mensagem);
      } else {
        toast.success(`Movido para ${nomeDoStatusDoApontamento(destino)}`);
      }
    } catch {
      const mensagem = "Não foi possível alterar o status. Tente de novo.";
      setErroInline(mensagem);
      toast.error(mensagem);
    } finally {
      setMovendoId(null);
    }
  }

  return (
    <div className="grid gap-3">
      {erroInline && (
        <p
          role="alert"
          className="rounded-lg bg-validation-error-bg px-3 py-2 text-sm text-validation-error-fg"
        >
          {erroInline}
        </p>
      )}
      <div
        role="region"
        aria-label="Quadro Kanban de apontamentos"
        className={cn(
          "grid gap-4 pb-2",
          incluirEncerrado ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-4" : "grid-cols-1 md:grid-cols-3",
        )}
      >
        {colunas.map((statusDaColuna) => {
          const daColuna = itens.filter((item) => item.status === statusDaColuna);
          const recebendo = colunaAlvo === statusDaColuna;
          return (
            <section
              key={statusDaColuna}
              aria-label={`Coluna ${nomeDoStatusDoApontamento(statusDaColuna)}`}
              data-kanban-coluna={statusDaColuna}
              onDragOver={(evento) => {
                if (!arrastadoId) return;
                evento.preventDefault();
                if (colunaAlvo !== statusDaColuna) setColunaAlvo(statusDaColuna);
              }}
              onDragLeave={() => {
                if (colunaAlvo === statusDaColuna) setColunaAlvo(null);
              }}
              onDrop={(evento) => {
                evento.preventDefault();
                const id = evento.dataTransfer.getData("text/plain") || arrastadoId;
                setColunaAlvo(null);
                setArrastadoId(null);
                if (!id) return;
                const item = itens.find((x) => x.id === id);
                if (item && item.status !== statusDaColuna) {
                  void tentarMover(item, statusDaColuna);
                }
              }}
              className={cn(
                "flex min-h-56 flex-col gap-3 rounded-xl bg-surface p-3 transition-colors",
                recebendo && "bg-selected/60 ring-2 ring-primary",
              )}
            >
              <header className="flex items-center justify-between gap-2 px-1">
                <ApontamentoStatusBadge status={statusDaColuna} />
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {daColuna.length}
                </span>
              </header>

              {daColuna.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-8 text-center text-xs text-muted-foreground">
                  Nenhum apontamento em {nomeDoStatusDoApontamento(statusDaColuna).toLowerCase()}.
                </p>
              ) : (
                <ul className="grid gap-3">
                  {daColuna.map((item) => {
                    const destinosPermitidos = COLUNAS_COM_ENCERRADO.filter(
                      (destino) =>
                        destino !== item.status &&
                        "acao" in acaoParaTransicao(item, destino) &&
                        (incluirEncerrado || destino === "ENCERRADO" || COLUNAS_BASE.includes(destino)),
                    );
                    const podeMover = destinosPermitidos.length > 0;
                    const ocupado = movendoId === item.id;

                    return (
                      <li
                        key={item.id}
                        draggable={!ocupado}
                        onDragStart={(evento) => {
                          evento.dataTransfer.setData("text/plain", item.id);
                          evento.dataTransfer.effectAllowed = "move";
                          setArrastadoId(item.id);
                        }}
                        onDragEnd={() => {
                          setArrastadoId(null);
                          setColunaAlvo(null);
                        }}
                        className={cn(ocupado && "opacity-60")}
                      >
                        <ApontamentoCard
                          item={item}
                          compacto
                          selecionado={item.id === selecionadoId}
                          aoAbrir={aoAbrir}
                          acoesExtras={
                            <div className="flex items-center gap-0.5">
                              {podeMover && (
                                <span
                                  aria-hidden
                                  title="Arraste para mover de coluna"
                                  className="cursor-grab p-1 text-muted-foreground max-md:hidden"
                                >
                                  <GripVertical className="size-3.5" />
                                </span>
                              )}
                              {podeMover && (
                                <DropdownMenu>
                                  <DropdownMenuTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        disabled={ocupado}
                                        aria-label={`Mover “${item.titulo}”`}
                                        className="max-md:size-11"
                                      />
                                    }
                                  >
                                    <ArrowRightLeft />
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-48">
                                    {destinosPermitidos.map((destino) => (
                                      <DropdownMenuItem
                                        key={destino}
                                        onClick={() => void tentarMover(item, destino)}
                                        className="min-h-10"
                                      >
                                        Mover para {nomeDoStatusDoApontamento(destino)}
                                      </DropdownMenuItem>
                                    ))}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </div>
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
