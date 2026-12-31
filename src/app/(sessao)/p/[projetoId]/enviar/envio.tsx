"use client";

import { Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Cartao, SUPERFICIE } from "@/components/domain/Cartao";
import { DataTable, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { FileDropzone } from "@/components/domain/FileDropzone";
import { useAvisoAoSair } from "@/components/hooks/use-aviso-ao-sair";
import { formatarTamanho } from "@/components/lib/texto-exibido";
import { Button } from "@/components/ui/button";
import { LIMITE_DO_LOTE } from "@/core/domain/envio";
import type { PreparoDoEnvio } from "@/core/use-cases/preparar-envio";
import {
  CelulaDaSituacao,
  CelulaDeRemover,
  CelulaDoArquivo,
  CelulaDoCampo,
  CelulaDoTitulo,
  focarAreaDeSoltar,
  type PropriedadesDaCelula,
} from "./celulas";
import {
  cabem,
  pedidoDaLinha,
  podeLimpar,
  podeTrocarOpcao,
  resumir,
  resumirPedidos,
  type LinhaDoLote,
  type ResumoDoLote,
} from "./lote";
import { useLote } from "./use-lote";

const contar = (quantidade: number, um: string, varios: string) => `${quantidade} ${quantidade === 1 ? um : varios}`;
const contarArquivos = (quantidade: number) => contar(quantidade, "arquivo", "arquivos");
const contarPedidosFeitos = (quantidade: number) =>
  contar(quantidade, "pedido de aprovação feito", "pedidos de aprovação feitos");

interface Resumo extends ResumoDoLote {
  readonly pedidos: ReturnType<typeof resumirPedidos>;
}

function descreverResumo({ conferindo, prontas, comProblema, emEnvio, comFalha, concluidas, pedidos }: Resumo): string {
  const partes = [
    conferindo > 0 && `conferindo ${contarArquivos(conferindo)}`,
    prontas > 0 && contar(prontas, "pronto", "prontos"),
    comProblema > 0 && `${comProblema} com problema`,
    emEnvio > 0 && `${emEnvio} em envio`,
    comFalha > 0 && contar(comFalha, "não enviado", "não enviados"),
    concluidas > 0 && contar(concluidas, "enviado", "enviados"),
    pedidos.porSair > 0 && contar(pedidos.porSair, "pedido a fazer", "pedidos a fazer"),
    pedidos.comFalha > 0 && contar(pedidos.comFalha, "pedido não feito", "pedidos não feitos"),
  ].filter((parte) => parte !== false);
  return partes.join(", ").replace(/^c/, "C");
}

/** Para leitores de tela. Durante a conferência e o envio, só o que pede uma ação: cada arquivo seria um aviso. */
function descreverParaAnuncio(resumo: Resumo): string {
  if (resumo.conferindo > 0) return "Conferindo os nomes.";
  const { feitos } = resumo.pedidos;
  if (resumo.emEnvio === 0) return `${descreverResumo(resumo)}${feitos > 0 ? `, ${contarPedidosFeitos(feitos)}` : ""}`;
  return resumo.comFalha > 0 ? `Enviando. ${contar(resumo.comFalha, "não enviado", "não enviados")}.` : "Enviando.";
}

/** Um aviso só, quando nada mais está a caminho. */
function useAvisoDeSucesso(
  itens: readonly { readonly id: number; readonly etapa: { readonly nome: string } }[],
  concluido: string,
  aCaminho: boolean,
  descrever: (quantidade: number) => string,
) {
  const avisados = useRef(new Set<number>());
  useEffect(() => {
    if (aCaminho) return;
    const novos = itens.filter(({ id, etapa }) => etapa.nome === concluido && !avisados.current.has(id));
    if (novos.length === 0) return;
    for (const { id } of novos) avisados.current.add(id);
    toast.success(descrever(novos.length));
  }, [itens, concluido, aCaminho, descrever]);
}

const contarEnviados = (quantidade: number) => contar(quantidade, "arquivo enviado", "arquivos enviados");

function avisoAoSair({ emEnvio, pedidos }: Resumo, pedirAprovacao: boolean): string | null {
  if (emEnvio > 0) {
    const semPedido = pedirAprovacao ? ", e a aprovação dos recebidos pode não ser pedida" : "";
    return `Há arquivos em envio. Se você sair, os que faltam não serão enviados${semPedido}. Sair?`;
  }
  return pedidos.porSair + pedidos.comFalha > 0
    ? "Há pedidos de aprovação por fazer. Se você sair, os arquivos recebidos ficam em WIP, sem pedido. Sair?"
    : null;
}

/** Mais junto que nas outras tabelas: com vários campos a corrigir, todos precisam caber à esquerda da situação. */
const CAMPO = "md:px-1.5 2xl:px-2";

const EM_UMA_FRASE = new Intl.ListFormat("pt-BR", { type: "disjunction" });

export function Envio({ projetoId, preparo }: { projetoId: string; preparo: PreparoDoEnvio }) {
  const { lote, despachar, acrescentar } = useLote(projetoId, preparo.subpasta?.id);
  const { linhas, pedirAprovacao, pedidosDeAprovacao } = lote;
  const resumo = useMemo(() => ({ ...resumir(lote), pedidos: resumirPedidos(lote) }), [lote]);
  const [excesso, setExcesso] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  /** O botão acionado some junto com o que havia a enviar, e o foco se perderia com ele. */
  const focarResumo = () => titulo.current?.focus();
  const enviando = resumo.emEnvio > 0;
  useAvisoDeSucesso(linhas, "CONCLUIDA", enviando, contarEnviados);
  const pedindo = pedidosDeAprovacao.some(({ etapa }) => etapa.nome === "PEDINDO");
  useAvisoDeSucesso(pedidosDeAprovacao, "FEITO", enviando || pedindo, contarPedidosFeitos);
  useAvisoAoSair(avisoAoSair(resumo, pedirAprovacao));

  const { campos, formatos, tamanhoMaximo } = preparo;
  const colunas = useMemo((): Coluna<LinhaDoLote>[] => {
    const daLinha = (linha: LinhaDoLote, posicao: number): PropriedadesDaCelula => ({ linha, numero: posicao + 1, despachar });
    const descricao = campos.find(({ chave }) => chave === "DESCRICAO") ?? null;
    return [
      {
        chave: "arquivo",
        titulo: "Arquivo",
        className: "md:pr-2 md:pl-3",
        celula: (linha, posicao) => <CelulaDoArquivo linha={linha} numero={posicao + 1} />,
      },
      ...campos
        .filter((campo) => campo !== descricao)
        .map((campo) => ({
          chave: `campo ${campo.chave}`,
          titulo: campo.nome,
          className: CAMPO,
          celula: (linha: LinhaDoLote, posicao: number) => <CelulaDoCampo campo={campo} {...daLinha(linha, posicao)} />,
        })),
      {
        chave: "titulo",
        titulo: "Título",
        className: CAMPO,
        celula: (linha, posicao) => (
          <CelulaDoTitulo descricao={descricao} vaiNoPedido={pedirAprovacao} {...daLinha(linha, posicao)} />
        ),
      },
      {
        chave: "situacao",
        titulo: "Situação",
        fixaADireita: "md:right-24",
        className: "md:pr-1 md:pl-3",
        celula: (linha, posicao) => (
          <CelulaDaSituacao pedido={pedidoDaLinha({ pedidosDeAprovacao }, linha.id)} {...daLinha(linha, posicao)} />
        ),
      },
      {
        chave: "remover",
        titulo: "Remover",
        tituloOculto: true,
        fixaADireita: "md:right-0",
        className: "md:w-px md:pl-0",
        celula: (linha, posicao) => <CelulaDeRemover {...daLinha(linha, posicao)} />,
      },
    ];
  }, [campos, despachar, pedirAprovacao, pedidosDeAprovacao]);

  function receber(novos: readonly File[]) {
    if (cabem(lote, novos.length)) {
      setExcesso(null);
      return acrescentar(novos);
    }
    const daVez = `A lista aceita até ${LIMITE_DO_LOTE} arquivos de cada vez`;
    setExcesso(
      linhas.length === 0
        ? `${daVez}, e você escolheu ${novos.length}. Nenhum foi acrescentado.`
        : `${daVez}. Ela já tem ${linhas.length}, e os ${novos.length} escolhidos não cabem. Nenhum foi acrescentado.`,
    );
  }

  const comFalha = linhas.filter(({ etapa }) => etapa.nome === "COM_FALHA");
  const pedidosComFalha = pedidosDeAprovacao.filter(({ etapa }) => etapa.nome === "COM_FALHA");
  const aRepetir = comFalha.length + pedidosComFalha.length;
  const limpeza = podeLimpar(lote);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-4 pb-4 md:px-6 md:pb-6">
      <Cartao className="shrink-0">
        <FileDropzone
          ajuda={`${EM_UMA_FRASE.format(formatos.map(({ valor }) => valor))}, até ${formatarTamanho(tamanhoMaximo)} cada`}
          extensoes={formatos.map(({ extensao }) => extensao)}
          aoReceber={receber}
        />
        {excesso && (
          <p role="alert" className="mt-3 rounded-lg bg-validation-error-bg px-3 py-2 text-validation-error-fg">
            {excesso}
          </p>
        )}
      </Cartao>
      <p role="status" className="sr-only">
        {linhas.length > 0 && descreverParaAnuncio(resumo)}
      </p>
      {linhas.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 md:min-h-10">
          <h2 ref={titulo} tabIndex={-1} className="text-base font-bold tabular-nums outline-none">{descreverResumo(resumo)}</h2>
          {/* Longe do botão de enviar, que some ao ser acionado: em um clique duplo, o segundo cairia aqui. */}
          {limpeza && (
            <Button
              variant="ghost"
              onClick={() => {
                focarAreaDeSoltar();
                setExcesso(null);
                despachar({ tipo: "LIMPADAS" });
              }}
              className="px-2 text-primary max-md:-ml-2 max-md:h-11"
            >
              {limpeza === "ENVIADOS" ? "Limpar enviados" : "Limpar"}
            </Button>
          )}
          <div className="ml-auto flex flex-wrap gap-x-4 gap-y-2 empty:hidden max-md:w-full">
            {aRepetir > 1 && (
              <Button
                variant="outline"
                onClick={() => {
                  focarResumo();
                  comFalha.forEach(({ id }) => despachar({ tipo: "TENTADA_DE_NOVO", id }));
                  pedidosComFalha.forEach(({ id }) => despachar({ tipo: "PEDIDO_TENTADO_DE_NOVO", id }));
                }}
                className="max-md:h-11"
              >
                Tentar os {aRepetir} de novo
              </Button>
            )}
            {resumo.concluidas < linhas.length && (
              <label className="flex min-h-11 items-center gap-2 has-disabled:text-muted-foreground md:min-h-10">
                <input
                  type="checkbox"
                  checked={pedirAprovacao}
                  disabled={!podeTrocarOpcao(lote)}
                  onChange={({ target }) => despachar({ tipo: "OPCAO_ESCOLHIDA", pedirAprovacao: target.checked })}
                  className="size-4.5 shrink-0 accent-primary"
                />
                Pedir aprovação
              </label>
            )}
            {resumo.prontas > 0 && (
              <Button
                onClick={() => {
                  focarResumo();
                  despachar({ tipo: "ENVIO_PEDIDO" });
                }}
                className="max-md:h-11 max-md:w-full"
              >
                <Upload aria-hidden />
                Enviar {contarArquivos(resumo.prontas)}
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="shrink-0 md:min-h-80 md:flex-1">
        <div className={`${SUPERFICIE} max-h-full md:scroll-pt-14 md:scroll-pr-76 md:overflow-auto amplo:scroll-pr-96 2xl:scroll-pr-128`}>
          <DataTable
            rotulo="Arquivos a enviar"
            colunas={colunas}
            itens={linhas}
            chave={({ id }) => String(id)}
            vazio={
              <EstadoVazio titulo="Nenhum arquivo na lista">
                Os nomes são conferidos aqui, antes do envio. O que estiver errado você corrige na própria lista, sem renomear
                no computador.
              </EstadoVazio>
            }
          />
        </div>
      </div>
      {resumo.comProblema > 0 && (
        <p className="shrink-0 text-xs text-muted-foreground">
          {resumo.prontas > 0 && "Os prontos podem seguir agora. "}
          Corrija {resumo.prontas > 0 ? "os demais" : "os nomes"} aqui mesmo, sem renomear no computador.
        </p>
      )}
    </div>
  );
}
