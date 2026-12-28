import { listarPessoas, type ProjetoAberto } from "@/core/use-cases/abrir-projeto";
import { carregarPagina } from "../../../../../_servidor/sessao";
import { ListaDaAba } from "../lista-da-aba";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { Equipes } from "./equipes";

export const generateMetadata = tituloDaAba("EQUIPES");

async function Lista({ aberto: { projeto, abas, allowedActions } }: { aberto: ProjetoAberto }) {
  const { equipes, disciplinas, membros } = await carregarPagina(caminhoDaAba(projeto.id, "EQUIPES"), (sessao) =>
    listarPessoas(sessao, projeto.id),
  );
  const nomeDaEquipe = new Map(equipes.map(({ equipe }) => [equipe.id, equipe.nome]));
  return (
    <Equipes
      projetoId={projeto.id}
      criar={allowedActions.criarEquipe}
      cadastroDeDisciplinas={abas.includes("DISCIPLINAS") ? caminhoDaAba(projeto.id, "DISCIPLINAS") : undefined}
      disciplinas={disciplinas.map(({ id, codigo, nome, equipeId }) => ({
        id,
        codigo,
        nome,
        equipe: equipeId === null ? null : { id: equipeId, nome: nomeDaEquipe.get(equipeId) ?? "" },
      }))}
      equipes={equipes.map(({ equipe, convitesPendentes, allowedActions: acoes }) => ({
        id: equipe.id,
        nome: equipe.nome,
        membros: membros.filter(({ membro }) => membro.equipeId === equipe.id).map(({ pessoa }) => pessoa.nome),
        convitesPendentes,
        acoes,
      }))}
    />
  );
}

export default async function PaginaDeEquipes({ params }: PageProps<"/p/[projetoId]/configuracoes/equipes">) {
  const aberto = await abrirAba((await params).projetoId, "EQUIPES");
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="EQUIPES">
      <ListaDaAba colunas={["Equipe", "Disciplinas", "Membros"]}>
        <Lista aberto={aberto} />
      </ListaDaAba>
    </TelaDeConfiguracoes>
  );
}
