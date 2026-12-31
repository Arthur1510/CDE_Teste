"use client";

import { cn } from "cn";
import { Check, ChevronDown, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Cartao, SUPERFICIE, TituloDoCartao } from "@/components/domain/Cartao";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { FasesDaPrancha } from "@/components/domain/FasesDaPrancha";
import { PranchaViewer, SemPrancha } from "@/components/domain/PranchaViewer";
import { ActionBar } from "@/components/domain/ActionBar";
import { RessalvaAviso } from "@/components/domain/RessalvaAviso";
import { EtiquetaDeDevolvida, RevisionStatusBadge } from "@/components/domain/RevisionStatusBadge";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { VigenciaBadge } from "@/components/domain/VigenciaBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDecidir } from "../../aprovacoes/decidir";
import { Baixar } from "../baixar";
import { ABAS_DO_DOCUMENTO, comAba, type AbaDoDocumento } from "../endereco";
import { FormularioDoFluxo, OQueMudou, SituacaoDoFluxo, useAcoesDoFluxo } from "../painel-do-pedido";
import { Revisoes } from "../revisoes";
import { pedirEndereco } from "../pedir-endereco";
import type { FatoNaTela, TelaDoDocumento } from "./tela";

/** Fica na URL sem ir ao servidor, que já mandou as duas: a prancha continua como está. */
function useAba() {
  const parametros = useSearchParams();
  const aba = ABAS_DO_DOCUMENTO.find((nome) => nome === parametros.get("aba")) ?? "revisoes";
  const mudar = (nova: AbaDoDocumento) => {
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", comAba(`${pathname}${search}`, nova));
  };
  return [aba, mudar] as const;
}

const LINK_DO_AVISO =
  "inline-flex items-center rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11";

/** Um menu, e não um `select`: nele, passar pelas opções com as setas já abriria cada revisão. */
const TrocarRevisao = ({ rxx, versaoAnterior, revisoes }: Pick<TelaDoDocumento, "rxx" | "versaoAnterior" | "revisoes">) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          variant="outline"
          aria-label={`Revisão ${rxx}${versaoAnterior ? `, ${versaoAnterior.nome}` : ""}. Trocar`}
          className="font-mono max-md:h-11"
        />
      }
    >
      {rxx}
      {versaoAnterior && <span className="font-normal">{versaoAnterior.nome}</span>}
      <ChevronDown aria-hidden />
    </DropdownMenuTrigger>
    <DropdownMenuContent className="w-60">
      {revisoes.map((revisao) => (
        <DropdownMenuItem
          key={revisao.rxx}
          className="min-h-11 gap-3 px-3"
          render={<Link href={revisao.endereco} prefetch={false} aria-current={revisao.aberta ? "true" : undefined} />}
        >
          <span className="font-mono font-semibold">{revisao.rxx}</span>
          <RevisionStatusBadge estado={revisao.estado} />
          {revisao.aberta && <Check aria-hidden className="ml-auto text-primary" />}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);

const Fatos = ({ rotulo, fatos }: { rotulo: string; fatos: readonly FatoNaTela[] }) => (
  <ul aria-label={rotulo} className="grid divide-y divide-divider">
    {fatos.map(({ quem, oQue, versao, nota, quando }, indice) => (
      <li key={indice} className="py-2 first:pt-0 last:pb-0">
        <p className="wrap-anywhere">
          <bdi className="font-semibold">{quem}</bdi> {oQue}{" "}
          {versao && <span className="font-mono whitespace-nowrap">{versao}</span>}
        </p>
        {nota && (
          <p className="text-xs wrap-anywhere whitespace-pre-line">
            <span className="text-muted-foreground">{nota.rotulo}: </span>
            <bdi>{nota.texto}</bdi>
          </p>
        )}
        <p className="text-xs text-muted-foreground tabular-nums">{quando}</p>
      </li>
    ))}
  </ul>
);

const Historico = ({ eventos, acessos }: Pick<TelaDoDocumento, "eventos" | "acessos">) => (
  <div className="grid gap-4">
    <Fatos rotulo="Envios e mudanças de pasta" fatos={eventos} />
    {acessos && (
      <section className="grid gap-2 border-t border-divider pt-4">
        <h2 className="font-semibold">Quem abriu e quem baixou</h2>
        <p className="text-xs text-muted-foreground">Só a coordenação vê esta parte. {acessos.resumo}</p>
        {acessos.recentes.length > 0 && <Fatos rotulo="Aberturas e downloads" fatos={acessos.recentes} />}
      </section>
    )}
  </div>
);

export function Documento({ projetoId, tela }: { projetoId: string; tela: TelaDoDocumento }) {
  const [aba, mudarAba] = useAba();
  const { codigo, titulo, rxx, versaoAnterior, estado, pedido, fluxo, vigencia, atual, pdf, arquivos, revisoes } = tela;
  const { acoes, aberta, fechar } = useAcoesDoFluxo(fluxo);
  const decidir = useDecidir({ projetoId, decisao: fluxo.decidir });
  const comFormulario = aberta !== null || decidir.formulario !== null;
  const naMesmaAba = (endereco: string) => comAba(endereco, aba);
  const fases = <FasesDaPrancha fases={tela.fases} enderecoDasFases={tela.enderecoDasFases} />;
  // Em telas estreitas, a prancha dá lugar ao formulário, que fica abaixo dela.
  const daEsquerda = cn("shrink-0 lg:min-h-0 lg:flex-1 lg:shrink", comFormulario && "max-lg:hidden");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-4 py-4 md:px-6 md:pb-6 lg:overflow-hidden">
      <Cartao className="grid shrink-0 gap-3 md:py-4">
        {/* Pelo alto: o motivo de um bloqueio, abaixo dos botões, tiraria o seletor da linha deles. */}
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <div className="flex min-w-0 flex-1 basis-60 items-start gap-2">
            <Link
              href={tela.enderecoDaPasta}
              aria-label="Voltar para a pasta"
              title="Voltar para a pasta"
              className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2 max-md:size-11")}
            >
              <ChevronLeft aria-hidden className="size-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <CodigoDocumento codigo={codigo} copiavel />
              <TituloDaPagina>
                <bdi className="wrap-anywhere">{titulo}</bdi>
              </TituloDaPagina>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 md:min-h-10">
            <TrocarRevisao
              rxx={rxx}
              versaoAnterior={versaoAnterior}
              revisoes={revisoes.map((revisao) => ({ ...revisao, endereco: naMesmaAba(revisao.endereco) }))}
            />
            <RevisionStatusBadge estado={estado} pendente={pedido === "PENDENTE"} />
            {pedido === "DEVOLVIDO" && <EtiquetaDeDevolvida />}
            {vigencia && <VigenciaBadge vigencia={vigencia} atual={atual} />}
          </div>
          {fluxo.ressalvas && <RessalvaAviso texto={fluxo.ressalvas} className="basis-full" />}
          {(pdf || tela.enderecoDeMover || acoes.length + decidir.acoes.length > 0 || decidir.falha) && (
            <div className="flex flex-wrap items-start gap-2">
              {pdf && <Baixar projetoId={projetoId} arquivos={arquivos} />}
              {tela.enderecoDeMover && (
                <Link href={tela.enderecoDeMover} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "max-md:h-11")}>
                  Mover
                </Link>
              )}
              {/* Por último: o motivo de um bloqueio alarga a barra e afastaria o que viesse depois. */}
              <ActionBar acoes={[...decidir.acoes, ...acoes]} ocupada={decidir.ocupada} falha={decidir.falha} motivoSobOBotao />
            </div>
          )}
        </div>
        {versaoAnterior && (
          <p className="flex flex-wrap items-center gap-x-3 rounded-lg bg-selected px-3 py-2 max-md:py-0.5">
            <span className="max-md:pt-2">
              Você está vendo a {versaoAnterior.nome} da {rxx}, que não é a atual.
            </span>
            <Link href={naMesmaAba(versaoAnterior.enderecoDaAtual)} prefetch={false} className={LINK_DO_AVISO}>
              Abrir a {versaoAnterior.atual}
            </Link>
          </p>
        )}
        <div className="border-t border-divider pt-3 max-md:hidden">{fases}</div>
      </Cartao>
      <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:flex-row">
        {pdf ? (
          <PranchaViewer
            key={pdf.id}
            pedirEndereco={() => pedirEndereco(projetoId, pdf.id)}
            baixar={<Baixar projetoId={projetoId} arquivos={[pdf]} />}
            className={daEsquerda}
          />
        ) : (
          <SemPrancha
            arquivos={arquivos}
            baixar={<Baixar projetoId={projetoId} arquivos={arquivos} />}
            className={daEsquerda}
          />
        )}
        {/* No celular, em cima, as fases tirariam a prancha da primeira tela. */}
        <Cartao className="grid shrink-0 gap-1 pb-2 md:hidden">
          <TituloDoCartao>Fases desta prancha</TituloDoCartao>
          {fases}
        </Cartao>
        <aside
          aria-label="Revisões e histórico"
          className={cn(SUPERFICIE, "shrink-0 p-(--lado) [--lado:--spacing(4)] md:[--lado:--spacing(5)] lg:max-h-full lg:w-90 lg:self-start lg:overflow-auto amplo:w-105")}
        >
          <div className="grid gap-4 pb-4 empty:hidden">
            <SituacaoDoFluxo projetoId={projetoId} documentoId={tela.documentoId} fluxo={fluxo} />
            {decidir.formulario}
            {decidir.dialogo}
            <FormularioDoFluxo
              projetoId={projetoId}
              documentoId={tela.documentoId}
              fluxo={fluxo}
              aberta={aberta}
              aoFechar={fechar}
            />
            <OQueMudou texto={fluxo.oQueMudou} />
          </div>
          <Tabs hidden={comFormulario} value={aba} onValueChange={(nova: AbaDoDocumento) => mudarAba(nova)}>
            <TabsList aria-label="Sobre o documento">
              <TabsTrigger value="revisoes">Revisões ({revisoes.length})</TabsTrigger>
              <TabsTrigger value="historico">Histórico</TabsTrigger>
            </TabsList>
            <TabsContent value="revisoes">
              <Revisoes projetoId={projetoId} documentoId={tela.documentoId} revisoes={revisoes} />
            </TabsContent>
            <TabsContent value="historico">
              <Historico eventos={tela.eventos} acessos={tela.acessos} />
            </TabsContent>
          </Tabs>
        </aside>
      </div>
    </div>
  );
}
