"use client";

import { cn } from "cn";
import { Check, ChevronDown, ChevronLeft, MoreHorizontal, PanelRightClose, PanelRightOpen } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { ActionBar } from "@/components/domain/ActionBar";
import { Cartao, SUPERFICIE, TituloDoCartao } from "@/components/domain/Cartao";
import { CodigoDocumento } from "@/components/domain/CodigoDocumento";
import { FasesDaPrancha } from "@/components/domain/FasesDaPrancha";
import {
  PranchaViewer,
  SemPrancha,
  type MarcaNaPrancha,
  type PontoNaPrancha,
} from "@/components/domain/PranchaViewer";
import { FaixaDeRessalvas, RessalvaAviso } from "@/components/domain/RessalvaAviso";
import { EtiquetaDeDevolvida, RevisionStatusBadge } from "@/components/domain/RevisionStatusBadge";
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
import { ABAS_DO_DOCUMENTO, comAba, comApontamento, type AbaDoDocumento } from "../endereco";
import { FormularioDoFluxo, OQueMudou, SituacaoDoFluxo, useAcoesDoFluxo } from "../painel-do-pedido";
import { Revisoes } from "../revisoes";
import { pedirEndereco } from "../pedir-endereco";
import { PainelDeApontamentos } from "./painel-apontamentos";
import type { FatoNaTela, TelaDoDocumento } from "./tela";

/** Fica na URL sem ir ao servidor, que já mandou os dados: a prancha continua como está. */
function useAbaEApontamento(temApontamentos: boolean, apontamentoInicialId: string | null) {
  const parametros = useSearchParams();
  const apontamentoDaUrl = temApontamentos ? (parametros.get("apontamento") ?? apontamentoInicialId) : null;
  const abaDaUrl = parametros.get("aba");
  const abasPermitidas: readonly AbaDoDocumento[] = temApontamentos
    ? ABAS_DO_DOCUMENTO
    : ABAS_DO_DOCUMENTO.filter((nome) => nome !== "apontamentos");

  const abaInicial: AbaDoDocumento = apontamentoDaUrl
    ? "apontamentos"
    : (abasPermitidas.find((nome) => nome === abaDaUrl) ?? "revisoes");

  const [aba, setAba] = useState<AbaDoDocumento>(abaInicial);
  const [apontamentoId, setApontamentoId] = useState<string | null>(apontamentoDaUrl);

  const mudarAba = useCallback((nova: AbaDoDocumento) => {
    setAba(nova);
    if (nova !== "apontamentos") setApontamentoId(null);
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", comAba(`${pathname}${search}`, nova));
  }, []);

  const selecionarApontamento = useCallback((novoId: string | null) => {
    setAba("apontamentos");
    setApontamentoId(novoId);
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", comApontamento(`${pathname}${search}`, novoId));
  }, []);

  return { aba, apontamentoId, mudarAba, selecionarApontamento };
}

const LINK_DO_AVISO =
  "inline-flex items-center rounded-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11";

const BOTAO_NEUTRO = "border border-border bg-card text-foreground hover:bg-surface";

/** Um menu, e não um `select`: nele, passar pelas opções com as setas já abriria cada revisão. */
const TrocarRevisao = ({ rxx, versaoAnterior, revisoes }: Pick<TelaDoDocumento, "rxx" | "versaoAnterior" | "revisoes">) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          variant="outline"
          aria-label={`Revisão ${rxx}${versaoAnterior ? `, ${versaoAnterior.nome}` : ""}. Trocar`}
          className="font-mono max-md:h-11 md:h-9 md:px-3"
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
  const temApontamentos = tela.apontamentos !== undefined;
  const { aba, apontamentoId, mudarAba, selecionarApontamento } = useAbaEApontamento(
    temApontamentos,
    tela.apontamentoInicial?.id ?? null,
  );
  const [painelRecolhido, setPainelRecolhido] = useState(false);
  const [criandoApontamento, setCriandoApontamento] = useState(false);
  const [marcandoPonto, setMarcandoPonto] = useState(false);
  const [pontoProvisorio, setPontoProvisorio] = useState<PontoNaPrancha | null>(null);
  const [destaqueTick, setDestaqueTick] = useState(0);

  const { codigo, titulo, rxx, versaoAnterior, estado, pedido, fluxo, vigencia, atual, pdf, arquivos, revisoes } = tela;
  const { acoes, aberta, fechar } = useAcoesDoFluxo(fluxo);
  const decidir = useDecidir({ projetoId, decisao: fluxo.decidir });
  const comFormulario = aberta !== null || decidir.formulario !== null;
  const painelOculto = painelRecolhido && !comFormulario && !criandoApontamento;
  const naMesmaAba = (endereco: string) => comAba(endereco, aba);

  const marcasNoPdf = useMemo<readonly MarcaNaPrancha[]>(() => {
    if (!pdf || !tela.apontamentos) return [];
    return tela.apontamentos.flatMap((item) =>
      item.posicao && item.posicao.arquivoId === pdf.id
        ? [
            {
              id: item.id,
              numero: item.numero,
              titulo: item.titulo,
              pagina: item.posicao.pagina,
              x: item.posicao.x,
              y: item.posicao.y,
              status: item.status,
            },
          ]
        : [],
    );
  }, [pdf, tela.apontamentos]);

  const abrirApontamentoPeloPino = useCallback(
    (id: string) => {
      setCriandoApontamento(false);
      setMarcandoPonto(false);
      setPontoProvisorio(null);
      setPainelRecolhido(false);
      selecionarApontamento(id);
    },
    [selecionarApontamento],
  );

  const cancelarMarcacao = useCallback(() => setMarcandoPonto(false), []);
  const limparPontoProvisorio = useCallback(() => setPontoProvisorio(null), []);
  const iniciarMarcacao = useCallback(() => setMarcandoPonto(true), []);
  const destacarPino = useCallback(
    (id: string) => {
      selecionarApontamento(id);
      setDestaqueTick((n) => n + 1);
    },
    [selecionarApontamento],
  );

  // Marca ativa: se destaqueTick foi acionado, reenvia a seleção ao PranchaViewer sem perder a referência
  const marcaAtivaId = !criandoApontamento && destaqueTick >= 0 ? apontamentoId : null;

  const acoesDoCabecalho = [...decidir.acoes, ...acoes].map((acao) =>
    acao.abreFormulario
      ? {
          ...acao,
          aoAcionar: () => {
            setPainelRecolhido(false);
            setCriandoApontamento(false);
            setMarcandoPonto(false);
            setPontoProvisorio(null);
            acao.aoAcionar();
          },
        }
      : acao,
  );
  const controlesFinais = (
    <>
      {tela.enderecoDeMover && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Mais ações"
                title="Mais ações"
                className={cn(BOTAO_NEUTRO, "size-9 max-md:size-11")}
              />
            }
          >
            <MoreHorizontal aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem
              className="min-h-11 px-3 md:min-h-10"
              render={<Link href={tela.enderecoDeMover} prefetch={false} />}
            >
              Mover
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        variant="ghost"
        size="icon"
        aria-label={painelOculto ? "Mostrar painel" : "Recolher painel"}
        title={painelOculto ? "Mostrar painel" : "Recolher painel"}
        onClick={() => setPainelRecolhido((anterior) => !anterior)}
        className={cn(BOTAO_NEUTRO, "hidden size-9 lg:inline-flex")}
      >
        {painelOculto ? <PanelRightOpen aria-hidden /> : <PanelRightClose aria-hidden />}
      </Button>
    </>
  );
  // Em telas estreitas, a prancha dá lugar ao formulário de fluxo, exceto quando a pessoa está marcando ponto no PDF.
  const daEsquerda = cn(
    "shrink-0 lg:min-h-0 lg:flex-1 lg:shrink",
    comFormulario && !marcandoPonto && "max-lg:hidden",
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3 md:px-6 lg:overflow-hidden">
      <div className={cn(SUPERFICIE, "shrink-0 overflow-hidden")}>
        {fluxo.ressalvas && <FaixaDeRessalvas key={rxx} texto={fluxo.ressalvas} />}
        {/* Pelo alto: o motivo de um bloqueio, abaixo dos botões, tiraria o seletor da linha deles. */}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-3 py-1.5 md:min-h-14 md:px-4">
          <div className="flex min-w-0 flex-1 basis-56 items-center gap-1.5">
            <Link
              href={tela.enderecoDaPasta}
              aria-label="Voltar para a pasta"
              title="Voltar para a pasta"
              className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "-ml-1 shrink-0 max-md:size-11")}
            >
              <ChevronLeft aria-hidden className="size-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <CodigoDocumento codigo={codigo} copiavel compacto />
                <span aria-hidden className="text-border max-md:hidden">
                  ·
                </span>
                <div className="shrink-0 max-md:hidden">
                  <FasesDaPrancha compacto fases={tela.fases} enderecoDasFases={tela.enderecoDasFases} />
                </div>
              </div>
              <h1
                tabIndex={-1}
                data-foco-reserva
                className="text-lg leading-snug font-bold outline-none md:truncate md:text-base md:leading-5"
              >
                <bdi className="wrap-anywhere">{titulo}</bdi>
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-start gap-x-2.5 gap-y-2 md:pt-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <TrocarRevisao
                rxx={rxx}
                versaoAnterior={versaoAnterior}
                revisoes={revisoes.map((revisao) => ({ ...revisao, endereco: naMesmaAba(revisao.endereco) }))}
              />
              <RevisionStatusBadge estado={estado} pendente={pedido === "PENDENTE"} />
              {pedido === "DEVOLVIDO" && <EtiquetaDeDevolvida />}
              {fluxo.ressalvas && <RessalvaAviso />}
              {vigencia && <VigenciaBadge vigencia={vigencia} atual={atual} />}
            </div>
            <span aria-hidden className="mt-2 hidden h-5 w-px bg-divider xl:block" />
            <div className="flex flex-wrap items-start gap-2">
              {pdf && <Baixar projetoId={projetoId} arquivos={arquivos} unificado compacto />}
              {/* Por último: o motivo de um bloqueio alarga a barra e afastaria o que viesse depois. */}
              <ActionBar
                acoes={acoesDoCabecalho}
                ocupada={decidir.ocupada}
                falha={decidir.falha}
                motivoSobOBotao
                compacto
                depois={controlesFinais}
              />
            </div>
          </div>
        </div>
        {versaoAnterior && (
          <p className="flex flex-wrap items-center gap-x-3 border-t border-divider bg-selected px-4 py-1.5 text-xs max-md:py-0.5">
            <span className="max-md:pt-2">
              Você está vendo a {versaoAnterior.nome} da {rxx}, que não é a atual.
            </span>
            <Link href={naMesmaAba(versaoAnterior.enderecoDaAtual)} prefetch={false} className={LINK_DO_AVISO}>
              Abrir a {versaoAnterior.atual}
            </Link>
          </p>
        )}
      </div>
      <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:flex-row">
        {pdf ? (
          <PranchaViewer
            key={pdf.id}
            pedirEndereco={() => pedirEndereco(projetoId, pdf.id)}
            baixar={<Baixar projetoId={projetoId} arquivos={[pdf]} />}
            cabecalhoTelaCheia={
              <>
                <CodigoDocumento codigo={codigo} />
                <span className="font-mono text-xs font-semibold">{rxx}</span>
                {fluxo.ressalvas && <RessalvaAviso />}
              </>
            }
            marcas={marcasNoPdf}
            marcaAtivaId={marcaAtivaId}
            aoSelecionarMarca={abrirApontamentoPeloPino}
            modoMarcarPonto={marcandoPonto}
            marcaProvisoria={pontoProvisorio}
            aoMarcarPonto={(ponto) => {
              setPontoProvisorio(ponto);
              if (criandoApontamento) setMarcandoPonto(false);
            }}
            aoCancelarMarcacao={cancelarMarcacao}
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
          <FasesDaPrancha fases={tela.fases} enderecoDasFases={tela.enderecoDasFases} />
        </Cartao>
        {decidir.dialogo}
        <aside
          aria-label={temApontamentos ? "Apontamentos, revisões e histórico" : "Revisões e histórico"}
          className={cn(
            SUPERFICIE,
            "shrink-0 p-(--lado) [--lado:--spacing(4)] md:[--lado:--spacing(5)] lg:max-h-full lg:w-90 lg:self-start lg:overflow-auto amplo:w-105",
            painelOculto && "lg:hidden",
          )}
        >
          <div className="grid gap-4 pb-4 empty:hidden">
            <SituacaoDoFluxo projetoId={projetoId} documentoId={tela.documentoId} fluxo={fluxo} />
            {decidir.formulario}
            <FormularioDoFluxo
              projetoId={projetoId}
              documentoId={tela.documentoId}
              fluxo={fluxo}
              aberta={aberta}
              aoFechar={fechar}
            />
            <OQueMudou texto={fluxo.oQueMudou} />
          </div>
          <Tabs
            hidden={comFormulario}
            value={aba}
            onValueChange={(nova: AbaDoDocumento) => {
              setCriandoApontamento(false);
              setMarcandoPonto(false);
              setPontoProvisorio(null);
              mudarAba(nova);
            }}
          >
            <TabsList aria-label="Sobre o documento">
              {tela.apontamentos !== undefined && (
                <TabsTrigger
                  value="apontamentos"
                  className="max-sm:px-2 max-sm:text-xs lg:max-amplo:px-2 lg:max-amplo:text-xs"
                >{`Apontamentos (${tela.apontamentos.length})`}</TabsTrigger>
              )}
              <TabsTrigger
                value="revisoes"
                className={
                  tela.apontamentos !== undefined
                    ? "max-sm:px-2 max-sm:text-xs lg:max-amplo:px-2 lg:max-amplo:text-xs"
                    : undefined
                }
              >
                Revisões ({revisoes.length})
              </TabsTrigger>
              <TabsTrigger
                value="historico"
                className={
                  tela.apontamentos !== undefined
                    ? "max-sm:px-2 max-sm:text-xs lg:max-amplo:px-2 lg:max-amplo:text-xs"
                    : undefined
                }
              >
                Histórico
              </TabsTrigger>
            </TabsList>
            {tela.apontamentos !== undefined && (
              <TabsContent value="apontamentos">
                <PainelDeApontamentos
                  projetoId={projetoId}
                  documentoId={tela.documentoId}
                  disciplinaId={tela.disciplinaId}
                  revisaoId={tela.revisaoId}
                  codigo={codigo}
                  rxx={rxx}
                  estadoDaRevisao={estado}
                  pdfArquivoId={pdf?.id ?? null}
                  apontamentos={tela.apontamentos}
                  podeCriarApontamento={tela.podeCriarApontamento}
                  selecionadoId={apontamentoId}
                  detalheInicial={tela.apontamentoInicial ?? null}
                  criando={criandoApontamento}
                  marcandoPonto={marcandoPonto}
                  pontoProvisorio={pontoProvisorio}
                  aoSelecionar={selecionarApontamento}
                  aoAbrirCriar={() => {
                    selecionarApontamento(null);
                    setPontoProvisorio(null);
                    setMarcandoPonto(false);
                    setCriandoApontamento(true);
                  }}
                  aoFecharCriar={() => setCriandoApontamento(false)}
                  aoIniciarMarcacao={iniciarMarcacao}
                  aoCancelarMarcacao={cancelarMarcacao}
                  aoLimparPontoProvisorio={limparPontoProvisorio}
                  aoDestacarPino={destacarPino}
                />
              </TabsContent>
            )}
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
