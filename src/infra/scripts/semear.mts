import { invalido } from "@/core/domain/erros";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import type { Contexto } from "@/core/use-cases/contexto";
import { convidarMembro } from "@/core/use-cases/convidar-membro";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { confirmarConta } from "@/core/use-cases/entrar-na-conta";
import { criarEquipe } from "@/core/use-cases/gerenciar-equipes";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { lerEmail } from "@/core/domain/usuario";
import { lerConfig } from "../config";
import { criarContainer } from "../container";
import { codigosEnviados } from "../local/mensagens";
import {
  ADMINISTRADOR_DE_TESTE,
  EQUIPES_DE_TESTE,
  PARTICIPANTES_DE_TESTE,
  PROJETO_DE_TESTE,
  SENHA_DE_TESTE,
  type UsuarioDeTeste,
} from "../local/usuarios-de-teste";
import { executarScript, requisicaoDeScript } from "./executar";

const agora = new Date();

/** Pelo mesmo caminho de quem se cadastra. Repetir só redefine a senha. */
async function prepararConta({ nome, email }: UsuarioDeTeste, pastaLocal: string): Promise<Contexto> {
  const { auth, unitOfWork } = await criarContainer(requisicaoDeScript());
  await auth.cadastrar({ nome, email: lerEmail(email) });
  const codigo = (await codigosEnviados(pastaLocal, email)).at(-1)!;
  const { identidade } = await confirmarConta({ auth, unitOfWork, agora }, { codigo, senha: SENHA_DE_TESTE });
  return { unitOfWork, identidade, agora };
}

async function prepararProjeto(administrador: Contexto): Promise<string> {
  const { projetos } = await listarMeusProjetos(administrador);
  const existente = projetos.find(({ projeto }) => projeto.codigo === PROJETO_DE_TESTE.codigo);
  if (existente) return existente.projeto.id;

  const coordenador = PARTICIPANTES_DE_TESTE.find(({ papel }) => papel === "COORDENADOR")!;
  const { projeto } = await criarProjeto(administrador, {
    ...PROJETO_DE_TESTE,
    emailDoCoordenador: coordenador.email,
    validadeDoConviteEmDias: 1,
  });
  return projeto.id;
}

async function prepararEquipesEMembros(administrador: Contexto, projetoId: string): Promise<void> {
  const { disciplinas, equipes, membros } = await listarPessoas(administrador, projetoId);
  const equipeId = new Map(equipes.map(({ equipe }) => [equipe.nome, equipe.id]));
  for (const { nome, disciplinas: codigos } of EQUIPES_DE_TESTE) {
    if (equipeId.has(nome)) continue;
    const escolhidas = disciplinas.filter(({ codigo }) => codigos.includes(codigo)).map(({ id }) => id);
    equipeId.set(nome, (await criarEquipe(administrador, { projetoId, nome, disciplinas: escolhidas })).id);
  }

  const jaMembros = membros.map(({ pessoa }) => String(pessoa.email));
  for (const { email, papel, equipe } of PARTICIPANTES_DE_TESTE) {
    if (jaMembros.includes(email)) continue;
    await convidarMembro(administrador, {
      projetoId,
      email,
      papel,
      equipeId: equipe && equipeId.get(equipe),
      validadeEmDias: 1,
    });
  }
}

await executarScript(async () => {
  const config = lerConfig(process.env);
  if (config.runtime !== "local") throw invalido("Os usuários de teste só existem no modo local.");

  const administrador = await prepararConta(ADMINISTRADOR_DE_TESTE, config.pastaLocal);
  await concederAdministrador(administrador, ADMINISTRADOR_DE_TESTE.email);
  for (const participante of PARTICIPANTES_DE_TESTE) await prepararConta(participante, config.pastaLocal);
  await prepararEquipesEMembros(administrador, await prepararProjeto(administrador));
  console.log("Usuários de teste prontos. Use o atalho em /entrar.");
});
