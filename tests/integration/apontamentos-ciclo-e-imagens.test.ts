import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import { chaveDefinitivaDeImagem } from "@/core/domain/apontamento";
import { ErroDeDominio } from "@/core/domain/erros";
import { abrirApontamento } from "@/core/use-cases/abrir-apontamento";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import {
  encerrarApontamento,
  iniciarApontamento,
  reabrirApontamento,
  resolverApontamento,
} from "@/core/use-cases/alterar-status-apontamento";
import { alterarVisibilidadeApontamento } from "@/core/use-cases/alterar-visibilidade-apontamento";
import { atualizarApontamento } from "@/core/use-cases/atualizar-apontamento";
import { comentarApontamento } from "@/core/use-cases/comentar-apontamento";
import { consultarAuditoria } from "@/core/use-cases/consultar-auditoria";
import { contarApontamentosPendentes } from "@/core/use-cases/contar-apontamentos";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { confirmarEnvioImagem, iniciarEnvioImagem } from "@/core/use-cases/enviar-imagem-apontamento";
import { listarApontamentos } from "@/core/use-cases/listar-apontamentos";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { prepararNovoApontamento } from "@/core/use-cases/preparar-novo-apontamento";
import { removerImagemApontamento } from "@/core/use-cases/remover-imagem-apontamento";
import { vincularPranchaApontamento } from "@/core/use-cases/vincular-prancha-apontamento";
import { AGORA, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { LIMITES, resumo, transferir, usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento } from "./apoio/documentos";
import { caindoNoEvento } from "./apoio/fluxo";

const { consultar, unitOfWork, cenario } = usarBancoDeTeste();
const storage = usarArmazenamento();

const MB = 1024 * 1024;
const LIMITES_IMAGENS = { tamanhoMaximo: 10 * MB, maximoPorApontamento: 10 };

const codigoDoErro = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.codigo : erro),
  );

let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let eqArq: string;
let eqEst: string;
let eqHid: string;
let rafael: Pessoa;
let ana: Pessoa;
let edu: Pessoa;
let bia: Pessoa;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  ipe = await cenario.projeto("IPE");
  eqArq = (await cenario.equipe(ria, "Arquitetura", ["ARQ"])).id;
  eqEst = (await cenario.equipe(ria, "Estrutura", ["EST"])).id;
  eqHid = (await cenario.equipe(ria, "Hidrossanitário", ["HID"])).id;
  rafael = ria.coordenador;
  ana = await cenario.membro(ria, "ana-arq", "PROJETISTA", eqArq);
  edu = await cenario.membro(ria, "edu-est", "PROJETISTA", eqEst);
  bia = await cenario.membro(ria, "bia-hid", "PROJETISTA", eqHid);
});

const contextoDeImagens = (
  pessoa: Pessoa,
  {
    agora = AGORA,
    limitesDeArquivos = LIMITES,
    limitesDeImagens = LIMITES_IMAGENS,
  }: {
    agora?: Date;
    limitesDeArquivos?: typeof LIMITES;
    limitesDeImagens?: typeof LIMITES_IMAGENS;
  } = {},
) => ({
  ...pessoa.em(agora),
  armazenamento: storage.aberto().storage,
  limitesDeArquivos,
  limitesDeImagens,
});

const imagemCom = (nomeOriginal: string, conteudo: Buffer | string = Buffer.from(`png-${randomUUID()}`)) => ({
  nomeOriginal,
  tamanho: Buffer.byteLength(conteudo),
  sha256: resumo("sha256", conteudo),
  md5: resumo("md5", conteudo),
  conteudo,
});

const anexarImagem = async (pessoa: Pessoa, projetoId: string, apontamentoId: string, nome = "detalhe.png") => {
  const img = imagemCom(nome);
  const ctx = contextoDeImagens(pessoa);
  const iniciado = await iniciarEnvioImagem(ctx, {
    projetoId,
    apontamentoId,
    nomeOriginal: img.nomeOriginal,
    tamanho: img.tamanho,
    sha256: img.sha256,
    md5: img.md5,
  });
  const resp = await transferir(iniciado, img.conteudo);
  expect(resp.ok).toBe(true);
  return { iniciado, confirmado: await confirmarEnvioImagem(ctx, { envioId: iniciado.envioId }), img };
};

describe("ciclo completo de apontamentos, visibilidade e vínculo posterior (C18, C19, C20)", () => {
  it("cria, edita, vincula prancha, altera visibilidade, muda status, reabre, comenta e desfaz tudo se o evento falhar (C18)", async () => {
    const doc = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-F001",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }, { estado: "WIP" }],
    });
    const revCompartilhada = doc.revisoes[0];
    const arqPdf = doc.arquivos.find((a) => a.revisaoId === revCompartilhada.id)!;

    // 1. Criar avulso
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Verificar cota do shaft",
      descricao: "Conferir abertura com estrutura",
      pavimento: "Térreo",
      local: "Eixo B3",
      prioridade: "ALTA",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-20",
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqEst],
    });

    // 2. Editar campos
    await atualizarApontamento(ana.em(diasDepois(1)), {
      projetoId: ria.id,
      apontamentoId,
      titulo: "Cota do shaft revisada",
      local: "Eixo B4",
      prioridade: "MEDIA",
    });

    // 3. Vincular prancha posterior + pino
    await vincularPranchaApontamento(ana.em(diasDepois(1)), {
      projetoId: ria.id,
      apontamentoId,
      documentoId: doc.documento.id,
      revisaoId: revCompartilhada.id,
      posicao: { tipo: "PRANCHA", arquivoId: arqPdf.id, pagina: 1, x: 0.4, y: 0.6 },
    });

    // 4. Alterar visibilidade (adicionar Hidrossanitário)
    await alterarVisibilidadeApontamento(ana.em(diasDepois(1)), {
      projetoId: ria.id,
      apontamentoId,
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqEst, eqHid],
    });

    // 5. Comentar (por equipe convidada que vê o apontamento)
    const { comentarioId } = await comentarApontamento(bia.em(diasDepois(1)), {
      projetoId: ria.id,
      apontamentoId,
      texto: "Hidrossanitário vai ajustar o ramal.",
    });

    // 6. Iniciar -> Resolver (com revisão do documento) -> Encerrar -> Reabrir
    await iniciarApontamento(edu.em(diasDepois(2)), { projetoId: ria.id, apontamentoId });
    await resolverApontamento(edu.em(diasDepois(2)), {
      projetoId: ria.id,
      apontamentoId,
      resolvidoNaRevisaoId: revCompartilhada.id,
    });
    const resolvido = await abrirApontamento(ana.em(diasDepois(2)), { projetoId: ria.id, apontamentoId });
    expect(resolvido.status).toBe("RESOLVIDO");
    expect(resolvido.resolvidoNaRevisao?.revisaoId).toBe(revCompartilhada.id);

    await encerrarApontamento(ana.em(diasDepois(3)), { projetoId: ria.id, apontamentoId });
    const encerrado = await abrirApontamento(ana.em(diasDepois(3)), { projetoId: ria.id, apontamentoId });
    expect(encerrado.status).toBe("ENCERRADO");
    expect(await codigoDoErro(atualizarApontamento(ana.em(diasDepois(3)), { projetoId: ria.id, apontamentoId, titulo: "Bloqueado" }))).toBe("CONFLITO");
    expect(await codigoDoErro(comentarApontamento(ana.em(diasDepois(3)), { projetoId: ria.id, apontamentoId, texto: "Bloqueado" }))).toBe("CONFLITO");

    await reabrirApontamento(rafael.em(diasDepois(4)), { projetoId: ria.id, apontamentoId });
    const reaberto = await abrirApontamento(rafael.em(diasDepois(4)), { projetoId: ria.id, apontamentoId });
    expect(reaberto).toMatchObject({
      titulo: "Cota do shaft revisada",
      local: "Eixo B4",
      prioridade: "MEDIA",
      status: "EM_ANDAMENTO",
      resolvidoNaRevisao: null,
      documentoId: doc.documento.id,
      revisaoId: revCompartilhada.id,
      posicao: { tipo: "PRANCHA", arquivoId: arqPdf.id, pagina: 1, x: 0.4, y: 0.6 },
    });
    expect(reaberto.comentarios.map((c) => c.id)).toEqual([comentarioId]);

    // 7. Confere eventos gravados
    const tipos = (
      await consultar<{ tipo: string }>(
        "SELECT tipo FROM cde.evento WHERE alvo_tipo = 'APONTAMENTO' AND alvo_id = $1 ORDER BY id",
        [apontamentoId],
      )
    ).map((r) => r.tipo);
    expect(tipos).toEqual([
      "APONTAMENTO_CRIADO",
      "APONTAMENTO_ATUALIZADO",
      "APONTAMENTO_PRANCHA_VINCULADA",
      "APONTAMENTO_VISIBILIDADE_ALTERADA",
      "APONTAMENTO_COMENTADO",
      "APONTAMENTO_STATUS_ALTERADO",
      "APONTAMENTO_STATUS_ALTERADO",
      "APONTAMENTO_STATUS_ALTERADO",
      "APONTAMENTO_REABERTO",
    ]);

    // 8. Atomicidade: falha no evento desfaz alteração no banco
    const uowQuebrada = caindoNoEvento(unitOfWork);
    await expect(
      atualizarApontamento({ ...ana.em(diasDepois(5)), unitOfWork: uowQuebrada }, {
        projetoId: ria.id,
        apontamentoId,
        titulo: "Não deve persistir",
      }),
    ).rejects.toThrow("caiu");
    const depoisDaFalha = await abrirApontamento(ana.em(diasDepois(5)), { projetoId: ria.id, apontamentoId });
    expect(depoisDaFalha.titulo).toBe("Cota do shaft revisada");
  });

  it("alterar visibilidade atualiza equipes visíveis e protege o responsável atual (C19)", async () => {
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Ajuste de viga",
      pavimento: "1º Pavimento",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqEst],
    });

    // Estrutura vê; Hidrossanitário não vê
    expect((await abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId })).id).toBe(apontamentoId);
    expect(await codigoDoErro(abrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId }))).toBe("NAO_ENCONTRADO");

    // Adiciona Hidrossanitário -> passa a ver
    await alterarVisibilidadeApontamento(ana.em(), {
      projetoId: ria.id,
      apontamentoId,
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqEst, eqHid],
    });
    expect((await abrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId })).id).toBe(apontamentoId);

    // Remover equipe do responsável atual (Estrutura) sem trocar responsável -> CONFLITO
    expect(
      await codigoDoErro(
        alterarVisibilidadeApontamento(ana.em(), {
          projetoId: ria.id,
          apontamentoId,
          visibilidade: "EQUIPES_SELECIONADAS",
          equipesVisiveisIds: [eqHid],
        }),
      ),
    ).toBe("CONFLITO");

    // Remover Estrutura informando novo responsável elegível (Bia) -> funciona e Estrutura perde acesso
    await alterarVisibilidadeApontamento(ana.em(), {
      projetoId: ria.id,
      apontamentoId,
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [eqHid],
      novoResponsavelId: bia.usuario.id,
    });
    expect(await codigoDoErro(abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId }))).toBe("NAO_ENCONTRADO");
    const abertoPorBia = await abrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId });
    expect(abertoPorBia.responsavel.id).toBe(bia.usuario.id);
    expect(abertoPorBia.equipesVisiveis.map((e) => e.id)).toEqual([eqHid]);

    // Remover todas as outras equipes normaliza para INTERNO (trocando responsável para Ana)
    const normalizado = await alterarVisibilidadeApontamento(ana.em(), {
      projetoId: ria.id,
      apontamentoId,
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [],
      novoResponsavelId: ana.usuario.id,
    });
    expect(normalizado.visibilidade).toBe("INTERNO");
    expect(normalizado.equipesVisiveisIds).toEqual([]);
    expect(await codigoDoErro(abrirApontamento(bia.em(), { projetoId: ria.id, apontamentoId }))).toBe("NAO_ENCONTRADO");
  });

  it("vincular prancha posterior expõe apontamento no documento e recusa WIP quando já visível a outras equipes (C20)", async () => {
    const docArq = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-F002",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }, { estado: "WIP" }],
    });
    const docEst = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.EST,
      chavePrancha: "EST-EX-PL-F001",
      autorId: edu.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }],
    });

    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Pendência de fachada",
      pavimento: "Cobertura",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-30",
      visibilidade: "TODAS_EQUIPES",
    });

    // Disciplina diferente -> CONFLITO
    expect(
      await codigoDoErro(
        vincularPranchaApontamento(ana.em(), {
          projetoId: ria.id,
          apontamentoId,
          documentoId: docEst.documento.id,
          revisaoId: docEst.revisoes[0].id,
        }),
      ),
    ).toBe("CONFLITO");

    // Revisão WIP em apontamento visível a outras equipes -> CONFLITO (Invariante 2)
    expect(
      await codigoDoErro(
        vincularPranchaApontamento(ana.em(), {
          projetoId: ria.id,
          apontamentoId,
          documentoId: docArq.documento.id,
          revisaoId: docArq.revisoes[1].id,
        }),
      ),
    ).toBe("CONFLITO");

    // Revisão COMPARTILHADO da mesma disciplina -> sucesso e aparece em abrirDocumento
    const pdfComp = docArq.arquivos.find((a) => a.revisaoId === docArq.revisoes[0].id)!;
    await vincularPranchaApontamento(ana.em(), {
      projetoId: ria.id,
      apontamentoId,
      documentoId: docArq.documento.id,
      revisaoId: docArq.revisoes[0].id,
      posicao: { tipo: "PRANCHA", arquivoId: pdfComp.id, pagina: 1, x: 0.25, y: 0.75 },
    });

    const docAberto = await abrirDocumento(edu.em(), { projetoId: ria.id, documentoId: docArq.documento.id });
    expect(docAberto.apontamentos?.map((a) => ({ id: a.id, relacao: a.relacao, posicao: a.posicao }))).toEqual([
      {
        id: apontamentoId,
        relacao: "ORIGEM",
        posicao: { tipo: "PRANCHA", arquivoId: pdfComp.id, pagina: 1, x: 0.25, y: 0.75 },
      },
    ]);

    // Tentar vincular novamente -> CONFLITO
    expect(
      await codigoDoErro(
        vincularPranchaApontamento(ana.em(), {
          projetoId: ria.id,
          apontamentoId,
          documentoId: docArq.documento.id,
          revisaoId: docArq.revisoes[0].id,
        }),
      ),
    ).toBe("CONFLITO");
  });
});

describe("imagens em 2 fases e remoção (C21, C22)", () => {
  it("anexa imagem em avulso e em prancha, confere ETag/tamanho, aplica limites e soma em espacoEmUso (C21)", async () => {
    const doc = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-IMG1",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }],
    });
    const { apontamentoId: avulsoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Print avulso",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-22",
    });
    const { apontamentoId: pranchaId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: doc.documento.id,
      revisaoId: doc.revisoes[0].id,
      titulo: "Print prancha",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-22",
    });

    const espacoAntes = await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(AGORA));

    const { iniciado: ini1, confirmado: conf1, img: img1 } = await anexarImagem(ana, ria.id, avulsoId, "foto1.png");
    const { confirmado: conf2, img: img2 } = await anexarImagem(ana, ria.id, pranchaId, "foto2.webp");

    // Objeto promovido para chave definitiva
    const chave1 = chaveDefinitivaDeImagem({ id: ini1.envioId, projetoId: ria.id });
    expect(await storage.aberto().storage.getObjectMetadata(chave1)).toEqual({
      tamanho: img1.tamanho,
      etag: img1.md5,
    });
    expect(conf1.formato).toBe("PNG");
    expect(conf2.formato).toBe("WEBP");
    expect(conf1.url).toContain("http://");

    const espacoDepois = await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(AGORA));
    expect(espacoDepois - espacoAntes).toBe(img1.tamanho + img2.tamanho);

    // Formato fora de PNG/JPEG/WEBP -> INVALIDO
    const bmp = imagemCom("invalida.bmp");
    expect(
      await codigoDoErro(
        iniciarEnvioImagem(contextoDeImagens(ana), {
          projetoId: ria.id,
          apontamentoId: avulsoId,
          nomeOriginal: bmp.nomeOriginal,
          tamanho: bmp.tamanho,
          sha256: bmp.sha256,
          md5: bmp.md5,
        }),
      ),
    ).toBe("INVALIDO");

    // Tamanho acima do limite configurado -> INVALIDO
    const grande = imagemCom("grande.jpg", Buffer.alloc(2048));
    expect(
      await codigoDoErro(
        iniciarEnvioImagem(
          contextoDeImagens(ana, { limitesDeImagens: { tamanhoMaximo: 1024, maximoPorApontamento: 10 } }),
          {
            projetoId: ria.id,
            apontamentoId: avulsoId,
            nomeOriginal: grande.nomeOriginal,
            tamanho: grande.tamanho,
            sha256: grande.sha256,
            md5: grande.md5,
          },
        ),
      ),
    ).toBe("INVALIDO");

    // Espaço global esgotado -> CONFLITO
    const pequena = imagemCom("pequena.png", Buffer.alloc(500));
    expect(
      await codigoDoErro(
        iniciarEnvioImagem(
          contextoDeImagens(ana, {
            limitesDeArquivos: { tamanhoMaximo: 10 * MB, espacoTotal: espacoDepois + 100 },
          }),
          {
            projetoId: ria.id,
            apontamentoId: avulsoId,
            nomeOriginal: pequena.nomeOriginal,
            tamanho: pequena.tamanho,
            sha256: pequena.sha256,
            md5: pequena.md5,
          },
        ),
      ),
    ).toBe("CONFLITO");

    // Conteúdo gravado no pendente diferente do declarado -> CONFLITO na confirmação
    const adulterada = imagemCom("adulterada.png", Buffer.from("conteudo-original"));
    const iniAdulterada = await iniciarEnvioImagem(contextoDeImagens(ana), {
      projetoId: ria.id,
      apontamentoId: avulsoId,
      nomeOriginal: adulterada.nomeOriginal,
      tamanho: adulterada.tamanho,
      sha256: adulterada.sha256,
      md5: adulterada.md5,
    });
    const outroConteudo = Buffer.from("outro-conteudo-xx");
    await storage.aberto().emDisco.gravar(`pendentes/imagens/${iniAdulterada.envioId}`, Readable.from([outroConteudo]), {
      tamanho: outroConteudo.length,
      etag: resumo("md5", outroConteudo),
      tipoDeConteudo: "image/png",
      nomeParaDownload: null,
    });
    expect(
      await codigoDoErro(confirmarEnvioImagem(contextoDeImagens(ana), { envioId: iniAdulterada.envioId })),
    ).toBe("CONFLITO");

    // Limite de 10 imagens por apontamento (já tem 1 em avulsoId; anexa mais 9, a 11ª falha com CONFLITO)
    for (let i = 2; i <= 10; i++) {
      await anexarImagem(ana, ria.id, avulsoId, `img-${i}.jpeg`);
    }
    const decimaPrimeira = imagemCom("img-11.png");
    expect(
      await codigoDoErro(
        iniciarEnvioImagem(contextoDeImagens(ana), {
          projetoId: ria.id,
          apontamentoId: avulsoId,
          nomeOriginal: decimaPrimeira.nomeOriginal,
          tamanho: decimaPrimeira.tamanho,
          sha256: decimaPrimeira.sha256,
          md5: decimaPrimeira.md5,
        }),
      ),
    ).toBe("CONFLITO");
  });

  it("remove imagem liberando storage e espacoEmUso, grava evento e bloqueia quando ENCERRADO (C22)", async () => {
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Com duas fotos",
      pavimento: "Subsolo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-22",
    });

    const espacoBase = await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(AGORA));
    const foto1 = await anexarImagem(ana, ria.id, apontamentoId, "errada.png");
    const foto2 = await anexarImagem(ana, ria.id, apontamentoId, "certa.png");

    const espacoComDuas = await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(AGORA));
    expect(espacoComDuas - espacoBase).toBe(foto1.img.tamanho + foto2.img.tamanho);

    await removerImagemApontamento(
      { ...ana.em(), armazenamento: storage.aberto().storage },
      { projetoId: ria.id, apontamentoId, imagemId: foto1.confirmado.imagemId },
    );

    const chaveRemovida = chaveDefinitivaDeImagem({ id: foto1.iniciado.envioId, projetoId: ria.id });
    expect(await storage.aberto().storage.getObjectMetadata(chaveRemovida)).toBeNull();

    const espacoAposRemover = await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(AGORA));
    expect(espacoAposRemover - espacoBase).toBe(foto2.img.tamanho);

    const eventos = await consultar<{ tipo: string }>(
      "SELECT tipo FROM cde.evento WHERE alvo_id = $1 AND tipo = 'APONTAMENTO_IMAGEM_REMOVIDA'",
      [apontamentoId],
    );
    expect(eventos).toHaveLength(1);

    // Encerra e tenta remover a segunda imagem -> CONFLITO
    await encerrarApontamento(ana.em(), { projetoId: ria.id, apontamentoId });
    expect(
      await codigoDoErro(
        removerImagemApontamento(
          { ...ana.em(), armazenamento: storage.aberto().storage },
          { projetoId: ria.id, apontamentoId, imagemId: foto2.confirmado.imagemId },
        ),
      ),
    ).toBe("CONFLITO");
  });
});

describe("documento relacionado, filtros, paginação, contadores e auditoria (C23, C28, C29)", () => {
  it("valida documento relacionado e exibe apontamento avulso na aba do documento relacionado (C23)", async () => {
    const docPrincipal = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-P001",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }],
    });
    const docSoWip = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-WIP1",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "WIP" }],
    });
    const docRelacionado = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.EST,
      chavePrancha: "EST-EX-PL-REL1",
      autorId: edu.usuario.id,
      revisoes: [{ estado: "PUBLICADO" }],
    });
    const docOutroProjeto = await gravarDocumento(unitOfWork, {
      projetoId: ipe.id,
      disciplinaId: ipe.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-IPE1",
      autorId: ipe.coordenador.usuario.id,
      revisoes: [{ estado: "PUBLICADO" }],
    });

    // Documento só em WIP -> INVALIDO
    expect(
      await codigoDoErro(
        criarApontamento(ana.em(), {
          projetoId: ria.id,
          disciplinaId: ria.disciplinas.ARQ,
          titulo: "Rel WIP",
          pavimento: "Térreo",
          responsavelId: ana.usuario.id,
          prazo: "2027-01-25",
          documentoRelacionadoId: docSoWip.documento.id,
        }),
      ),
    ).toBe("INVALIDO");

    // Mesmo documento principal -> INVALIDO
    expect(
      await codigoDoErro(
        criarApontamento(ana.em(), {
          projetoId: ria.id,
          documentoId: docPrincipal.documento.id,
          revisaoId: docPrincipal.revisoes[0].id,
          titulo: "Mesmo doc",
          pavimento: "Térreo",
          responsavelId: ana.usuario.id,
          prazo: "2027-01-25",
          documentoRelacionadoId: docPrincipal.documento.id,
        }),
      ),
    ).toBe("INVALIDO");

    // Documento de outro projeto -> INVALIDO
    expect(
      await codigoDoErro(
        criarApontamento(ana.em(), {
          projetoId: ria.id,
          disciplinaId: ria.disciplinas.ARQ,
          titulo: "Outro projeto",
          pavimento: "Térreo",
          responsavelId: ana.usuario.id,
          prazo: "2027-01-25",
          documentoRelacionadoId: docOutroProjeto.documento.id,
        }),
      ),
    ).toBe("INVALIDO");

    // Avulso com documento relacionado válido -> aparece no abrirDocumento do relacionado
    const { apontamentoId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Compatibilizar pilar P12",
      pavimento: "Subsolo",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "TODAS_EQUIPES",
      documentoRelacionadoId: docRelacionado.documento.id,
    });

    const abertoRel = await abrirDocumento(edu.em(), { projetoId: ria.id, documentoId: docRelacionado.documento.id });
    expect(abertoRel.apontamentos).toEqual([
      expect.objectContaining({ id: apontamentoId, relacao: "RELACIONADO", titulo: "Compatibilizar pilar P12" }),
    ]);
  });

  it("combina filtros, pagina sem repetir/pular e isola pavimentosUsados por escopo (C28)", async () => {
    const doc = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      chavePrancha: "ARQ-EX-PL-FILT",
      autorId: ana.usuario.id,
      revisoes: [{ estado: "COMPARTILHADO" }],
    });

    // Cria 7 apontamentos variados para testar combinação de filtros + paginação
    const a1 = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Vencido secreto",
      pavimento: "Mezanino Secreto",
      prioridade: "ALTA",
      responsavelId: ana.usuario.id,
      prazo: "2026-12-01", // vencido em relação a AGORA (2026-12-10? Vamos conferir com contexto.agora)
      visibilidade: "INTERNO",
    });
    const a2 = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: doc.documento.id,
      revisaoId: doc.revisoes[0].id,
      titulo: "Com prancha alta",
      pavimento: "Térreo",
      prioridade: "ALTA",
      responsavelId: edu.usuario.id,
      prazo: "2026-01-01", // certamente vencido
      visibilidade: "TODAS_EQUIPES",
    });
    const a3 = await criarApontamento(edu.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.EST,
      titulo: "Avulso estrutura baixa",
      pavimento: "Garagem G2",
      prioridade: "BAIXA",
      responsavelId: edu.usuario.id,
      prazo: "2028-05-01",
      visibilidade: "TODAS_EQUIPES",
    });
    const a4 = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Encerrado antigo",
      pavimento: "Cobertura",
      prioridade: "MEDIA",
      responsavelId: ana.usuario.id,
      prazo: "2026-01-05",
      visibilidade: "TODAS_EQUIPES",
    });
    await encerrarApontamento(ana.em(), { projetoId: ria.id, apontamentoId: a4.apontamentoId });

    // Filtro por disciplina + prioridade + vinculo + busca
    const filtrado = await listarApontamentos(rafael.em(new Date("2027-01-15T15:00:00Z")), {
      projetoId: ria.id,
      filtros: {
        status: "VENCIDOS",
        disciplinaId: ria.disciplinas.ARQ,
        prioridade: "ALTA",
        vinculo: "COM_PRANCHA",
        busca: "prancha",
      },
    });
    expect(filtrado.itens.map((i) => i.id)).toEqual([a2.apontamentoId]);
    expect(filtrado.itens[0].estaVencido).toBe(true);

    // Paginação de 2 em 2 (status TODOS): sem repetir nem pular
    const p1 = await listarApontamentos(rafael.em(), {
      projetoId: ria.id,
      filtros: { status: "TODOS" },
      pagina: 1,
      porPagina: 2,
    });
    const p2 = await listarApontamentos(rafael.em(), {
      projetoId: ria.id,
      filtros: { status: "TODOS" },
      pagina: 2,
      porPagina: 2,
    });
    const idsPaginados = [...p1.itens, ...p2.itens].map((i) => i.id);
    expect(p1.total).toBe(4);
    expect(new Set(idsPaginados)).toEqual(new Set([a1.apontamentoId, a2.apontamentoId, a3.apontamentoId, a4.apontamentoId]));

    // pavimentosUsados não vaza "Mezanino Secreto" (INTERNO de ARQ) para Edu (EST)
    const prepAna = await prepararNovoApontamento(ana.em(), { projetoId: ria.id });
    const prepEdu = await prepararNovoApontamento(edu.em(), { projetoId: ria.id });
    expect(prepAna.pavimentos).toContain("Mezanino Secreto");
    expect(prepAna.pavimentos).toContain("Garagem G2");
    expect(prepEdu.pavimentos).not.toContain("Mezanino Secreto");
    expect(prepEdu.pavimentos).toContain("Garagem G2");
  });

  it("contadores no menu e Meus projetos batem com pendentes e auditoria descreve grupo APONTAMENTOS (C29)", async () => {
    // 1. ABERTO sob responsabilidade de Ana (conta para Ana)
    const { apontamentoId: abertoAna } = await criarApontamento(rafael.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Aberto da Ana",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-20",
      visibilidade: "TODAS_EQUIPES",
    });

    // 2. EM_ANDAMENTO sob responsabilidade de Ana (conta para Ana)
    const { apontamentoId: andamentoAna } = await criarApontamento(edu.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Andamento da Ana",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-21",
      visibilidade: "TODAS_EQUIPES",
    });
    await iniciarApontamento(ana.em(), { projetoId: ria.id, apontamentoId: andamentoAna });

    // 3. RESOLVIDO criado por Ana (responsável Edu) -> conta para Ana (aguardando encerramento), NÃO para Edu
    const { apontamentoId: resolvidoPorEdu } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Resolvido aguardando Ana",
      pavimento: "Térreo",
      responsavelId: edu.usuario.id,
      prazo: "2027-01-22",
      visibilidade: "TODAS_EQUIPES",
    });
    await resolverApontamento(edu.em(), { projetoId: ria.id, apontamentoId: resolvidoPorEdu });

    // 4. ENCERRADO -> não conta para ninguém
    const { apontamentoId: encerrado } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Encerrado",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-22",
      visibilidade: "TODAS_EQUIPES",
    });
    await encerrarApontamento(ana.em(), { projetoId: ria.id, apontamentoId: encerrado });

    // Ana tem 3 pendentes (abertoAna + andamentoAna + resolvidoPorEdu); Edu tem 0; Rafael tem 0
    expect(await contarApontamentosPendentes(ana.em(), { projetoId: ria.id })).toBe(3);
    expect(await contarApontamentosPendentes(edu.em(), { projetoId: ria.id })).toBe(0);

    const menuAna = (await abrirProjeto(ana.em(), { projetoId: ria.id })).menu.find(
      ({ tela }) => tela === "APONTAMENTOS",
    );
    expect(menuAna).toEqual({ tela: "APONTAMENTOS", nome: "Apontamentos", contagem: 3 });

    const meusProjetosAna = await listarMeusProjetos(ana.em());
    expect(meusProjetosAna.projetos.find(({ projeto }) => projeto.id === ria.id)?.apontamentosPendentes).toBe(3);

    // Após Ana encerrar o resolvido e resolver o aberto, contador cai para 1 (só andamentoAna)
    await encerrarApontamento(ana.em(), { projetoId: ria.id, apontamentoId: resolvidoPorEdu });
    await resolverApontamento(ana.em(), { projetoId: ria.id, apontamentoId: abertoAna });
    expect(await contarApontamentosPendentes(ana.em(), { projetoId: ria.id })).toBe(1);
    expect(
      (await abrirProjeto(ana.em(), { projetoId: ria.id })).menu.find(({ tela }) => tela === "APONTAMENTOS")?.contagem,
    ).toBe(1);

    // Auditoria no grupo APONTAMENTOS traz eventos legíveis
    const auditoria = await consultarAuditoria(rafael.em(), {
      projetoId: ria.id,
      parametros: { grupo: "apontamentos" },
    });
    expect(auditoria.total).toBeGreaterThanOrEqual(7);
    expect(auditoria.registros.every((r) => r.grupo === "APONTAMENTOS")).toBe(true);
    expect(auditoria.registros.some((r) => r.acao === "Criou apontamento" && r.alvo.includes("Aberto da Ana"))).toBe(
      true,
    );
  });
});
