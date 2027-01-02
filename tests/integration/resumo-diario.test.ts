import { beforeEach, describe, expect, it } from "vitest";
import { enderecoDoDestino, enderecoDosAvisos } from "@/app/(sessao)/p/[projetoId]/avisos/endereco";
import type { MensagemDeEmail } from "@/core/ports/email-gateway";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { liberarAcesso, removerAcesso } from "@/core/use-cases/acesso-a-pasta";
import { aceitarConvite } from "@/core/use-cases/aceitar-convite";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { alterarResumoPorEmail } from "@/core/use-cases/alterar-perfil";
import { alterarVisibilidadeApontamento } from "@/core/use-cases/alterar-visibilidade-apontamento";
import { comentarApontamento } from "@/core/use-cases/comentar-apontamento";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { enviarResumoDiario, type RotinaDoResumo } from "@/core/use-cases/enviar-resumo-diario";
import { alterarDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { AGORA, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarAvisos } from "./apoio/avisos";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { usarFluxo } from "./apoio/fluxo";

const banco = usarBancoDeTeste();
const { consultar, unitOfWork, cenario } = banco;
const fluxo = usarFluxo(banco);
const { compartilhar, mandar, pedir, cancelar, devolver, publicar } = fluxo;
const { listar, abrirAviso, textos, contar } = usarAvisos(banco, fluxo);

const SITE = "https://cde.exemplo.com";
const HORA = 60 * 60 * 1000;
/** Às 7h de Brasília, `dia` dias depois de AGORA, que é às 9h do dia 10. */
const manha = (dia = 1) => new Date(diasDepois(dia).getTime() - 2 * HORA);

let caixa: MensagemDeEmail[];
let falhas: unknown[];
beforeEach(() => {
  caixa = [];
  falhas = [];
});

const rodar = (agora = manha(), mudancas: Partial<RotinaDoResumo> & { enviar?: (mensagem: MensagemDeEmail) => Promise<void> } = {}) => {
  const { enviar = async () => undefined, ...outras } = mudancas;
  return enviarResumoDiario({
    unitOfWork,
    correio: {
      enderecoDoSite: SITE,
      email: {
        async enviar(mensagem) {
          await enviar(mensagem);
          caixa.push(mensagem);
        },
      },
    },
    relogio: () => agora,
    maximoDeMensagens: 200,
    caminhos: { destino: enderecoDoDestino, avisos: enderecoDosAvisos, perfil: "/perfil" },
    relatar: (falha) => void falhas.push(falha),
    ...outras,
  });
};

const projetoId = () => fluxo.projeto().ria.id;
const pessoas = () => fluxo.projeto().pessoas;
const nomes = (mensagens: readonly MensagemDeEmail[] = caixa) => mensagens.map(({ para }) => para.split("@")[0]);
const doDia = async (...argumentos: Parameters<typeof rodar>) => {
  caixa = [];
  await rodar(...argumentos);
  return nomes();
};
const para = (pessoa: Pessoa): MensagemDeEmail => {
  const dela = caixa.filter((mensagem) => mensagem.para === pessoa.email);
  expect(dela).toHaveLength(1);
  return dela[0];
};
const reservas = async () =>
  (
    await consultar<{ linha: string }>(
      `SELECT u.nome || ' ' || r.dia || ' ' || r.situacao AS linha
       FROM cde.resumo_enviado r JOIN cde.usuario u ON u.id = r.usuario_id ORDER BY 1`,
    )
  ).map(({ linha }) => linha);
const porResumir = async (pessoa: Pessoa) =>
  (
    await consultar<{ total: number }>(
      `SELECT count(*)::int AS total FROM cde.notificacao n JOIN cde.membro m ON m.id = n.membro_id
       WHERE m.usuario_id = $1 AND n.resumida_em IS NULL`,
      [pessoa.usuario.id],
    )
  )[0].total;

const apontar = (autor: Pessoa, responsavel: Pessoa, titulo: string, em = AGORA, { id, disciplinas }: MontagemDeProjeto = fluxo.projeto().ria) =>
  criarApontamento(autor.em(em), {
    projetoId: id,
    disciplinaId: disciplinas.ARQ,
    titulo,
    pavimento: "Térreo",
    responsavelId: responsavel.usuario.id,
    prazo: "2027-03-10",
    visibilidade: "TODAS_EQUIPES",
    equipesVisiveisIds: [],
  }).then(({ apontamentoId }) => apontamentoId);

/** O banco cai em uma chamada, com a transação já aberta. */
const caindoEm = <R extends "usuarios" | "avisos">(
  repositorio: R,
  metodo: keyof Repositorios[R],
  cai: (argumento: unknown) => boolean,
): IUnitOfWork => ({
  run: (fn) =>
    unitOfWork.run((repositorios) => {
      const real = repositorios[repositorio] as unknown as Record<PropertyKey, (...argumentos: unknown[]) => Promise<unknown>>;
      const comQueda = Object.assign(Object.create(real), {
        [metodo]: async (...argumentos: unknown[]) => {
          if (cai(argumentos[0])) throw new Error("caiu");
          return real[metodo](...argumentos);
        },
      });
      return fn({ ...repositorios, [repositorio]: comQueda });
    }),
});

describe("o que vai no resumo (C39)", () => {
  it("um só e-mail por pessoa, com todos os projetos dela, e nenhum para quem não tem avisos", async () => {
    const { edu, ana } = pessoas();
    const ipe = await cenario.projeto("IPE");
    const equipe = await cenario.equipe(ipe, "Estrutura", ["EST"]);
    await cenario.convidar(ipe, edu.email, "PROJETISTA", equipe.id);
    const documentoId = await compartilhar("R00", { titulo: "Planta baixa" });
    const apontamentoId = await apontar(ipe.coordenador, edu, "Conferir cota", AGORA, ipe);

    expect(await rodar()).toEqual({ enviados: 4, falhas: 0, paraDepois: 0 });
    // Rafael foi avisado do pedido, já decidido; a obra e o leitor não veem a compartilhada.
    expect(nomes().sort()).toEqual(["ana", "bia", "edu", "liberado"]);
    expect(falhas).toEqual([]);

    const { assunto, texto, html } = para(edu);
    expect(assunto).toBe("CDE: 2 avisos novos");
    const [deIpe, deRia] = [texto.indexOf("IPE · Projeto IPE"), texto.indexOf("RIA · Projeto RIA")];
    expect(deIpe).toBeGreaterThan(0);
    expect(deRia).toBeGreaterThan(deIpe);
    expect(texto.slice(deIpe, deRia)).toContain(
      `- coord-ipe atribuiu a você o apontamento “Conferir cota”\n  ${SITE}${enderecoDoDestino(ipe.id, { tipo: "APONTAMENTO", apontamentoId })}`,
    );
    expect(texto.slice(deRia)).toContain(
      `- RIA-ARQ-EX-PL-F001-R00 compartilhada por coord-ria\n  Planta baixa\n  ${SITE}${enderecoDoDestino(projetoId(), { tipo: "REVISAO", documentoId, rxx: "R00" })}`,
    );
    for (const trecho of ["Conferir cota", "RIA-ARQ-EX-PL-F001-R00", "Planta baixa", "coord-ria", documentoId, apontamentoId]) {
      expect(html).toContain(trecho);
    }
    expect(para(ana).texto).toContain("coord-ria aprovou o pedido de RIA-ARQ-EX-PL-F001-R00");
    expect(para(ana).texto).not.toContain("IPE");
  });

  it("até 20 avisos por projeto, do mais novo ao mais antigo, e os do “e mais N” não voltam no dia seguinte", async () => {
    const { ana, edu } = pessoas();
    // Com 40 minutos entre um e outro, cada um é um aviso.
    for (let numero = 1; numero <= 23; numero += 1) {
      await apontar(ana, edu, `Item ${numero}.`, new Date(AGORA.getTime() + (numero * 40 * HORA) / 60));
    }
    expect(await doDia()).toEqual(["edu"]);
    const { assunto, texto } = para(edu);
    expect(assunto).toBe("CDE: 23 avisos novos");
    expect([...texto.matchAll(/“Item (\d+)\.”/g)].map(([, numero]) => Number(numero))).toEqual(
      Array.from({ length: 20 }, (_, indice) => 23 - indice),
    );
    expect(texto).toContain(`- e mais 3 avisos\n  ${SITE}/p/${projetoId()}/avisos`);
    expect(await porResumir(edu)).toBe(0);
    expect(await doDia(manha(2))).toEqual([]);
    expect(await contar(edu, manha(2))).toBe(23);
  });

  it("vai também para a conta criada pelo link do convite, sem e-mail confirmado", async () => {
    const { ria, equipes } = fluxo.projeto();
    const caio = await cenario.conta("caio", false);
    const { token } = await cenario.convidar(ria, caio.email, "PROJETISTA", equipes.estrutura);
    await aceitarConvite(caio.em(), token!);
    await compartilhar("R00");
    const gravado = await unitOfWork.run(({ usuarios }) => usuarios.porId(caio.usuario.id));
    expect(gravado!.emailConfirmadoEm).toBeNull();

    expect(await rodar()).toEqual({ enviados: 5, falhas: 0, paraDepois: 0 });
    expect(para(caio).texto).toContain("RIA-ARQ-EX-PL-F001-R00 compartilhada por coord-ria");
  });

  it("só monta o escopo nos projetos em que há o que resumir", async () => {
    const { edu } = pessoas();
    const ipe = await cenario.projeto("IPE");
    await cenario.convidar(ipe, edu.email);
    await apontar(pessoas().ana, edu, "Cota");
    const montados: string[] = [];
    const contando: IUnitOfWork = {
      run: (fn) =>
        unitOfWork.run((repositorios) => {
          const projetos: Repositorios["projetos"] = Object.assign(Object.create(repositorios.projetos), {
            liberacoes: (id: string) => {
              montados.push(id);
              return repositorios.projetos.liberacoes(id);
            },
          });
          return fn({ ...repositorios, projetos });
        }),
    };
    expect(await doDia(manha(), { unitOfWork: contando })).toEqual(["edu"]);
    expect(montados).toEqual([projetoId()]);
  });

  it("sem correio configurado, não envia nem reserva nada", async () => {
    await compartilhar("R00");
    expect(await rodar(manha(), { correio: null })).toEqual({ enviados: 0, falhas: 0, paraDepois: 0 });
    expect(await reservas()).toEqual([]);
  });
});

describe("o que não entra (C40)", () => {
  it("lidos, com mais de 7 dias e já enviados em outro resumo", async () => {
    const { ana, edu } = pessoas();
    const em = (antes: number) => new Date(manha(10).getTime() - 7 * 24 * HORA - antes);
    await apontar(ana, edu, "Com mais de 7 dias", em(1));
    await apontar(ana, edu, "Já lido", em(-2 * HORA));
    await abrirAviso(edu, await listar(edu));
    expect(await doDia(manha(10))).toEqual([]);

    await apontar(ana, edu, "Não lido", em(-3 * HORA));
    expect(await doDia(manha(10))).toEqual(["edu"]);
    expect(para(edu).texto).toContain("“Não lido”");
    for (const titulo of ["Com mais de 7 dias", "Já lido"]) expect(para(edu).texto).not.toContain(titulo);

    // No dia seguinte, só o que chegou depois.
    await apontar(ana, edu, "Do outro dia", new Date(manha(10).getTime() + HORA));
    expect(await doDia(manha(11))).toEqual(["edu"]);
    expect(para(edu).assunto).toBe("CDE: 1 aviso novo");
    expect(para(edu).texto).toContain("“Do outro dia”");
    expect(await doDia(manha(12))).toEqual([]);
  });

  it("o corte é de 7 dias exatos", async () => {
    const { ana, edu, liberado } = pessoas();
    const limite = new Date(manha(10).getTime() - 7 * 24 * HORA);
    await apontar(ana, edu, "Dentro", limite);
    await apontar(ana, liberado, "Fora", new Date(limite.getTime() - 1));
    expect(await doDia(manha(10))).toEqual(["edu"]);
  });

  it("de um grupo lido em parte, só o que falta ler", async () => {
    const { ana, edu } = pessoas();
    await apontar(ana, edu, "Primeiro");
    const aberta = await listar(edu);
    await apontar(ana, edu, "Segundo");
    await abrirAviso(edu, aberta);
    await rodar();
    expect(para(edu).texto).toContain("- ana atribuiu a você o apontamento “Segundo”");
    expect(para(edu).texto).not.toContain("Primeiro");
  });

  it("em nenhum papel, o que a pessoa deixou de ver depois de avisada", async () => {
    const { ria, equipes } = fluxo.projeto();
    const { rafael, ana, edu, liberado, obra, leitor } = pessoas();
    const outraEquipe = await cenario.equipe(ria, "Hidráulica", ["HID"]);
    const pedido = await pedir(await mandar("R00.pdf", { folha: "ARQ-EX-PL-F001" }), 0);
    await devolver(await pedir(await mandar("R00.pdf", { folha: "ARQ-EX-PL-F002" }), 0));
    const publicado = await compartilhar("R00", { folha: "ARQ-EX-PL-F003", titulo: "Substituída" });
    await publicar(publicado, 0);
    const apontamentoId = await apontar(ana, edu, "Sigiloso");
    const { liberacaoId } = await liberarAcesso(rafael.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.PAI,
      fase: null,
      pastaId: null,
      para: { tipo: "MEMBRO", id: liberado.membroId },
      estados: ["WIP"],
      ultimoDia: null,
    });

    const SINAIS: readonly (readonly [Pessoa, string])[] = [
      [rafael, "ARQ-EX-PL-F001"],
      [ana, "ARQ-EX-PL-F002"],
      [obra, "F003-R00"],
      [leitor, "F003-R00"],
      [edu, "Sigiloso"],
      [liberado, "liberou seu acesso"],
    ];
    const vistos = async (pessoa: Pessoa) => JSON.stringify((await listar(pessoa)).avisos);
    for (const [pessoa, sinal] of SINAIS) expect(await vistos(pessoa)).toContain(sinal);

    await cancelar(pedido);
    await compartilhar("R01", { folha: "ARQ-EX-PL-F003", titulo: "Nova", dia: 0.1 });
    await publicar(publicado, 1, { contexto: rafael.em(diasDepois(0.1)) });
    await alterarVisibilidadeApontamento(rafael.em(), {
      projetoId: ria.id,
      apontamentoId,
      visibilidade: "INTERNO",
      novoResponsavelId: ana.usuario.id,
    });
    await removerAcesso(rafael.em(), { projetoId: ria.id, liberacaoId });
    await alterarDisciplina(rafael.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      origem: { codigo: "ARQ", nome: "Arquitetura", equipeId: equipes.arquitetura },
      codigo: "ARQ",
      nome: "Arquitetura",
      equipeId: outraEquipe.id,
    });

    expect(await rodar()).toMatchObject({ falhas: 0 });
    for (const [pessoa, sinal] of SINAIS) {
      const dela = JSON.stringify(caixa.filter((mensagem) => mensagem.para === pessoa.email));
      expect([pessoa.usuario.nome, dela.includes(sinal)]).toEqual([pessoa.usuario.nome, false]);
    }
    // O que continuou à vista foi.
    for (const pessoa of [obra, leitor]) expect(para(pessoa).texto).toContain("F003-R01 publicada");
    // Rafael só tinha o pedido: não sobra e-mail nem reserva.
    expect(nomes()).not.toContain("coord-ria");
    expect((await reservas()).join()).not.toContain("coord-ria");
  });

  it("quem saiu do projeto não recebe mais nada dele", async () => {
    const { rafael, edu } = pessoas();
    await compartilhar("R00");
    await removerMembro(rafael.em(), { projetoId: projetoId(), membroId: edu.membroId });
    // Nem entra na fila, onde contaria em `paraDepois`.
    const fila = await unitOfWork.run(({ avisos }) => avisos.pessoasAResumir({ dia: "2027-01-11", desde: diasDepois(-1) }));
    expect(fila).not.toContain(edu.usuario.id);
    expect((await doDia()).sort()).toEqual(["ana", "bia", "liberado"]);
  });

  it("quem saiu de um de dois projetos recebe só o do outro, sem falha", async () => {
    const { rafael, edu } = pessoas();
    const ipe = await cenario.projeto("IPE");
    const equipe = await cenario.equipe(ipe, "Estrutura", ["EST"]);
    await cenario.convidar(ipe, edu.email, "PROJETISTA", equipe.id);
    await apontar(ipe.coordenador, edu, "Conferir cota", AGORA, ipe);
    await compartilhar("R00");
    await removerMembro(rafael.em(), { projetoId: projetoId(), membroId: edu.membroId });

    expect(await rodar()).toEqual({ enviados: 4, falhas: 0, paraDepois: 0 });
    expect(para(edu).assunto).toBe("CDE: 1 aviso novo");
    expect(para(edu).texto).toContain("“Conferir cota”");
    expect(para(edu).texto).not.toContain("RIA");
  });
});

it("não traz motivo de devolução, ressalvas nem texto de comentário (C41)", async () => {
  const { ana, edu, rafael, obra } = pessoas();
  const devolvida = await mandar("R00.pdf", { titulo: "Planta devolvida", oQueMudou: "Mudança reservada" });
  await devolver(await pedir(devolvida, 0, { oQueMudou: "Mudança reservada" }), rafael.em(), "Motivo reservado");
  const publicada = await compartilhar("R00", { folha: "ARQ-EX-PL-F002", titulo: "Planta publicada" });
  await publicar(publicada, 0, { ressalvas: "Ressalva reservada" });
  const apontamentoId = await apontar(ana, edu, "Conferir cota");
  await comentarApontamento(edu.em(), { projetoId: projetoId(), apontamentoId, texto: "Comentário reservado" });

  // Nos avisos da tela, o motivo e as ressalvas aparecem.
  expect(JSON.stringify(await listar(ana))).toContain("Motivo reservado");
  expect(JSON.stringify(await listar(obra))).toContain("Ressalva reservada");

  await rodar();
  expect(JSON.stringify(caixa)).not.toMatch(/reservad[oa]/i);
  const { texto } = para(ana);
  for (const trecho of [
    "coord-ria devolveu o pedido de RIA-ARQ-EX-PL-F001-R00",
    "Planta devolvida",
    "RIA-ARQ-EX-PL-F002-R00 publicada por coord-ria",
    "Planta publicada",
    "edu comentou no apontamento “Conferir cota”",
  ]) {
    expect(texto).toContain(trecho);
  }
});

describe("um por dia, e as falhas (C42)", () => {
  it("rodar de novo no mesmo dia de Brasília não envia nada, mesmo com avisos novos", async () => {
    const { ana, edu } = pessoas();
    await compartilhar("R00");
    expect(await doDia()).toHaveLength(4);
    await apontar(ana, edu, "Depois do resumo", new Date(manha().getTime() + HORA));
    // 23h59 em Brasília, já dia 12 em UTC.
    const fimDoDia = new Date("2027-01-12T02:59:00Z");
    expect(await doDia()).toEqual([]);
    expect(await doDia(fimDoDia)).toEqual([]);
    expect(await reservas()).toEqual(["ana", "bia", "edu", "liberado"].map((nome) => `${nome} 2027-01-11 ENVIADO`));
    expect(await doDia(new Date(fimDoDia.getTime() + 60_000))).toEqual(["edu"]);
  });

  it.each(["ENVIANDO", "ENVIADO", "FALHOU"])("uma reserva %s impede outro envio no dia, e não no seguinte", async (situacao) => {
    const { ana, edu } = pessoas();
    await apontar(ana, edu, "Cota");
    await consultar(
      "INSERT INTO cde.resumo_enviado (usuario_id, dia, situacao, reservado_em, concluido_em) VALUES ($1, '2027-01-11', $2, $3, $4)",
      [edu.usuario.id, situacao, manha(), situacao === "ENVIANDO" ? null : manha()],
    );
    expect(await doDia()).toEqual([]);
    // Também se outra execução reservou depois de esta listar as pessoas.
    const jaReservado = await unitOfWork.run(({ avisos }) =>
      avisos.reservarResumo({ usuarioId: edu.usuario.id, dia: "2027-01-11" }, manha()),
    );
    expect(jaReservado).toBe(false);
    expect(await doDia(manha(2))).toEqual(["edu"]);
  });

  it("se um envio falha, os demais seguem, e os avisos dele vão no próximo resumo", async () => {
    const { ana, edu, bia } = pessoas();
    await compartilhar("R00");
    const recusar = async ({ para: destino }: MensagemDeEmail) => {
      if (destino === edu.email) throw new Error("caixa cheia");
    };
    expect(await rodar(manha(), { enviar: recusar })).toEqual({ enviados: 3, falhas: 1, paraDepois: 0 });
    expect(nomes().sort()).toEqual(["ana", "bia", "liberado"]);
    expect(falhas).toEqual([new Error("caixa cheia")]);
    expect(await reservas()).toContain("edu 2027-01-11 FALHOU");
    expect([await porResumir(edu), await porResumir(ana), await porResumir(bia)]).toEqual([1, 0, 0]);

    expect(await doDia()).toEqual([]);
    expect(await doDia(manha(2))).toEqual(["edu"]);
    expect(para(edu).texto).toContain("RIA-ARQ-EX-PL-F001-R00");
  });

  it("o aviso criado durante o envio não conta como resumido, nem no mesmo grupo, e vai no dia seguinte", async () => {
    const { ana, edu } = pessoas();
    await apontar(ana, edu, "Antes", new Date(manha().getTime() - HORA / 6));
    const avisarDurante = async () => void (await apontar(ana, edu, "Durante", manha()));
    expect(await rodar(manha(), { enviar: avisarDurante })).toEqual({ enviados: 1, falhas: 0, paraDepois: 0 });
    expect(para(edu).texto).not.toContain("Durante");
    expect((await listar(edu, { agora: manha() })).avisos.map(({ itens }) => itens.length)).toEqual([2]);
    expect(await porResumir(edu)).toBe(1);

    expect(await doDia(manha(2))).toEqual(["edu"]);
    expect(para(edu).texto).toContain("“Durante”");
    expect(para(edu).texto).not.toContain("“Antes”");
  });

  it("um envio que não responde perde a vez no prazo", async () => {
    await compartilhar("R00");
    const { ana } = pessoas();
    const travar = ({ para: destino }: MensagemDeEmail) =>
      destino === ana.email ? new Promise<void>(() => undefined) : Promise.resolve();
    expect(await rodar(manha(), { enviar: travar, prazoPorMensagem: 50 })).toEqual({ enviados: 3, falhas: 1, paraDepois: 0 });
    expect(await reservas()).toContain("ana 2027-01-11 FALHOU");
    expect(await porResumir(ana)).toBe(1);
  });

  it("um erro do banco ao ler os avisos de uma pessoa não impede as demais", async () => {
    await compartilhar("R00");
    const { bia } = pessoas();
    const comQueda = caindoEm("usuarios", "porId", (id) => id === bia.usuario.id);
    expect(await rodar(manha(), { unitOfWork: comQueda })).toEqual({ enviados: 3, falhas: 1, paraDepois: 0 });
    expect(nomes()).not.toContain("bia");
    expect(await porResumir(bia)).toBe(1);
  });

  it("se cair entre enviar e marcar, não repete no dia, e os avisos voltam no seguinte", async () => {
    await compartilhar("R00");
    const { bia } = pessoas();
    const comQueda = caindoEm("avisos", "concluirResumo", (resumo) => (resumo as { usuarioId: string }).usuarioId === bia.usuario.id);
    expect(await rodar(manha(), { unitOfWork: comQueda })).toEqual({ enviados: 4, falhas: 0, paraDepois: 0 });
    expect(falhas).toEqual([new Error("caiu")]);
    expect(await reservas()).toContain("bia 2027-01-11 ENVIANDO");
    expect(await doDia()).toEqual([]);
    expect(await doDia(manha(2))).toEqual(["bia"]);
  });
});

describe("limites por execução (C44)", () => {
  /** O aviso de Rafael é o mais antigo, e de um pedido já decidido: ele abre a fila, sem nada a receber. */
  const compartilharComRafaelNaFrente = async () => {
    const documentoId = await compartilhar("R00");
    await consultar("UPDATE cde.notificacao SET ocorrido_em = ocorrido_em - interval '1 hour' WHERE tipo = 'PEDIDO_DE_APROVACAO'");
    return documentoId;
  };

  it("no limite de mensagens, para sem erro, e quem ficou de fora vem primeiro no dia seguinte", async () => {
    const { ana, obra, leitor } = pessoas();
    const primeiro = await compartilharComRafaelNaFrente();
    let recusado = "";
    const recusarOPrimeiro = async ({ para: destino }: MensagemDeEmail) => {
      if (recusado !== "") return;
      recusado = destino;
      throw new Error("recusado");
    };
    // O que falha também gasta o limite.
    expect(await rodar(manha(), { maximoDeMensagens: 2, enviar: recusarOPrimeiro })).toEqual({ enviados: 1, falhas: 1, paraDepois: 2 });
    const atendidos = [recusado.split("@")[0], ...nomes()];
    const deFora = ["ana", "bia", "edu", "liberado"].filter((nome) => !atendidos.includes(nome));
    expect(deFora).toHaveLength(2);

    // Todos ganham um aviso novo, também a obra e o leitor, que nunca tiveram um resumo.
    await publicar(primeiro, 0, { contexto: pessoas().rafael.em(new Date(manha().getTime() + HORA)) });
    const segundoDia = await doDia(manha(2), { maximoDeMensagens: 2 });
    expect(segundoDia.sort()).toEqual(deFora);

    expect((await doDia(manha(3))).sort()).toEqual([...atendidos, "leitor", "obra"].sort());
    for (const pessoa of [ana, obra, leitor]) expect(await porResumir(pessoa)).toBe(0);
  });

  it("no limite de tempo, também", async () => {
    await compartilharComRafaelNaFrente();
    let passados = 0;
    const umEnvioDe = (segundos: number) => ({
      relogio: () => new Date(manha().getTime() + passados * 1000),
      enviar: async () => void (passados += segundos),
    });
    expect(await rodar(manha(), umEnvioDe(80))).toEqual({ enviados: 3, falhas: 0, paraDepois: 1 });
    const primeiros = nomes();
    const resto = ["ana", "bia", "edu", "liberado"].filter((nome) => !primeiros.includes(nome));

    await compartilhar("R00", { folha: "ARQ-EX-PL-F002", dia: 1 });
    expect((await doDia(manha(2)))[0]).toBe(resto[0]);
  });

  it("quem não tem nada à vista não gasta o limite nem a reserva", async () => {
    await compartilharComRafaelNaFrente();
    const { rafael } = pessoas();
    expect(await unitOfWork.run(({ avisos }) => avisos.pessoasAResumir({ dia: "2027-01-11", desde: diasDepois(-1) }))).toMatchObject({
      0: rafael.usuario.id,
      length: 5,
    });
    expect(await rodar(manha(), { maximoDeMensagens: 1 })).toEqual({ enviados: 1, falhas: 0, paraDepois: 3 });
    expect(await reservas()).toHaveLength(1);
    expect(nomes()).not.toContain("coord-ria");
  });
});

describe("resumo desligado (C46)", () => {
  it("não recebe, continua vendo os avisos e volta a receber ao ligar", async () => {
    const { edu } = pessoas();
    await compartilhar("R00");
    await alterarResumoPorEmail(edu.em(), { resumoPorEmail: false });
    expect((await doDia()).sort()).toEqual(["ana", "bia", "liberado"]);
    expect((await reservas()).join()).not.toContain("edu");
    expect(await contar(edu, manha())).toBe(1);
    expect(await textos(edu, manha())).toEqual(["RIA-ARQ-EX-PL-F001-R00 compartilhada por coord-ria"]);

    await alterarResumoPorEmail(edu.em(), { resumoPorEmail: true });
    expect(await doDia(manha(2))).toEqual(["edu"]);
  });

  it("vale também se a pessoa desliga com a execução em andamento", async () => {
    await compartilhar("R00");
    const todas = Object.values(pessoas());
    const desligarOsOutros = async ({ para: destino }: MensagemDeEmail) => {
      for (const pessoa of todas.filter(({ email }) => email !== destino)) await alterarResumoPorEmail(pessoa.em(), { resumoPorEmail: false });
    };
    expect(await rodar(manha(), { enviar: desligarOsOutros })).toEqual({ enviados: 1, falhas: 0, paraDepois: 0 });
    expect(await reservas()).toHaveLength(1);
  });
});
