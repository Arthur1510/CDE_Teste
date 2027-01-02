import { describe, expect, it } from "vitest";
import { confirmarEmail, conferirSenha, lerEmail, novoUsuario } from "./usuario";

const AGORA = new Date("2027-01-10T12:00:00Z");

describe("e-mail (C06)", () => {
  it.each(["ana@estrutura.com", "ANA@Estrutura.COM", "  ana@estrutura.com  ", "\tAna@estrutura.com\n"])(
    "%j é o mesmo endereço",
    (texto) => {
      expect(lerEmail(texto)).toBe("ana@estrutura.com");
    },
  );

  it("mantém endereços diferentes separados", () => {
    expect(lerEmail("ana@estrutura.com")).not.toBe(lerEmail("ana.b@estrutura.com"));
  });

  it.each([
    "",
    "   ",
    "ana",
    "ana@",
    "@estrutura.com",
    "ana@estrutura",
    "ana@@estrutura.com",
    "ana@estrutura.com, bia@x.com",
    "ana maria@estrutura.com",
    "\u212Aarl@estrutura.com",
    `${"a".repeat(250)}@x.com`,
  ])("recusa %j", (texto) => {
    expect(() => lerEmail(texto)).toThrow(
      expect.objectContaining({ codigo: "INVALIDO", campo: "email" }),
    );
  });
});

describe("senha (C06)", () => {
  it.each(["", "123456789", "áéíóúâêôã", "😀😀😀😀😀😀"])("com menos de 10 caracteres é inválida: %j", (senha) => {
    expect(() => conferirSenha(senha)).toThrow(expect.objectContaining({ codigo: "INVALIDO", campo: "senha" }));
  });

  it.each(["1234567890", "uma frase bem comprida"])("com 10 ou mais é válida: %j", (senha) => {
    expect(() => conferirSenha(senha)).not.toThrow();
  });

  it("vai até 72 bytes, e não 72 caracteres", () => {
    for (const aceita of ["a".repeat(72), "ç".repeat(36)]) expect(() => conferirSenha(aceita)).not.toThrow();
    for (const longa of ["a".repeat(73), "ç".repeat(37)]) {
      expect(() => conferirSenha(longa)).toThrow(expect.objectContaining({ codigo: "INVALIDO", campo: "senha" }));
    }
  });
});

describe("novo usuário", () => {
  const conta = { identidade: "ext-1", email: lerEmail("ana@estrutura.com"), nome: "Ana Ribeiro" };

  it("nasce sem e-mail confirmado e sem a marca de administrador", () => {
    expect(novoUsuario(conta)).toEqual({
      id: expect.any(String),
      identidade: "ext-1",
      email: "ana@estrutura.com",
      nome: "Ana Ribeiro",
      emailConfirmadoEm: null,
      adminGeral: false,
      resumoPorEmail: true,
    });
  });

  it.each([null, "   ", "x".repeat(121)])("nome ausente ou inválido no provedor não impede a conta: %j", (nome) => {
    expect(novoUsuario({ ...conta, nome }).nome).toBe("ana");
  });

  it("confirmar o e-mail de novo mantém a primeira data", () => {
    const confirmado = confirmarEmail(novoUsuario(conta), AGORA);

    expect(confirmado.emailConfirmadoEm).toEqual(AGORA);
    expect(confirmarEmail(confirmado, new Date("2027-02-01T00:00:00Z")).emailConfirmadoEm).toEqual(AGORA);
  });
});
