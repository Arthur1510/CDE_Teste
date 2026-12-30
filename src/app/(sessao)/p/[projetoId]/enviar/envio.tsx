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
import { cabem, resumir, type LinhaDoLote, type ResumoDoLote } from "./lote";
import { useLote } from "./use-lote";

const contar = (quantidade: number, um: string, varios: string) => `${quantidade} ${quantidade === 1 ? um : varios}`;
const contarArquivos = (quantidade: number) => contar(quantidade, "arquivo", "arquivos");

function descreverResumo({ conferindo, prontas, comProblema, emEnvio, comFalha, concluidas }: ResumoDoLote): string {
  const partes = [
    conferindo > 0 && `conferindo ${contarArquivos(conferindo)}`,
    prontas > 0 && contar(prontas, "pronto", "prontos"),
    comProblema > 0 && `${comProblema} com problema`,
    emEnvio > 0 && `${emEnvio} em envio`,
    comFalha > 0 && contar(comFalha, "não enviado", "não enviados"),
    concluidas > 0 && contar(concluidas, "enviado", "enviados"),
  ].filter((parte) => parte !== false);
  return partes.join(", ").replace(/^c/, "C");
}

/** Para leitores de tela. Durante a conferência e o envio, só o que pede uma ação: cada arquivo seria um aviso. */
function descreverParaAnuncio(resumo: ResumoDoLote): string {
  if (resumo.conferindo > 0) return "Conferindo os nomes.";
  if (resumo.emEnvio === 0) return descreverResumo(resumo);
  return resumo.comFalha > 0 ? `Enviando. ${contar(resumo.comFalha, "não enviado", "não enviados")}.` : "Enviando.";
}

function useAvisoDeSucesso(linhas: readonly LinhaDoLote[], emEnvio: number) {
  const avisadas = useRef(new Set<number>());
  useEffect(() => {
    if (emEnvio > 0) return;
    const novas = linhas.filter(({ id, etapa }) => etapa.nome === "CONCLUIDA" && !avisadas.current.has(id));
    if (novas.length === 0) return;
    for (const { id } of novas) avisadas.current.add(id);
    toast.success(contar(novas.length, "arquivo enviado", "arquivos enviados"));
  }, [linhas, emEnvio]);
}

/** Mais junto que nas outras tabelas: com vários campos a corrigir, todos precisam caber à esquerda da situação. */
const CAMPO = "md:px-2";

const EM_UMA_FRASE = new Intl.ListFormat("pt-BR", { type: "disjunction" });

export function Envio({ projetoId, preparo }: { projetoId: string; preparo: PreparoDoEnvio }) {
  const { lote, despachar, acrescentar } = useLote(projetoId, preparo.subpasta?.id);
  const { linhas } = lote;
  const resumo = useMemo(() => resumir(lote), [lote]);
  const [excesso, setExcesso] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  /** O botão acionado some junto com o que havia a enviar, e o foco se perderia com ele. */
  const focarResumo = () => titulo.current?.focus();
  useAvisoDeSucesso(linhas, resumo.emEnvio);
  useAvisoAoSair(resumo.emEnvio > 0 ? "Há arquivos em envio. Se você sair, os que faltam não serão enviados. Sair?" : null);

  const { campos, formatos, tamanhoMaximo } = preparo;
  const colunas = useMemo((): Coluna<LinhaDoLote>[] => {
    const daLinha = (linha: LinhaDoLote, posicao: number): PropriedadesDaCelula => ({ linha, numero: posicao + 1, despachar });
    const descricao = campos.find(({ chave }) => chave === "DESCRICAO") ?? null;
    return [
      { chave: "arquivo", titulo: "Arquivo", celula: (linha, posicao) => <CelulaDoArquivo linha={linha} numero={posicao + 1} /> },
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
        celula: (linha, posicao) => <CelulaDoTitulo descricao={descricao} {...daLinha(linha, posicao)} />,
      },
      {
        chave: "situacao",
        titulo: "Situação",
        fixaADireita: "md:right-24",
        className: "md:pr-1",
        celula: (linha, posicao) => <CelulaDaSituacao {...daLinha(linha, posicao)} />,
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
  }, [campos, despachar]);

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
          {(resumo.concluidas > 0 || linhas.length > resumo.emEnvio) && (
            <Button
              variant="ghost"
              onClick={() => {
                focarAreaDeSoltar();
                setExcesso(null);
                despachar({ tipo: "LIMPADAS" });
              }}
              className="px-2 text-primary max-md:-ml-2 max-md:h-11"
            >
              {resumo.concluidas > 0 ? "Limpar enviados" : "Limpar"}
            </Button>
          )}
          <div className="ml-auto flex flex-wrap gap-x-4 gap-y-2 empty:hidden max-md:w-full">
            {comFalha.length > 1 && (
              <Button
                variant="outline"
                onClick={() => {
                  focarResumo();
                  comFalha.forEach(({ id }) => despachar({ tipo: "TENTADA_DE_NOVO", id }));
                }}
                className="max-md:h-11"
              >
                Tentar os {comFalha.length} de novo
              </Button>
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
        <div className={`${SUPERFICIE} max-h-full md:scroll-pt-14 md:scroll-pr-76 md:overflow-auto`}>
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
