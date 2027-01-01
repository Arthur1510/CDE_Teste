"use client";

import { cn } from "cn";
import { Calendar, ExternalLink, User } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionBar } from "@/components/domain/ActionBar";
import { ApontamentoStatusBadge, SeloDeVisibilidade } from "@/components/domain/ApontamentoStatusBadge";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { InspectorPanel } from "@/components/domain/InspectorPanel";
import { RessalvaAviso } from "@/components/domain/RessalvaAviso";
import { EtiquetaDeDevolvida, RevisionStatusBadge } from "@/components/domain/RevisionStatusBadge";
import { VigenciaBadge } from "@/components/domain/VigenciaBadge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Baixar } from "./baixar";
import { useDecidir } from "../aprovacoes/decidir";
import { AvisoDeAcesso, MoverDocumento, type MudancaExibida } from "./paineis";
import { FormularioDoFluxo, OQueMudou, SituacaoDoFluxo, useAcoesDoFluxo } from "./painel-do-pedido";
import { Revisoes } from "./revisoes";
import type { ApontamentoNoInspetor, DocumentoNoInspetor, RevisaoNoInspetor } from "./tela";

const Situacao = ({ rxx, versao, estado, pedido, vigencia, atual }: Omit<RevisaoNoInspetor, "arquivos" | "data"> & Partial<Pick<DocumentoNoInspetor, "atual">>) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
    <span className="font-mono font-semibold">
      {rxx} {versao && <span className="text-xs font-normal text-muted-foreground">{versao}</span>}
    </span>
    <RevisionStatusBadge estado={estado} pendente={pedido === "PENDENTE"} />
    {pedido === "DEVOLVIDO" && <EtiquetaDeDevolvida />}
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

const ApontamentosDoInspetor = ({
  apontamentos,
  enderecoDosApontamentos,
}: {
  apontamentos: readonly ApontamentoNoInspetor[];
  enderecoDosApontamentos?: string;
}) => (
  <div className="grid gap-3">
    {apontamentos.length === 0 ? (
      <div className="grid gap-2 rounded-lg bg-surface p-4 text-center text-xs text-muted-foreground">
        <p>Nenhum apontamento neste documento.</p>
        {enderecoDosApontamentos && (
          <Link
            href={enderecoDosApontamentos}
            prefetch={false}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mx-auto w-fit")}
          >
            Abrir na página do documento
          </Link>
        )}
      </div>
    ) : (
      <ul aria-label="Apontamentos do documento" className="grid divide-y divide-divider">
        {apontamentos.map((item) => (
          <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
            <Link
              href={item.endereco}
              prefetch={false}
              className="group grid gap-1.5 rounded-lg p-1.5 -mx-1.5 outline-none hover:bg-surface focus-visible:ring-3 focus-visible:ring-ring"
            >
              <div className="flex items-start justify-between gap-2">
                <bdi className="font-semibold text-foreground wrap-anywhere group-hover:text-primary">
                  {item.titulo}
                </bdi>
                <ExternalLink aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <ApontamentoStatusBadge status={item.status} />
                <SeloDeVisibilidade
                  visibilidade={item.visibilidade}
                  quantidadeDeEquipes={item.quantidadeDeEquipes}
                />
                {item.relacao === "FASE_SEGUINTE" && (
                  <span className="rounded-sm bg-surface px-1.5 py-0.5 text-xs text-muted-foreground">
                    Fase anterior{item.revisaoOrigemRxx ? ` · ${item.revisaoOrigemRxx}` : ""}
                  </span>
                )}
                {item.relacao === "RELACIONADO" && (
                  <span className="rounded-sm bg-surface px-1.5 py-0.5 text-xs text-muted-foreground">
                    Relacionado
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span>{item.pavimento}</span>
                <span className="inline-flex items-center gap-1">
                  <User aria-hidden className="size-3" />
                  <bdi>{item.responsavelNome}</bdi>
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
              </div>
            </Link>
          </li>
        ))}
      </ul>
    )}
  </div>
);

interface PropriedadesDoInspetor {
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
}

export function Inspetor({ situacao, tituloDaLinha, ...propriedades }: PropriedadesDoInspetor) {
  const { aoFechar } = propriedades;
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
  return <DocumentoAberto documento={situacao} {...propriedades} />;
}

function DocumentoAberto({
  projetoId,
  documentoId,
  documento,
  movendo,
  mudanca,
  aoAbrirMover,
  aoVoltar,
  aoMover,
  aoDispensar,
  aoFechar,
}: { documento: DocumentoNoInspetor } & Omit<PropriedadesDoInspetor, "situacao" | "tituloDaLinha">) {
  const { endereco, codigo, titulo, exibida, atual, revisoes, fluxo, mover } = documento;
  const { acoes, aberta, fechar } = useAcoesDoFluxo(fluxo);
  const decidir = useDecidir({ projetoId, decisao: fluxo.decidir, secundarias: true });
  // Um formulário por vez.
  const doFluxo = [...decidir.acoes, ...acoes].map((acao) => ({
    ...acao,
    aoAcionar: () => {
      acao.aoAcionar();
      if (mover && movendo) aoVoltar(mover.enderecoDeVolta);
    },
  }));
  const abrirMover = (enderecoDoFormulario: string) => {
    fechar();
    decidir.fechar();
    aoAbrirMover(enderecoDoFormulario);
  };
  return (
    <InspectorPanel
      titulo={titulo}
      aoFechar={aoFechar}
      topo={
        <>
          <CodigoDocumento codigo={codigo} copiavel />
          <Situacao {...exibida} atual={atual} />
          {fluxo.ressalvas && <RessalvaAviso texto={fluxo.ressalvas} className="max-h-32 overflow-auto md:max-h-48" />}
          <div className="flex flex-wrap items-start gap-2">
            <Link href={endereco} prefetch={false} className={cn(buttonVariants(), "max-md:h-11")}>
              Abrir
            </Link>
            <Baixar projetoId={projetoId} arquivos={exibida.arquivos} />
            <ActionBar
              ocupada={decidir.ocupada}
              falha={decidir.falha}
              acoes={[
                ...doFluxo,
                ...(mover && !movendo
                  ? [{ rotulo: "Mover", estado: mover.estado, aoAcionar: () => abrirMover(mover.endereco) }]
                  : []),
              ]}
            />
          </div>
        </>
      }
    >
      <AvisoDeAcesso mudanca={mudanca} aoDispensar={aoDispensar} />
      <SituacaoDoFluxo projetoId={projetoId} documentoId={documentoId} fluxo={fluxo} />
      {!movendo && decidir.formulario}
      {decidir.dialogo}
      <FormularioDoFluxo
        projetoId={projetoId}
        documentoId={documentoId}
        fluxo={fluxo}
        aberta={movendo ? null : aberta}
        aoFechar={fechar}
      />
      {mover && movendo && (
        <MoverDocumento
          projetoId={projetoId}
          documentoId={documentoId}
          destinos={mover.destinos}
          aoVoltar={() => aoVoltar(mover.enderecoDeVolta)}
          aoMover={(feita) => aoMover(feita, mover.enderecoDeVolta)}
        />
      )}
      <OQueMudou texto={fluxo.oQueMudou} />
      {/* Escondidas, e não desmontadas: quem desiste do formulário volta à aba em que estava. */}
      <Tabs defaultValue="detalhes" hidden={movendo || aberta !== null || decidir.formulario !== null}>
        <TabsList aria-label="Sobre o documento">
          <TabsTrigger value="detalhes">Detalhes</TabsTrigger>
          <TabsTrigger value="revisoes">Revisões</TabsTrigger>
          {documento.apontamentos !== undefined && (
            <TabsTrigger value="apontamentos">{`Apontamentos (${documento.apontamentos.length})`}</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="detalhes">
          <Detalhes documento={documento} />
        </TabsContent>
        <TabsContent value="revisoes">
          <Revisoes projetoId={projetoId} documentoId={documentoId} revisoes={revisoes} />
        </TabsContent>
        {documento.apontamentos !== undefined && (
          <TabsContent value="apontamentos">
            <ApontamentosDoInspetor
              apontamentos={documento.apontamentos}
              enderecoDosApontamentos={documento.enderecoDosApontamentos}
            />
          </TabsContent>
        )}
      </Tabs>
    </InspectorPanel>
  );
}
