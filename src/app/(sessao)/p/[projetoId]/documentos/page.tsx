import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { DataTableCarregando, DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { ErroDeDominio } from "@/core/domain/erros";
import { abrirDocumento, type DocumentoDaPessoa } from "@/core/use-cases/abrir-documento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { listarDocumentos, type ParametrosDaLista } from "@/core/use-cases/listar-documentos";
import { carregarPagina, type Sessao } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { AO_LADO_DA_LISTA, Documentos } from "./documentos";
import { consultaDe } from "./endereco";
import { montarTela } from "./tela";

type Propriedades = PageProps<"/p/[projetoId]/documentos">;

const caminhoDaTela = (projetoId: string, consulta: string) =>
  `/p/${projetoId}/documentos${consulta && `?${consulta}`}`;

const abrirTela = cache((projetoId: string, consulta: string) =>
  carregarPagina(caminhoDaTela(projetoId, consulta), (sessao) => abrirProjeto(sessao, { projetoId, tela: "DOCUMENTOS" })),
);

export async function generateMetadata({ params, searchParams }: Propriedades): Promise<Metadata> {
  await abrirTela((await params).projetoId, consultaDe(await searchParams));
  return { title: "Documentos · CDE" };
}

/** No inspetor, o que não existe não derruba a lista: a tela é a mesma para o oculto e para o inexistente. */
async function abrirSeExistir(
  sessao: Sessao,
  dados: { projetoId: string; documentoId: string },
): Promise<DocumentoDaPessoa | null> {
  try {
    return await abrirDocumento(sessao, dados);
  } catch (erro) {
    if (erro instanceof ErroDeDominio && erro.codigo === "NAO_ENCONTRADO") return null;
    throw erro;
  }
}

const primeiro = (valor: ParametrosDaLista[string]): string => [valor ?? []].flat()[0] ?? "";

async function Conteudo({
  projetoId,
  parametros,
  organizaEquipes,
}: {
  projetoId: string;
  parametros: ParametrosDaLista;
  organizaEquipes: boolean;
}) {
  const documentoId = primeiro(parametros.doc);
  const tela = await carregarPagina(caminhoDaTela(projetoId, consultaDe(parametros)), async (sessao) => {
    const listados = await listarDocumentos(sessao, { projetoId, parametros });
    const aberto = documentoId ? await abrirSeExistir(sessao, { projetoId, documentoId }) : null;
    return montarTela({ projetoId, listados, pedido: documentoId ? { documentoId, aberto } : null });
  });
  return (
    <Documentos
      projetoId={projetoId}
      tela={tela}
      enderecoDasEquipes={organizaEquipes ? `/p/${projetoId}/configuracoes/equipes` : null}
    />
  );
}

const Carregando = () => (
  <div className="@container/tela flex min-h-0 flex-1 flex-col">
    <ListaComPainel
      titulo={<TituloDaPagina>Documentos</TituloDaPagina>}
      lateral={<div aria-hidden className={AO_LADO_DA_LISTA} />}
    >
      <DataTableCarregando colunas={["Código", "Título", "Revisão", "Estado", "Data"]} />
    </ListaComPainel>
  </div>
);

export default async function PaginaDeDocumentos({ params, searchParams }: Propriedades) {
  const { projetoId } = await params;
  const parametros = await searchParams;
  const aberto = await abrirTela(projetoId, consultaDe(parametros));
  return (
    <MolduraDoProjeto
      aberto={aberto}
      tela="DOCUMENTOS"
      busca={{
        texto: primeiro(parametros.q),
        // A busca continua na pasta aberta e na mesma ordem.
        manter: Object.fromEntries(
          ["estado", "disciplina", "fase", "pasta", "ordem", "sentido"].map((nome) => [nome, primeiro(parametros[nome])]),
        ),
      }}
    >
      <DataTableComFalha>
        <Suspense fallback={<Carregando />}>
          <Conteudo
            projetoId={projetoId}
            parametros={parametros}
            organizaEquipes={aberto.allowedActions.criarEquipe.permitida}
          />
        </Suspense>
      </DataTableComFalha>
    </MolduraDoProjeto>
  );
}
