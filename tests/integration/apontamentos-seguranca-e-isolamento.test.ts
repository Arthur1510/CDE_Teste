import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { abrirApontamento } from "@/core/use-cases/abrir-apontamento";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import {
  encerrarApontamento,
  iniciarApontamento,
  reabrirApontamento,
  resolverApontamento,
} from "@/core/use-cases/alterar-status-apontamento";
import { alterarVisibilidadeApontamento } from "@/core/use-cases/alterar-visibilidade-apontamento";
import { atualizarApontamento } from "@/core/use-cases/atualizar-apontamento";
import { comentarApontamento } from "@/core/use-cases/comentar-apontamento";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { contarApontamentosPendentes } from "@/core/use-cases/contar-apontamentos";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { confirmarEnvioImagem, iniciarEnvioImagem } from "@/core/use-cases/enviar-imagem-apontamento";
import { alterarDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { listarApontamentos } from "@/core/use-cases/listar-apontamentos";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { prepararNovoApontamento } from "@/core/use-cases/preparar-novo-apontamento";
import { removerImagemApontamento } from "@/core/use-cases/remover-imagem-apontamento";
import { vincularPranchaApontamento } from "@/core/use-cases/vincular-prancha-apontamento";
import { AGORA, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { LIMITES, resumo, transferir, usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento } from "./apoio/documentos";

const { consultar, unitOfWork, cenario } = usarBancoDeTeste();
const storage = usarArmazenamento();

const MB = 1024 * 1024;
const LIMITES_IMAGENS = { tamanhoMaximo: 10 * MB, maximoPorApontamento: 10 };

const codigoDoErro = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.codigo : erro),
  );

const ctxImagens = (pessoa: Pessoa) => ({
  ...pessoa.em(),
  armazenamento: storage.aberto().storage,
  limitesDeArquivos: LIMITES,
  limitesDeImagens: LIMITES_IMAGENS,
});

const imagemDummy = (nomeOriginal = "evidencia.png") => {
  const conteudo = Buffer.from(`png-${randomUUID()}`);
  return {
    nomeOriginal,
    tamanho: conteudo.length,
    sha256: resumo("sha256", conteudo),
    md5: resumo("md5", conteudo),
    conteudo,
  };
};

let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let eqArq: string;
let eqEst: string;
let eqHid: string;
let rafael: Pessoa;
let ana: Pessoa & { readonly membroId: string };
let edu: Pessoa & { readonly membroId: string };
let bia: Pessoa & { readonly membroId: string };
let obra: Pessoa & { readonly membroId: string };
let leitor: Pessoa & { readonly membroId: string };
let removido: Pessoa & { readonly membroId: string };
let adminFora: Pessoa;
let outroProjeto: Pessoa;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  ipe = await cenario.projeto("IPE");
  eqArq = (await cenario.equipe(ria, "Arquitetura", ["ARQ", "PAI"])).id;
  eqEst = (await cenario.equipe(ria, "Estrutura", ["EST"])).id;
  eqHid = (await cenario.equipe(ria, "Hidrossanitário", ["HID"])).id;
  rafael = ria.coordenador;
  ana = await cenario.membro(ria, "ana-arq", "PROJETISTA", eqArq);
  edu = await cenario.membro(ria, "edu-est", "PROJETISTA", eqEst);
  bia = await cenario.membro(ria, "bia-hid", "PROJETISTA", eqHid);
  obra = await cenario.membro(ria, "obra", "OBRA");
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
  removido = await cenario.membro(ria, "removido", "PROJETISTA", eqArq);
  await removerMembro(rafael.em(), { projetoId: ria.id, membroId: removido.membroId });

  adminFora = await cenario.conta("admin-fora");
  await concederAdministrador({ unitOfWork, agora: AGORA }, adminFora.usuario.email);
  outroProjeto = ipe.coordenador;
});

describe("autenticação nos casos de uso de apontamentos (C30)", () => {
  it("rejeita identidade não autenticada com NAO_AUTENTICADO em todas as operações", async () => {
    const anonimo = { unitOfWork, identidade: "identidade-inexistente", agora: AGORA };
    const anonimoImagens = {
      ...anonimo,
      armazenamento: storage.aberto().storage,
      limitesDeArquivos: LIMITES,
      limitesDeImagens: LIMITES_IMAGENS,
    };
    const fakeId = randomUUID();

    const resultados = await Promise.all([
      codigoDoErro(listarApontamentos(anonimo, { projetoId: ria.id })),
      codigoDoErro(abrirApontamento(anonimo, { projetoId: ria.id, apontamentoId: fakeId })),
      codigoDoErro(prepararNovoApontamento(anonimo, { projetoId: ria.id })),
      codigoDoErro(contarApontamentosPendentes(anonimo, { projetoId: ria.id })),
      codigoDoErro(
        criarApontamento(anonimo, {
          projetoId: ria.id,
          disciplinaId: ria.disciplinas.ARQ,
          titulo: "Teste",
          pavimento: "Térreo",
          responsavelId: ana.usuario.id,
          prazo: "2027-01-20",
        }),
      ),
      codigoDoErro(atualizarApontamento(anonimo, { projetoId: ria.id, apontamentoId: fakeId, titulo: "X" })),
      codigoDoErro(
        vincularPranchaApontamento(anonimo, {
          projetoId: ria.id,
          apontamentoId: fakeId,
          documentoId: fakeId,
          revisaoId: fakeId,
        }),
      ),
      codigoDoErro(
        alterarVisibilidadeApontamento(anonimo, {
          projetoId: ria.id,
          apontamentoId: fakeId,
          visibilidade: "INTERNO",
        }),
      ),
      codigoDoErro(iniciarApontamento(anonimo, { projetoId: ria.id, apontamentoId: fakeId })),
      codigoDoErro(resolverApontamento(anonimo, { projetoId: ria.id, apontamentoId: fakeId })),
      codigoDoErro(encerrarApontamento(anonimo, { projetoId: ria.id, apontamentoId: fakeId })),
      codigoDoErro(reabrirApontamento(anonimo, { projetoId: ria.id, apontamentoId: fakeId })),
      codigoDoErro(comentarApontamento(anonimo, { projetoId: ria.id, apontamentoId: fakeId, texto: "Oi" })),
      codigoDoErro(
        iniciarEnvioImagem(anonimoImagens, {
          projetoId: ria.id,
          apontamentoId: fakeId,
          ...imagemDummy(),
        }),
      ),
      codigoDoErro(confirmarEnvioImagem(anonimoImagens, { envioId: fakeId })),
      codigoDoErro(
        removerImagemApontamento(anonimoImagens, {
          projetoId: ria.id,
          apontamentoId: fakeId,
          imagemId: fakeId,
        }),
      ),
    ]);

    expect(resultados).toEqual(Array(resultados.length).fill("NAO_AUTENTICADO"));
  });
});

describe("bloqueio total para OBRA, LEITOR, removido, outro projeto e adminGeral não membro (C31)", () => {
  it("retorna NAO_ENCONTRADO em toda leitura/escrita e nada é gravado", async () => {
    const docPub = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-PUB1",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "PUBLICADO" }],
    });
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docPub.documento.id,
      revisaoId: docPub.revisoes[0].id,
      titulo: "Apontamento público entre equipes",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-20",
      visibilidade: "TODAS_EQUIPES",
    });

    const img = imagemDummy();
    const ini = await iniciarEnvioImagem(ctxImagens(ana), { projetoId: ria.id, apontamentoId, ...img });
    await transferir(ini, img.conteudo);
    const { imagemId } = await confirmarEnvioImagem(ctxImagens(ana), { envioId: ini.envioId });

    const totalEventosAntes = Number((await consultar<{ total: string }>("SELECT count(*) AS total FROM cde.evento"))[0].total);

    const semAcesso = [obra, leitor, removido, outroProjeto, adminFora];
    for (const pessoa of semAcesso) {
      expect(await codigoDoErro(abrirProjeto(pessoa.em(), { projetoId: ria.id, tela: "APONTAMENTOS" }))).toBe(
        "NAO_ENCONTRADO",
      );
      expect(await codigoDoErro(listarApontamentos(pessoa.em(), { projetoId: ria.id }))).toBe("NAO_ENCONTRADO");
      expect(await codigoDoErro(abrirApontamento(pessoa.em(), { projetoId: ria.id, apontamentoId }))).toBe(
        "NAO_ENCONTRADO",
      );
      expect(await codigoDoErro(prepararNovoApontamento(pessoa.em(), { projetoId: ria.id }))).toBe("NAO_ENCONTRADO");
      expect(
        await codigoDoErro(
          criarApontamento(pessoa.em(), {
            projetoId: ria.id,
            disciplinaId: ria.disciplinas.ARQ,
            titulo: "Tentativa",
            pavimento: "Térreo",
            responsavelId: ana.usuario.id,
            prazo: "2027-01-20",
          }),
        ),
      ).toBe("NAO_ENCONTRADO");
      expect(
        await codigoDoErro(
          comentarApontamento(pessoa.em(), { projetoId: ria.id, apontamentoId, texto: "Invasão" }),
        ),
      ).toBe("NAO_ENCONTRADO");
      expect(
        await codigoDoErro(
          iniciarEnvioImagem(ctxImagens(pessoa), { projetoId: ria.id, apontamentoId, ...imagemDummy() }),
        ),
      ).toBe("NAO_ENCONTRADO");
      expect(
        await codigoDoErro(
          removerImagemApontamento(ctxImagens(pessoa), { projetoId: ria.id, apontamentoId, imagemId }),
        ),
      ).toBe("NAO_ENCONTRADO");
      expect(await contarApontamentosPendentes(pessoa.em(), { projetoId: ria.id })).toBe(0);

      const meus = await listarMeusProjetos(pessoa.em());
      const itemRia = meus.projetos.find(({ projeto }) => projeto.id === ria.id);
      if (itemRia) expect(itemRia.apontamentosPendentes).toBeNull();
    }

    // OBRA e LEITOR abrem documento publicado, mas `apontamentos` vem nulo (aba ausente)
    for (const pessoa of [obra, leitor]) {
      const aberto = await abrirDocumento(pessoa.em(), { projetoId: ria.id, documentoId: docPub.documento.id });
      expect(aberto.apontamentos).toBeNull();
      const proj = await abrirProjeto(pessoa.em(), { projetoId: ria.id });
      expect(proj.menu.some(({ tela }) => tela === "APONTAMENTOS")).toBe(false);
    }

    const totalEventosDepois = Number((await consultar<{ total: string }>("SELECT count(*) AS total FROM cde.evento"))[0].total);
    expect(totalEventosDepois).toBe(totalEventosAntes);
  });
});

describe("isolamento de WIP, liberações de pasta e ações sem permissão (C32, C33)", () => {
  it("liberação de pasta WIP não expõe apontamentos internos/selecionados e bloqueia criação/vínculo em WIP (C32)", async () => {
    const docWip = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-WIP2",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "WIP" }],
    });

    // Libera pasta WIP de ARQ para Edu (Estrutura)
    await unitOfWork.run(({ projetos }) =>
      projetos.salvarLiberacao({
        id: randomUUID(),
        projetoId: ria.id,
        disciplinaId: ria.disciplinas.ARQ,
        fase: null,
        pastaId: null,
        para: { tipo: "MEMBRO", id: edu.membroId },
        estados: ["WIP"],
        validoAte: null,
        liberadaPor: rafael.usuario.id,
        criadaEm: AGORA,
        encerradaEm: null,
      }),
    );

    // Ana cria apontamento INTERNO no WIP e apontamento EQUIPES_SELECIONADAS (só Hidrossanitário) avulso
    const { apontamentoId: internoWip } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docWip.documento.id,
      revisaoId: docWip.revisoes[0].id,
      titulo: "Segredo WIP",
      pavimento: "Ático Restrito",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-20",
      visibilidade: "INTERNO",
    });
    const { apontamentoId: soHid } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Só para Hidrossanitário",
      pavimento: "Subsolo Hid",
      responsavelId: bia.usuario.id,
      prazo: "2027-01-20",
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqHid],
    });

    // Edu vê o documento WIP pela liberação, MAS não vê nenhum dos dois apontamentos em nenhum lugar!
    const docParaEdu = await abrirDocumento(edu.em(), { projetoId: ria.id, documentoId: docWip.documento.id });
    expect(docParaEdu.revisoes).toHaveLength(1);
    expect(docParaEdu.apontamentos).toEqual([]);

    const listaEdu = await listarApontamentos(edu.em(), { projetoId: ria.id, filtros: { status: "TODOS" } });
    expect(listaEdu.itens).toEqual([]);

    const buscaEdu = await listarApontamentos(edu.em(), {
      projetoId: ria.id,
      filtros: { status: "TODOS", busca: "Segredo" },
    });
    expect(buscaEdu.itens).toEqual([]);

    expect(await codigoDoErro(abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId: internoWip }))).toBe(
      "NAO_ENCONTRADO",
    );
    expect(await codigoDoErro(abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId: soHid }))).toBe(
      "NAO_ENCONTRADO",
    );

    const prepEdu = await prepararNovoApontamento(edu.em(), { projetoId: ria.id });
    expect(prepEdu.pavimentos).not.toContain("Ático Restrito");
    expect(prepEdu.pavimentos).not.toContain("Subsolo Hid");

    // Edu recebe NEGADO ao tentar criar apontamento sobre a revisão WIP vista por liberação
    expect(
      await codigoDoErro(
        criarApontamento(edu.em(), {
          projetoId: ria.id,
          documentoId: docWip.documento.id,
          revisaoId: docWip.revisoes[0].id,
          titulo: "Tentativa em WIP liberado",
          pavimento: "Térreo",
          responsavelId: ana.usuario.id,
          prazo: "2027-01-20",
          visibilidade: "INTERNO",
        }),
      ),
    ).toBe("NEGADO");
  });

  it("equipe convidada (sem ser autor nem responsável) pode comentar, mas recebe NEGADO nas demais ações (C33)", async () => {
    const docComp = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-C33",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }],
    });

    // Ana cria apontamento visível para Estrutura (Edu) e Hidrossanitário (Bia); responsável é Edu
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Compatibilização geral",
      pavimento: "Térreo",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqEst, eqHid],
    });
    const img = imagemDummy();
    const ini = await iniciarEnvioImagem(ctxImagens(ana), { projetoId: ria.id, apontamentoId, ...img });
    await transferir(ini, img.conteudo);
    const { imagemId } = await confirmarEnvioImagem(ctxImagens(ana), { envioId: ini.envioId });

    // Bia (Hidrossanitário) vê e pode comentar
    const vistoPorBia = await abrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId });
    expect(vistoPorBia.allowedActions.comentar.permitida).toBe(true);
    expect(vistoPorBia.allowedActions.editar.permitida).toBe(false);
    expect(vistoPorBia.allowedActions.gerirVisibilidade.permitida).toBe(false);
    expect(vistoPorBia.allowedActions.resolver.permitida).toBe(false);
    expect(vistoPorBia.allowedActions.encerrar.permitida).toBe(false);
    await comentarApontamento(bia.em(), { projetoId: ria.id, apontamentoId, texto: "Ciente pelo hidro." });

    // Bia recebe NEGADO em todas as ações de mutação/gestão/status/imagem
    expect(
      await codigoDoErro(atualizarApontamento(bia.em(), { projetoId: ria.id, apontamentoId, titulo: "Alterado" })),
    ).toBe("NEGADO");
    expect(
      await codigoDoErro(
        vincularPranchaApontamento(bia.em(), {
          projetoId: ria.id,
          apontamentoId,
          documentoId: docComp.documento.id,
          revisaoId: docComp.revisoes[0].id,
        }),
      ),
    ).toBe("NEGADO");
    expect(
      await codigoDoErro(
        alterarVisibilidadeApontamento(bia.em(), {
          projetoId: ria.id,
          apontamentoId,
          visibilidade: "TODAS_EQUIPES",
        }),
      ),
    ).toBe("NEGADO");
    expect(await codigoDoErro(iniciarApontamento(bia.em(), { projetoId: ria.id, apontamentoId }))).toBe("NEGADO");
    expect(await codigoDoErro(resolverApontamento(bia.em(), { projetoId: ria.id, apontamentoId }))).toBe("NEGADO");
    expect(await codigoDoErro(encerrarApontamento(bia.em(), { projetoId: ria.id, apontamentoId }))).toBe("NEGADO");
    expect(
      await codigoDoErro(iniciarEnvioImagem(ctxImagens(bia), { projetoId: ria.id, apontamentoId, ...imagemDummy() })),
    ).toBe("NEGADO");
    expect(
      await codigoDoErro(removerImagemApontamento(ctxImagens(bia), { projetoId: ria.id, apontamentoId, imagemId })),
    ).toBe("NEGADO");

    // Resolve por Edu -> Bia ainda recebe NEGADO em reabrir e Edu recebe NEGADO em encerrar (só autor/coordenação)
    await resolverApontamento(edu.em(), { projetoId: ria.id, apontamentoId });
    expect(await codigoDoErro(reabrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId }))).toBe("NEGADO");
    expect(await codigoDoErro(encerrarApontamento(edu.em(), { projetoId: ria.id, apontamentoId }))).toBe("NEGADO");

    // Confere que o título e a imagem continuam intactos
    const conferencia = await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId });
    expect(conferencia.titulo).toBe("Compatibilização geral");
    expect(conferencia.imagens).toHaveLength(1);
    expect(conferencia.status).toBe("RESOLVIDO");
  });
});

describe("omissão de posição, documento relacionado invisível, URLs de imagem e troca de equipe (C34, C35, C36)", () => {
  it("omite posicao em revisão arquivada ou versão interna anterior e omite documentoRelacionado invisível (C34)", async () => {
    // Documento com R00 COMPARTILHADO contendo 2 versões internas (v1 e v2)
    const docComVersoes = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-V2",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO", versoes: [["PDF"], ["PDF"]] }],
    });
    const revV2 = docComVersoes.revisoes[0];
    const arqV1 = docComVersoes.arquivos.find((a) => a.versaoInterna === 1)!;

    // Documento com R00 COMPARTILHADO (depois arquivada) e R01 PUBLICADO
    const docComArquivada = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-ARQ",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }, { estado: "PUBLICADO" }],
    });
    // Documento relacionado que começa COMPARTILHADO e depois é arquivado (ficando sem revisão visível a Edu)
    const docRel = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-REL-OCULTO",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }],
    });

    // 1. Apontamento com pino na versão interna anterior v1 (visível a TODAS_EQUIPES)
    const { apontamentoId: apV1 } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docComVersoes.documento.id,
      revisaoId: revV2.id,
      titulo: "Marca na v1",
      pavimento: "Térreo",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "TODAS_EQUIPES",
      posicao: { tipo: "PRANCHA", arquivoId: arqV1.id, pagina: 1, x: 0.3, y: 0.3 },
      documentoRelacionadoId: docRel.documento.id,
    });

    // 2. Apontamento com pino na R00 (que será arquivada)
    const arqR00 = docComArquivada.arquivos.find((a) => a.revisaoId === docComArquivada.revisoes[0].id)!;
    const { apontamentoId: apArq } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docComArquivada.documento.id,
      revisaoId: docComArquivada.revisoes[0].id,
      titulo: "Marca na R00 arquivada",
      pavimento: "Térreo",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "TODAS_EQUIPES",
      posicao: { tipo: "PRANCHA", arquivoId: arqR00.id, pagina: 1, x: 0.5, y: 0.5 },
    });

    // Arquiva R00 do docComArquivada e a única revisão de docRel
    await consultar("UPDATE cde.revisao SET estado = 'ARQUIVADO' WHERE id = ANY($1)", [
      [docComArquivada.revisoes[0].id, docRel.revisoes[0].id],
    ]);

    // Ana (equipe de ARQ) e Rafael (coordenação) continuam vendo posicao e documentoRelacionado
    const v1ParaAna = await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: apV1 });
    expect(v1ParaAna.posicao).not.toBeNull();
    expect(v1ParaAna.documentoRelacionado?.documentoId).toBe(docRel.documento.id);

    const arqParaRafael = await abrirApontamento(rafael.em(), { projetoId: ria.id, apontamentoId: apArq });
    expect(arqParaRafael.posicao).not.toBeNull();

    // Edu (outra equipe) vê os apontamentos, MAS recebe `posicao: null` e `documentoRelacionado: null`!
    const v1ParaEdu = await abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId: apV1 });
    expect(v1ParaEdu.posicao).toBeNull();
    expect(v1ParaEdu.documentoRelacionado).toBeNull();

    const arqParaEdu = await abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId: apArq });
    expect(arqParaEdu.posicao).toBeNull();

    // Na listagem e no abrirDocumento também omite
    const listaEdu = await listarApontamentos(edu.em(), { projetoId: ria.id, filtros: { status: "TODOS" } });
    const itemV1 = listaEdu.itens.find((i) => i.id === apV1)!;
    expect(itemV1.temPosicaoVisivel).toBe(false);
    expect(itemV1.documentoRelacionado).toBeNull();

    const docParaEdu = await abrirDocumento(edu.em(), { projetoId: ria.id, documentoId: docComVersoes.documento.id });
    expect(docParaEdu.apontamentos?.find((a) => a.id === apV1)?.posicao).toBeNull();
  });

  it("URLs de imagem e upload respeitam escopo, inclusive se acesso é revogado antes da confirmação (C35)", async () => {
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Com anexo restrito",
      pavimento: "Térreo",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqEst],
    });

    // Ana anexa imagem; Edu vê a URL; Bia (fora do escopo) recebe NAO_ENCONTRADO
    const img1 = imagemDummy("anexo1.png");
    const ini1 = await iniciarEnvioImagem(ctxImagens(ana), { projetoId: ria.id, apontamentoId, ...img1 });
    await transferir(ini1, img1.conteudo);
    await confirmarEnvioImagem(ctxImagens(ana), { envioId: ini1.envioId });

    const detalheEdu = await abrirApontamento(
      { ...edu.em(), armazenamento: storage.aberto().storage },
      { projetoId: ria.id, apontamentoId },
    );
    expect(detalheEdu.imagens).toHaveLength(1);
    expect(detalheEdu.imagens[0].url).toContain("http://");

    expect(
      await codigoDoErro(
        abrirApontamento({ ...bia.em(), armazenamento: storage.aberto().storage }, { projetoId: ria.id, apontamentoId }),
      ),
    ).toBe("NAO_ENCONTRADO");
    expect(
      await codigoDoErro(iniciarEnvioImagem(ctxImagens(bia), { projetoId: ria.id, apontamentoId, ...imagemDummy() })),
    ).toBe("NAO_ENCONTRADO");

    // Edu (responsável) inicia upload e sobe arquivo, mas Ana remove Estrutura do apontamento antes de confirmar -> NAO_ENCONTRADO!
    const img2 = imagemDummy("anexo2.png");
    const iniEdu = await iniciarEnvioImagem(ctxImagens(edu), { projetoId: ria.id, apontamentoId, ...img2 });
    await transferir(iniEdu, img2.conteudo);

    await alterarVisibilidadeApontamento(ana.em(), {
      projetoId: ria.id,
      apontamentoId,
      visibilidade: "INTERNO",
      novoResponsavelId: ana.usuario.id,
    });

    expect(await codigoDoErro(confirmarEnvioImagem(ctxImagens(edu), { envioId: iniEdu.envioId }))).toBe(
      "NAO_ENCONTRADO",
    );
  });

  it("trocar a equipe da disciplina transfere imediatamente acesso e gestão dos apontamentos (C36)", async () => {
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.PAI,
      titulo: "Interno de Paisagismo",
      pavimento: "Térreo",
      responsavelId: rafael.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });

    // Antes da troca: Ana (eqArq, dona de PAI) vê e gere; Bia (eqHid) não vê
    expect((await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId })).allowedActions.gerirVisibilidade.permitida).toBe(true);
    expect(await codigoDoErro(abrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId }))).toBe("NAO_ENCONTRADO");

    // Coordenação transfere PAI de eqArq para eqHid
    const discPai = (await unitOfWork.run(({ projetos }) => projetos.disciplinas(ria.id))).find(
      (d) => d.id === ria.disciplinas.PAI,
    )!;
    await alterarDisciplina(rafael.em(), {
      projetoId: ria.id,
      disciplinaId: discPai.id,
      origem: { codigo: discPai.codigo, nome: discPai.nome, equipeId: discPai.equipeId },
      codigo: discPai.codigo,
      nome: discPai.nome,
      equipeId: eqHid,
    });

    // Imediatamente após a troca: Ana perde acesso ao INTERNO; Bia passa a ver e gerir!
    expect(await codigoDoErro(abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId }))).toBe("NAO_ENCONTRADO");
    const abertoPorBia = await abrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId });
    expect(abertoPorBia.allowedActions.gerirVisibilidade.permitida).toBe(true);
    await alterarVisibilidadeApontamento(bia.em(), {
      projetoId: ria.id,
      apontamentoId,
      visibilidade: "TODAS_EQUIPES",
    });
    expect((await abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId })).visibilidade).toBe("TODAS_EQUIPES");
  });
});
