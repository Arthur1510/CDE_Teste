import { formatarDataHora } from "@/components/lib/data-hora";
import { descreverPapel, OPCOES_DE_PAPEL } from "@/core/domain/membro";
import { listarPessoas, type ProjetoAberto } from "@/core/use-cases/abrir-projeto";
import { carregarPagina } from "../../../../../_servidor/sessao";
import { ListaDaAba } from "../lista-da-aba";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { Membros } from "./membros";

export const generateMetadata = tituloDaAba("MEMBROS");

async function Lista({ aberto: { projeto, pessoa: eu, allowedActions } }: { aberto: ProjetoAberto }) {
  const { membros, convites, equipes } = await carregarPagina(caminhoDaAba(projeto.id, "MEMBROS"), (sessao) =>
    listarPessoas(sessao, projeto.id),
  );
  const nomeDaEquipe = new Map(equipes.map(({ equipe }) => [equipe.id, equipe.nome]));
  const nomeDe = (equipeId: string | null) => (equipeId && nomeDaEquipe.get(equipeId)) || null;

  return (
    <Membros
      projetoId={projeto.id}
      convidar={allowedActions.convidar}
      papeis={OPCOES_DE_PAPEL}
      equipes={equipes.map(({ equipe: { id, nome } }) => ({ id, nome }))}
      membros={membros.map(({ membro, pessoa, papel, allowedActions: acoes }) => ({
        tipo: "MEMBRO",
        id: membro.id,
        titulo: pessoa.nome,
        email: pessoa.email,
        funcao: { papel: papel.valor, equipeId: membro.equipeId },
        papel: papel.nome,
        equipe: nomeDe(membro.equipeId),
        ehVoce: pessoa.email === eu.email,
        acoes,
      }))}
      convites={convites.map(({ id, email, situacao, validoAte, papel, equipeId, allowedActions: acoes }) => ({
        tipo: "CONVITE",
        id,
        titulo: email,
        papel: descreverPapel(papel).nome,
        equipe: nomeDe(equipeId),
        vencido: situacao === "VENCIDO",
        validoAte: formatarDataHora(validoAte),
        acoes,
      }))}
    />
  );
}

export default async function PaginaDeMembros({ params }: PageProps<"/p/[projetoId]/configuracoes/membros">) {
  const aberto = await abrirAba((await params).projetoId, "MEMBROS");
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="MEMBROS">
      <ListaDaAba colunas={["Pessoa", "Papel", "Equipe"]}>
        <Lista aberto={aberto} />
      </ListaDaAba>
    </TelaDeConfiguracoes>
  );
}
