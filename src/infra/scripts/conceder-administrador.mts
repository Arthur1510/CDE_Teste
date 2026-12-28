import { conflito, invalido } from "@/core/domain/erros";
import { lerEmail } from "@/core/domain/usuario";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { criarContainer } from "../container";
import { executarScript, requisicaoDeScript } from "./executar";

await executarScript(async () => {
  const [informado] = process.argv.slice(2);
  if (!informado) throw invalido("Informe o e-mail: npm run admin:conceder -- pessoa@exemplo.com");

  const email = lerEmail(informado);
  const { unitOfWork } = await criarContainer(requisicaoDeScript());
  const usuario = await unitOfWork.run(({ usuarios }) => usuarios.porEmail(email));
  if (!usuario) throw invalido("Nenhuma conta entrou no CDE com este e-mail.");
  // Outra pessoa pode ter criado a conta com este endereço, pelo link de um convite (ADR-006).
  if (!usuario.emailConfirmadoEm) {
    throw conflito("O e-mail desta conta não foi confirmado. Peça à pessoa que crie a senha pelo link de /recuperar.");
  }

  await concederAdministrador({ unitOfWork, agora: new Date() }, email);
  console.log(`${email} é administrador geral.`);
});
