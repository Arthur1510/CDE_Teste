import { cn } from "cn";
import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { SUPERFICIE } from "@/components/domain/Cartao";
import { AbasCarregando } from "@/components/domain/Abas";
import { DataTableCarregando, DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { Skeleton } from "@/components/ui/skeleton";
import { ErroDeDominio } from "@/core/domain/erros";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { listarFila } from "@/core/use-cases/listar-fila";
import { leitorDe, type ParametrosDaUrl } from "@/core/use-cases/parametros-da-url";
import { prepararDecisao } from "@/core/use-cases/preparar-decisao";
import { carregarPagina, type Sessao } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { consultaDe } from "../documentos/endereco";
import { Aprovacoes } from "./aprovacoes";
import { COLUNA_DE_QUANDO, COLUNA_DO_DOCUMENTO, LARGURA_DA_MESA } from "./largura";
import { montarTela } from "./tela";

type Propriedades = PageProps<"/p/[projetoId]/aprovacoes">;

const caminhoDaTela = (projetoId: string, consulta: string) =>
  `/p/${projetoId}/aprovacoes${consulta && `?${consulta}`}`;

/** Fora do `Suspense`: para quem não coordena, a tela não existe, e a resposta é 404. */
const abrirTela = cache((projetoId: string, consulta: string) =>
  carregarPagina(caminhoDaTela(projetoId, consulta), (sessao) => abrirProjeto(sessao, { projetoId, tela: "APROVACOES" })),
);

export async function generateMetadata({ params, searchParams }: Propriedades): Promise<Metadata> {
  await abrirTela((await params).projetoId, consultaDe(await searchParams));
  return { title: "Aprovações · CDE" };
}

/** O que não existe e o que já foi decidido são a mesma mesa: não há o que decidir ali. */
async function preparar(sessao: Sessao, projetoId: string, revisaoId: string) {
  try {
    return await prepararDecisao(sessao, { projetoId, revisaoId });
  } catch (erro) {
    if (erro instanceof ErroDeDominio && erro.codigo === "NAO_ENCONTRADO") return null;
    throw erro;
  }
}

async function Conteudo({ projetoId, parametros }: { projetoId: string; parametros: ParametrosDaUrl }) {
  const tela = await carregarPagina(caminhoDaTela(projetoId, consultaDe(parametros)), async (sessao) => {
    const item = leitorDe(parametros)("item") ?? null;
    const fila = await listarFila(sessao, { projetoId, parametros });
    const preparada = item === null ? null : await preparar(sessao, projetoId, item);
    return montarTela({ projetoId, fila, item, preparada, agora: sessao.agora });
  });
  return <Aprovacoes projetoId={projetoId} tela={tela} />;
}

const titulo = <TituloDaPagina>Aprovações</TituloDaPagina>;

/** Com as medidas da lista que vem: ao chegar, nada muda de lugar. */
const Carregando = ({ aba, comItem }: { aba?: string; comItem: boolean }) => (
  <ListaComPainel
    titulo={titulo}
    acoes={<Skeleton className="h-11 w-48 md:h-10" />}
    topo={<AbasCarregando quantas={2} />}
    painelNoLugarDaLista={comItem}
    rodape={<div className="min-h-12 border-t border-divider" />}
    painel={
      <div aria-hidden className={cn(SUPERFICIE, LARGURA_DA_MESA, !comItem && "max-lg:hidden")}>
        {comItem ? (
          <div className="grid gap-3 p-5">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-60 rounded-xl" />
          </div>
        ) : (
          <div className="px-4 py-12">
            <Skeleton className="mx-auto h-5 w-2/3" />
          </div>
        )}
      </div>
    }
  >
    <DataTableCarregando
      colunas={[
        { titulo: "Documento", className: COLUNA_DO_DOCUMENTO },
        { titulo: aba === "publicar" ? "Compartilhada" : "Pedido", className: COLUNA_DE_QUANDO, aDireita: true },
      ]}
      comCaixas
      alturaDaLinha={aba === "publicar" ? "h-22.5 md:h-13.75" : "h-27.5 md:h-18.25"}
    />
  </ListaComPainel>
);

export default async function PaginaDeAprovacoes({ params, searchParams }: Propriedades) {
  const { projetoId } = await params;
  const parametros = await searchParams;
  const ler = leitorDe(parametros);
  const aberto = await abrirTela(projetoId, consultaDe(parametros));
  return (
    <MolduraDoProjeto aberto={aberto} tela="APROVACOES">
      <DataTableComFalha titulo={titulo}>
        <Suspense fallback={<Carregando aba={ler("aba")} comItem={ler("item") !== undefined} />}>
          <Conteudo projetoId={projetoId} parametros={parametros} />
        </Suspense>
      </DataTableComFalha>
    </MolduraDoProjeto>
  );
}
