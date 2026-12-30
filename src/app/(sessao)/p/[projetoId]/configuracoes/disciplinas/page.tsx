import { LIMITE_POR_CADASTRO, SUGESTOES_DE_DISCIPLINAS } from "@/core/domain/disciplina";
import type { ProjetoAberto } from "@/core/use-cases/abrir-projeto";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { carregarPagina } from "../../../../../_servidor/sessao";
import { ListaDaAba } from "../lista-da-aba";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { Disciplinas } from "./disciplinas";

export const generateMetadata = tituloDaAba("DISCIPLINAS");

async function Lista({ aberto: { projeto } }: { aberto: ProjetoAberto }) {
  const { disciplinas, equipes, allowedActions } = await carregarPagina(
    caminhoDaAba(projeto.id, "DISCIPLINAS"),
    (sessao) => consultarConfiguracoes(sessao, projeto.id),
  );
  return (
    <Disciplinas
      projetoId={projeto.id}
      cadastrar={allowedActions.cadastrarDisciplinas}
      limite={LIMITE_POR_CADASTRO}
      sugestoes={SUGESTOES_DE_DISCIPLINAS}
      equipes={equipes.map(({ id, nome }) => ({ id, nome }))}
      disciplinas={disciplinas.map(({ disciplina: { id, codigo, nome }, equipe, travaDoCodigo, allowedActions: acoes }) => ({
        id,
        codigo,
        nome,
        equipe: equipe && { id: equipe.id, nome: equipe.nome },
        travaDoCodigo,
        acoes,
      }))}
    />
  );
}

export default async function PaginaDeDisciplinas({ params }: PageProps<"/p/[projetoId]/configuracoes/disciplinas">) {
  const aberto = await abrirAba((await params).projetoId, "DISCIPLINAS");
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="DISCIPLINAS">
      <ListaDaAba colunas={["Disciplina", "Código", "Equipe"]}>
        <Lista aberto={aberto} />
      </ListaDaAba>
    </TelaDeConfiguracoes>
  );
}
