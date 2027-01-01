"use client";

import { cn } from "cn";
import { Calendar, ImageIcon, MapPin, MessageSquare, User } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SUPERFICIE } from "./Cartao";
import { CodigoDocumento } from "./CodigoDocumento";
import { ApontamentoStatusBadge, SeloDeVisibilidade } from "./ApontamentoStatusBadge";
import type { ApontamentoResumoNaUi } from "./apontamento-tipos";

export function ApontamentoCard({
  item,
  selecionado = false,
  compacto = false,
  aoAbrir,
  acoesExtras,
}: {
  readonly item: ApontamentoResumoNaUi;
  readonly selecionado?: boolean;
  /** Usado no Kanban para manter o card enxuto dentro da coluna. */
  readonly compacto?: boolean;
  readonly aoAbrir?: (item: ApontamentoResumoNaUi) => void;
  readonly acoesExtras?: ReactNode;
}) {
  const localCompleto = item.local ? `${item.pavimento} · ${item.local}` : item.pavimento;

  return (
    <article
      aria-current={selecionado ? "true" : undefined}
      className={cn(
        SUPERFICIE,
        "group relative flex h-full flex-col gap-2.5 p-4 transition-shadow hover:shadow-md",
        compacto ? "p-3.5" : "md:p-5",
        selecionado && "bg-selected/35 ring-2 ring-primary",
      )}
    >
      {!compacto && (
        <div className="-mx-4 -mt-4 overflow-hidden rounded-t-xl bg-surface md:-mx-5 md:-mt-5">
          {item.miniaturaUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.miniaturaUrl}
              alt=""
              className="h-36 w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex h-36 w-full items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <ImageIcon aria-hidden className="size-4 shrink-0" />
              <span>Sem imagem</span>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <ApontamentoStatusBadge status={item.status} />
          <SeloDeVisibilidade
            visibilidade={item.visibilidade}
            quantidadeDeEquipes={item.equipesVisiveis.length}
          />
        </div>
        {acoesExtras && <div className="relative z-2">{acoesExtras}</div>}
      </div>

      <div className="grid gap-1">
        <h3 className="text-base leading-snug font-bold text-foreground">
          <Link
            href={item.endereco}
            prefetch={false}
            scroll={false}
            onClick={(evento) => {
              if (!aoAbrir) return;
              if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
              evento.preventDefault();
              aoAbrir(item);
            }}
            className="rounded-sm text-left outline-none wrap-anywhere after:absolute after:inset-0 hover:text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          >
            {item.titulo}
          </Link>
        </h3>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">
            <span className="font-mono">{item.disciplina.codigo}</span>
            {!compacto && ` · ${item.disciplina.nome}`}
          </span>
          <span aria-hidden>·</span>
          {item.prancha ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <CodigoDocumento codigo={item.prancha.codigo} className="max-w-44 text-foreground" />
              <span className="shrink-0 font-mono text-foreground">{item.prancha.rxx}</span>
              {item.temPosicaoVisivel && (
                <MapPin
                  aria-label="Ponto marcado na prancha"
                  className="size-3.5 shrink-0 text-primary"
                />
              )}
            </span>
          ) : (
            <span>Avulso</span>
          )}
        </div>
      </div>

      <dl className="grid gap-1 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <dt className="sr-only">Pavimento e local</dt>
          <dd className="min-w-0 truncate">{localCompleto}</dd>
          <span aria-hidden>·</span>
          <dt className="sr-only">Prioridade</dt>
          {/* Prioridade sem cor própria, para não competir com o prazo vencido (design-system.md). */}
          <dd className="shrink-0 font-semibold text-foreground">Prioridade {item.prioridadeNome}</dd>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <User aria-hidden className="size-3.5 shrink-0" />
            <dt className="sr-only">Responsável</dt>
            <dd className="truncate text-foreground">{item.responsavel.nome}</dd>
          </div>

          <div
            className={cn(
              "flex shrink-0 items-center gap-1 tabular-nums",
              item.estaVencido ? "font-semibold text-destructive" : "text-muted-foreground",
            )}
          >
            <Calendar aria-hidden className="size-3.5 shrink-0" />
            <dt className="sr-only">Prazo</dt>
            <dd>
              {item.prazoFormatado}
              {item.estaVencido && " · Vencido"}
            </dd>
          </div>
        </div>
      </dl>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-divider pt-2 text-xs text-muted-foreground tabular-nums">
        <span className="inline-flex items-center gap-1">
          <ImageIcon aria-hidden className="size-3.5 shrink-0" />
          {item.totalImagens === 0
            ? "Sem imagem"
            : item.totalImagens === 1
              ? "1 imagem"
              : `${item.totalImagens} imagens`}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageSquare aria-hidden className="size-3.5 shrink-0" />
          {item.totalComentarios === 1 ? "1 comentário" : `${item.totalComentarios} comentários`}
        </span>
      </div>
    </article>
  );
}
