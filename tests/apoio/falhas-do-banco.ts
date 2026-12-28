import { inspect } from "node:util";
import { expect } from "vitest";
import { novoUsuario, type Email, type Usuario } from "@/core/domain/usuario";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";

const VALOR = "valor-sigiloso";

/** O que chega ao log: o diagnóstico, sem nenhum valor recebido. Cada driver nomeia os campos do erro ao seu modo. */
export async function conferirFalhasDoBanco(unitOfWork: IUnitOfWork): Promise<void> {
  const valida = novoUsuario({ identidade: VALOR, email: `${VALOR}@exemplo.com` as Email, nome: VALOR });
  const falhas: [Usuario, string][] = [
    [{ ...valida, id: VALOR }, "código 22P02"],
    [
      { ...valida, email: `${VALOR}@Exemplo.com` as Email },
      "código 23514, tabela usuario, restrição usuario_email_minusculo",
    ],
    [{ ...valida, nome: null as never }, "código 23502, tabela usuario, coluna nome"],
  ];
  for (const [usuario, descricao] of falhas) {
    const erro = await unitOfWork.run(({ usuarios }) => usuarios.salvar(usuario)).catch((motivo: unknown) => motivo);
    expect(erro).toEqual(new Error(`Falha no banco de dados (${descricao}).`));
    expect(inspect(erro, { depth: null, showHidden: true })).not.toContain(VALOR);
  }
}
