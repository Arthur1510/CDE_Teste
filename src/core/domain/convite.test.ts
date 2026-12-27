import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aceitarConvite,
  cancelarConvite,
  convitesAceitosSemLink,
  hashDoToken,
  novoConvite,
  renovarConvite,
  situacaoDoConvite,
  type Convite,
} from "./convite";
import { confirmarEmail, lerEmail, novoUsuario } from "./usuario";

const AGORA = new Date("2027-01-10T12:00:00.000Z");
const UM_MS_ANTES = new Date("2027-01-17T11:59:59.999Z");
const VALIDADE = new Date("2027-01-17T12:00:00.000Z");
const DEPOIS = new Date("2027-01-17T12:00:00.001Z");
const EMAIL = lerEmail("ana@estrutura.com");
const ANA = novoUsuario({ identidade: "ext-ana", email: EMAIL, nome: "Ana" });

const convidar = (projetoId = "p1", email = EMAIL) =>
  novoConvite(
    { projetoId, email, funcao: { papel: "PROJETISTA", equipeId: "eq-est" }, validadeEmDias: 7 },
    AGORA,
  );

afterEach(() => vi.restoreAllMocks());

describe("validade do convite (C10)", () => {
  it("vence exatamente ao atingir a validade", async () => {
    const { convite } = await convidar();

    expect(convite.validoAte).toEqual(VALIDADE);
    expect(situacaoDoConvite(convite, UM_MS_ANTES)).toBe("PENDENTE");
    expect(situacaoDoConvite(convite, VALIDADE)).toBe("VENCIDO");
    expect(situacaoDoConvite(convite, DEPOIS)).toBe("VENCIDO");
    expect(convite.situacao).toBe("PENDENTE");
  });

  it("a validade vem do argumento, e uma sem sentido é recusada", async () => {
    const dados = { projetoId: "p1", email: EMAIL, funcao: { papel: "OBRA", equipeId: null } as const };

    const { convite } = await novoConvite({ ...dados, validadeEmDias: 1 }, AGORA);
    expect(convite.validoAte).toEqual(new Date("2027-01-11T12:00:00.000Z"));
    for (const validadeEmDias of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(novoConvite({ ...dados, validadeEmDias }, AGORA)).rejects.toThrow(RangeError);
    }
  });

  it("data de validade corrompida conta como vencida", async () => {
    const { convite } = await convidar();
    expect(situacaoDoConvite({ ...convite, validoAte: new Date(Number.NaN) }, AGORA)).toBe("VENCIDO");
  });

  it("pendente e dentro da validade, é aceito com o papel e a equipe do convite", async () => {
    const { convite } = await convidar();
    const aceito = aceitarConvite(convite, ANA, UM_MS_ANTES);

    expect(aceito.convite).toEqual({ ...convite, situacao: "ACEITO" });
    expect(aceito.membro).toEqual({
      id: expect.any(String),
      projetoId: "p1",
      usuarioId: ANA.id,
      papel: "PROJETISTA",
      equipeId: "eq-est",
      desde: UM_MS_ANTES,
      encerradoEm: null,
    });
  });

  it("aceito, cancelado ou vencido não pode ser aceito, e os três respondem igual", async () => {
    const { convite } = await convidar();
    const recusados: [Convite, Date][] = [
      [aceitarConvite(convite, ANA, AGORA).convite, AGORA],
      [cancelarConvite(convite), AGORA],
      [convite, VALIDADE],
    ];

    for (const [recusado, quando] of recusados) {
      expect(() => aceitarConvite(recusado, ANA, quando)).toThrow(
        expect.objectContaining({ codigo: "NAO_ENCONTRADO", message: "Não encontrado." }),
      );
    }
  });

  it("não é aceito por conta de outro e-mail", async () => {
    const { convite } = await convidar();
    const bruno = { id: "u-bruno", email: lerEmail("bruno@obra.com") };

    expect(() => aceitarConvite(convite, bruno, AGORA)).toThrow(expect.objectContaining({ codigo: "NEGADO" }));
  });

  it("só o pendente, mesmo vencido, pode ser renovado ou cancelado", async () => {
    const { convite } = await convidar();
    const aceito = aceitarConvite(convite, ANA, AGORA).convite;

    const { convite: renovado } = await renovarConvite(convite, 7, DEPOIS);
    expect(situacaoDoConvite(renovado, DEPOIS)).toBe("PENDENTE");
    expect(cancelarConvite(convite).situacao).toBe("CANCELADO");
    await expect(renovarConvite(aceito, 7, AGORA)).rejects.toMatchObject({ codigo: "CONFLITO" });
    expect(() => cancelarConvite(aceito)).toThrow(expect.objectContaining({ codigo: "CONFLITO" }));
    await expect(renovarConvite(cancelarConvite(convite), 7, AGORA)).rejects.toMatchObject({ codigo: "CONFLITO" });
  });
});

describe("token do convite (C11)", () => {
  const bytesDe = (token: string) => atob(token.replaceAll("-", "+").replaceAll("_", "/")).length;

  it("tem ao menos 256 bits, vindos do gerador criptográfico", async () => {
    const sorteio = vi.spyOn(crypto, "getRandomValues");
    const { token } = await convidar();

    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(bytesDe(token) * 8).toBeGreaterThanOrEqual(256);
    expect(sorteio).toHaveBeenCalledOnce();
    const sorteados = sorteio.mock.results[0].value as Uint8Array;
    expect(btoa(String.fromCharCode(...sorteados)).replace(/[+/=]/g, "")).toBe(token.replace(/[-_]/g, ""));
  });

  it("não se repete", async () => {
    const convites = await Promise.all(Array.from({ length: 500 }, () => convidar()));
    expect(new Set(convites.map((c) => c.token)).size).toBe(500);
  });

  it("o convite guarda só o hash, em SHA-256", async () => {
    const { convite, token } = await convidar();

    expect(JSON.stringify(convite)).not.toContain(token);
    expect(convite.tokenHash).toBe(await hashDoToken(token));
    expect(await hashDoToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("renovar troca o token, e o anterior deixa de corresponder", async () => {
    const antes = await convidar();
    const depois = await renovarConvite(antes.convite, 7, AGORA);

    expect(depois.convite.id).toBe(antes.convite.id);
    expect(depois.convite.tokenHash).toBe(await hashDoToken(depois.token));
    expect(depois.convite.tokenHash).not.toBe(await hashDoToken(antes.token));
  });
});

describe("convites aceitos sem o link", () => {
  it("exigem e-mail confirmado e deixam de fora vencidos, cancelados e de outros e-mails", async () => {
    const { convite: valido } = await convidar("p1");
    const { convite: outroValido } = await convidar("p2");
    const { convite: base } = await convidar("p3");
    const { convite: deBruno } = await convidar("p5", lerEmail("bruno@obra.com"));
    const convites = [valido, outroValido, cancelarConvite(base), { ...base, validoAte: AGORA }, deBruno];

    expect(convitesAceitosSemLink(ANA, convites, AGORA)).toEqual([]);
    expect(convitesAceitosSemLink(confirmarEmail(ANA, AGORA), convites, AGORA)).toEqual([valido, outroValido]);
  });
});
