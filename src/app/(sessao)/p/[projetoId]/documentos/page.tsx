import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { DataTableCarregando, DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { ErroDeDominio, type CodigoDeErro } from "@/core/domain/erros";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { consultarAcesso } from "@/core/use-cases/acesso-a-pasta";
import { listarDocumentos, type ParametrosDaLista } from "@/core/use-cases/listar-documentos";
import { carregarPagina } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { AO_LADO_DA_LISTA, Documentos } from "./documentos";
import { prepararDecisoes } from "./decisoes";
import { consultaDe } from "./endereco";
import { lugarDoAcesso, montarTela } from "./tela";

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

/** Em um painel, estes erros não derrubam a lista: a tela é a mesma para o oculto e para o inexistente. */
async function nuloSe<T>(codigos: readonly CodigoDeErro[], consulta: Promise<T>): Promise<T | null> {
  try {
    return await consulta;
  } catch (erro) {
    if (erro instanceof ErroDeDominio && codigos.includes(erro.codigo)) return null;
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
  const painel = primeiro(parametros.painel);
  const tela = await carregarPagina(caminhoDaTela(projetoId, consultaDe(parametros)), async (sessao) => {
    const listados = await listarDocumentos(sessao, { projetoId, parametros });
    const aberto = documentoId
      ? await nuloSe(["NAO_ENCONTRADO"], abrirDocumento(sessao, { projetoId, documentoId }))
      : null;
    const preparadas = aberto ? await prepararDecisoes(sessao, projetoId, aberto) : [];
    const lugar = painel === "acesso" && !documentoId ? lugarDoAcesso(listados) : null;
    // Entre a lista e esta consulta, outra pessoa pode ter excluído a pasta ou mudado o papel de quem pede.
    const acesso =
      lugar && (await nuloSe(["NAO_ENCONTRADO", "INVALIDO", "NEGADO"], consultarAcesso(sessao, { projetoId, ...lugar })));
    return montarTela({ projetoId, listados, pedido: documentoId ? { documentoId, aberto, preparadas } : null, painel, acesso });
  });
  return (
    <Documentos
      projetoId={projetoId}
      tela={tela}
      enderecoDasEquipes={organizaEquipes ? `/p/${projetoId}/configuracoes/equipes` : null}
    />
  );
}

const titulo = <TituloDaPagina>Documentos</TituloDaPagina>;

const Carregando = () => (
  <div className="@container/tela flex min-h-0 flex-1 flex-col">
    <ListaComPainel
      titulo={titulo}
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
        // A busca continua na pasta aberta, com o mesmo filtro e na mesma ordem.
        manter: Object.fromEntries(
          ["estado", "disciplina", "fase", "pasta", "pedido", "ordem", "sentido"].map((nome) => [
            nome,
            primeiro(parametros[nome]),
          ]),
        ),
      }}
    >
      <DataTableComFalha titulo={titulo}>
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
