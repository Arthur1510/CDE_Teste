import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { cancelarConvite, convidarMembro } from "@/core/use-cases/convidar-membro";
import { criarContaPorConvite, entrarNaConta } from "@/core/use-cases/entrar-na-conta";
import { criarContainer, encerrarContainer } from "@/infra/container";
import { ADMINISTRADOR_DE_TESTE, SENHA_DE_TESTE } from "@/infra/local/usuarios-de-teste";
import { requisicaoDeScript } from "@/infra/scripts/executar";

/**
 * Cada execução da suíte parte dos mesmos dados, preparados antes de o servidor abrir o banco: só um processo
 * o abre por vez. Os links dos convites ficam em um arquivo, porque depois só existe o hash deles.
 */
const pasta = process.env.APP_LOCAL_DIR!;
if (!pasta.endsWith("e2e")) throw new Error("A pasta de dados da suíte E2E precisa ser só dela.");
await rm(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
await import("../../../src/infra/scripts/semear.mjs");

const agora = new Date();
const { auth, unitOfWork } = await criarContainer(requisicaoDeScript());
const { identidade } = await entrarNaConta(
  { auth, unitOfWork, agora },
  { email: ADMINISTRADOR_DE_TESTE.email, senha: SENHA_DE_TESTE },
);
const administrador = { unitOfWork, identidade, agora };
const projetoId = (await listarMeusProjetos(administrador)).projetos[0].projeto.id;

async function convidar(email: string, em = agora) {
  const dados = { projetoId, email, papel: "OBRA", validadeEmDias: 1 };
  const { convite, token } = await convidarMembro({ ...administrador, agora: em }, dados);
  return { conviteId: convite.id, token: token! };
}

const usado = await convidar("usado@exemplo.com");
await criarContaPorConvite(
  { auth: (await criarContainer(requisicaoDeScript())).auth, unitOfWork, agora },
  { token: usado.token, nome: "Já entrou", senha: SENHA_DE_TESTE },
);
const cancelado = await convidar("cancelado@exemplo.com");
await cancelarConvite(administrador, { projetoId, conviteId: cancelado.conviteId });
const vencido = await convidar("vencido@exemplo.com", new Date(agora.getTime() - 2 * 24 * 60 * 60 * 1000));

const convites = {
  usado: usado.token,
  cancelado: cancelado.token,
  vencido: vencido.token,
  contaNova: (await convidar("conta-nova@exemplo.com")).token,
  contaExistente: (await convidar("conta-existente@exemplo.com")).token,
  celular: (await convidar("celular@exemplo.com")).token,
  outraPessoa: (await convidar("outra-pessoa@exemplo.com")).token,
};
await writeFile(join(pasta, "convites.json"), JSON.stringify(convites));
await encerrarContainer();
