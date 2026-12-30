import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { carregarPagina } from "../../../../../_servidor/sessao";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { Pastas } from "./pastas";

export const generateMetadata = tituloDaAba("PASTAS");

export default async function PaginaDePastas({ params }: PageProps<"/p/[projetoId]/configuracoes/pastas">) {
  const aberto = await abrirAba((await params).projetoId, "PASTAS");
  const { projeto } = aberto;
  const { estrutura, travaDasFases, disciplinas, allowedActions } = await carregarPagina(
    caminhoDaAba(projeto.id, "PASTAS"),
    (sessao) => consultarConfiguracoes(sessao, projeto.id),
  );
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="PASTAS">
      <Pastas
        projetoId={projeto.id}
        definir={allowedActions.definirEstrutura}
        estrutura={estrutura}
        trava={travaDasFases}
        disciplinas={disciplinas.map(({ disciplina: { id, codigo, nome } }) => ({ id, codigo, nome }))}
        abaDisciplinas={caminhoDaAba(projeto.id, "DISCIPLINAS")}
      />
    </TelaDeConfiguracoes>
  );
}
