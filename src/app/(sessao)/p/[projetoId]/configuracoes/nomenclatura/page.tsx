import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { carregarPagina } from "../../../../../_servidor/sessao";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { Nomenclatura } from "./nomenclatura";

export const generateMetadata = tituloDaAba("NOMENCLATURA");

export default async function PaginaDeNomenclatura({ params }: PageProps<"/p/[projetoId]/configuracoes/nomenclatura">) {
  const aberto = await abrirAba((await params).projetoId, "NOMENCLATURA");
  const { projeto } = aberto;
  const { padrao, disciplinas, allowedActions } = await carregarPagina(
    caminhoDaAba(projeto.id, "NOMENCLATURA"),
    (sessao) => consultarConfiguracoes(sessao, projeto.id),
  );
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="NOMENCLATURA">
      <Nomenclatura
        projetoId={projeto.id}
        definir={allowedActions.definirPadrao}
        versao={padrao.versao}
        definicao={padrao.definicao}
        codigosDoExemplo={{ obra: projeto.codigo, disciplina: disciplinas[0]?.disciplina.codigo ?? "ARQ" }}
      />
    </TelaDeConfiguracoes>
  );
}
