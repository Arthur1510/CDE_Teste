"use client";

import { cn } from "cn";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionBar } from "@/components/domain/ActionBar";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { HistoricoRevisoes } from "@/components/domain/HistoricoRevisoes";
import { InspectorPanel } from "@/components/domain/InspectorPanel";
import { RevisionStatusBadge } from "@/components/domain/RevisionStatusBadge";
import { VigenciaBadge } from "@/components/domain/VigenciaBadge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Baixar } from "./baixar";
import { AvisoDeAcesso, MoverDocumento, type MudancaExibida } from "./paineis";
import type { DocumentoNoInspetor, RevisaoNoInspetor } from "./tela";

const Situacao = ({ rxx, estado, vigencia, atual }: Omit<RevisaoNoInspetor, "arquivos" | "data"> & Partial<Pick<DocumentoNoInspetor, "atual">>) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
    <span className="font-mono font-semibold">{rxx}</span>
    <RevisionStatusBadge estado={estado} />
    {vigencia && <VigenciaBadge vigencia={vigencia} atual={atual} />}
  </div>
);

const Dado = ({ nome, children }: { nome: string; children: ReactNode }) => (
  <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
    <dt className="text-muted-foreground">{nome}</dt>
    <dd className="wrap-anywhere">{children}</dd>
  </div>
);

const Detalhes = ({ documento }: { documento: DocumentoNoInspetor }) => {
  const { exibida, disciplina, fase, equipe, subpasta } = documento;
  return (
    <div className="grid gap-4">
      <dl className="grid gap-2">
        <Dado nome="Disciplina">{disciplina}</Dado>
        <Dado nome="Fase">{fase}</Dado>
        {subpasta && <Dado nome="Subpasta">{subpasta}</Dado>}
        <Dado nome="Equipe">{equipe}</Dado>
        <Dado nome="Data">
          <span className="tabular-nums">{exibida.data}</span>
        </Dado>
      </dl>
      <section className="grid gap-2 border-t border-divider pt-4">
        <h3 className="font-semibold">Arquivos</h3>
        <ul className="grid gap-2">
          {exibida.arquivos.map(({ id, nome, tamanho }) => (
            <li key={id} className="flex items-baseline justify-between gap-3">
              <bdi className="min-w-0 font-mono text-xs wrap-anywhere">{nome}</bdi>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{tamanho}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export function Inspetor({
  projetoId,
  documentoId,
  situacao,
  tituloDaLinha,
  movendo,
  mudanca,
  aoAbrirMover,
  aoVoltar,
  aoMover,
  aoDispensar,
  aoFechar,
}: {
  projetoId: string;
  documentoId: string;
  situacao: DocumentoNoInspetor | "CARREGANDO" | "NAO_ENCONTRADO";
  /** Para o painel já abrir com o nome, antes da resposta do servidor. */
  tituloDaLinha?: string;
  /** O formulário toma o lugar das abas. */
  movendo: boolean;
  /** A que a pessoa acabou de fazer e ainda não dispensou. */
  mudanca: MudancaExibida | null;
  aoAbrirMover: (endereco: string) => void;
  aoVoltar: (endereco: string) => void;
  aoMover: (mudanca: MudancaExibida, endereco: string) => void;
  aoDispensar: () => void;
  aoFechar: () => void;
}) {
  if (situacao === "CARREGANDO") {
    return (
      <InspectorPanel titulo={tituloDaLinha ?? "Carregando"} aoFechar={aoFechar}>
        <div role="status" className="grid gap-3">
          <span className="sr-only">Carregando…</span>
          {["w-2/3", "w-1/2", "w-full", "w-3/4"].map((largura) => (
            <Skeleton key={largura} className={`h-5 ${largura}`} />
          ))}
        </div>
      </InspectorPanel>
    );
  }
  if (situacao === "NAO_ENCONTRADO") {
    return (
      <InspectorPanel titulo="Não encontrado" aoFechar={aoFechar}>
        <p className="text-muted-foreground">Este documento não existe ou você não tem acesso a ele.</p>
      </InspectorPanel>
    );
  }
  const { endereco, codigo, titulo, exibida, atual, revisoes, mover } = situacao;
  return (
    <InspectorPanel
      titulo={titulo}
      aoFechar={aoFechar}
      topo={
        <>
          <CodigoDocumento codigo={codigo} copiavel />
          <Situacao {...exibida} atual={atual} />
          <div className="flex flex-wrap items-start gap-2">
            <Link href={endereco} prefetch={false} className={cn(buttonVariants(), "max-md:h-11")}>
              Abrir
            </Link>
            <Baixar projetoId={projetoId} arquivos={exibida.arquivos} />
            {mover && !movendo && (
              <ActionBar
                acoes={[{ rotulo: "Mover", estado: mover.estado, aoAcionar: () => aoAbrirMover(mover.endereco) }]}
              />
            )}
          </div>
        </>
      }
    >
      <AvisoDeAcesso mudanca={mudanca} aoDispensar={aoDispensar} />
      {mover && movendo && (
        <MoverDocumento
          projetoId={projetoId}
          documentoId={documentoId}
          destinos={mover.destinos}
          aoVoltar={() => aoVoltar(mover.enderecoDeVolta)}
          aoMover={(feita) => aoMover(feita, mover.enderecoDeVolta)}
        />
      )}
      {/* Escondidas, e não desmontadas: quem desiste de mover volta à aba em que estava. */}
      <Tabs defaultValue="detalhes" hidden={movendo}>
        <TabsList aria-label="Sobre o documento">
          <TabsTrigger value="detalhes">Detalhes</TabsTrigger>
          <TabsTrigger value="revisoes">Revisões</TabsTrigger>
        </TabsList>
        <TabsContent value="detalhes">
          <Detalhes documento={situacao} />
        </TabsContent>
        <TabsContent value="revisoes">
          <HistoricoRevisoes
            revisoes={revisoes}
            baixar={(arquivos, de) => <Baixar projetoId={projetoId} arquivos={arquivos} revisao={de} />}
          />
        </TabsContent>
      </Tabs>
    </InspectorPanel>
  );
}
