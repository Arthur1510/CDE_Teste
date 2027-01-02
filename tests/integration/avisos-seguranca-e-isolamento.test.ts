import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { enderecoDoDestino, enderecoDosAvisos } from "@/app/(sessao)/p/[projetoId]/avisos/endereco";
import type { VisibilidadeDoApontamento } from "@/core/domain/apontamento";
import { TIPOS_DE_AVISO, type AlvosDoAviso, type AvisoAgrupado, type TipoDeAviso } from "@/core/domain/aviso";
import { ErroDeDominio, naoEncontrado } from "@/core/domain/erros";
import type { LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import { podeVerVersoesInternas } from "@/core/domain/policies";
import type { Submissao } from "@/core/domain/submissao";
import { escopoDeApontamentos, podeVer, podeVerApontamento } from "@/core/domain/visibilidade";
import type { MensagemDeEmail } from "@/core/ports/email-gateway";
import { liberarAcesso, removerAcesso } from "@/core/use-cases/acesso-a-pasta";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { alterarVisibilidadeApontamento } from "@/core/use-cases/alterar-visibilidade-apontamento";
import { comentarApontamento } from "@/core/use-cases/comentar-apontamento";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { enviarResumoDiario } from "@/core/use-cases/enviar-resumo-diario";
import { alterarDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { listarAvisos, type AvisoListado } from "@/core/use-cases/listar-avisos";
import { marcarAvisoLido, marcarTodosOsAvisosLidos } from "@/core/use-cases/marcar-avisos-lidos";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { criarSubpasta } from "@/core/use-cases/organizar-subpastas";
import { AGORA, diasDepois, type Pessoa } from "../apoio/cenario";
import { usarAvisos } from "./apoio/avisos";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento, lerEscopo, type DocumentoGravado, type RevisaoAGravar } from "./apoio/documentos";
import { recusa, usarFluxo } from "./apoio/fluxo";

const banco = usarBancoDeTeste();
const { consultar, fotografar, unitOfWork, cenario } = banco;
const fluxo = usarFluxo(banco);
const { compartilhar, mandar, pedir, aprovar, cancelar, devolver, publicar } = fluxo;
const { listar, abrirAviso, textos, contar, avisadosPor } = usarAvisos(banco, fluxo);

const INEXISTENTE = naoEncontrado().dados;
const projetoId = () => fluxo.projeto().ria.id;
const pessoas = () => fluxo.projeto().pessoas;
const disciplina = (codigo: string) => fluxo.projeto().ria.disciplinas[codigo];

/** Nenhum aviso: nem na lista, nem no contador, nem como "já teve algum". */
const semAvisos = async (pessoa: Pessoa, agora = AGORA) => {
  for (const filtro of ["todos", "nao-lidos"] as const) {
    expect(await listar(pessoa, { filtro, agora })).toMatchObject({ total: 0, avisos: [], naoLidos: 0, ultimoId: null });
  }
  expect(await contar(pessoa, agora)).toBe(0);
};

const apontar = (pessoa: Pessoa, responsavel: Pessoa, titulo = "Conferir cota", visibilidade: VisibilidadeDoApontamento = "TODAS_EQUIPES") =>
  criarApontamento(pessoa.em(), {
    projetoId: projetoId(),
    disciplinaId: disciplina("ARQ"),
    titulo,
    pavimento: "Térreo",
    responsavelId: responsavel.usuario.id,
    prazo: "2027-02-10",
    visibilidade,
    equipesVisiveisIds: visibilidade === "EQUIPES_SELECIONADAS" ? [fluxo.projeto().equipes.estrutura] : [],
  }).then(({ apontamentoId }) => apontamentoId);

const liberar = (dados: Partial<Parameters<typeof liberarAcesso>[1]>) =>
  liberarAcesso(pessoas().rafael.em(), {
    projetoId: projetoId(),
    disciplinaId: disciplina("ARQ"),
    fase: null,
    pastaId: null,
    para: { tipo: "MEMBRO", id: pessoas().leitor.membroId },
    estados: ["COMPARTILHADO"],
    ultimoDia: null,
    ...dados,
  }).then(({ liberacaoId }) => liberacaoId);

describe("quem não pode (C20, C21, C22)", () => {
  /** As três chamadas que a página e as actions fazem. */
  const tudo = (contexto: ReturnType<Pessoa["em"]>, aviso: { grupo: string; ultimoId: string }, doProjeto = projetoId()) =>
    Promise.all(
      [
        listarAvisos(contexto, { projetoId: doProjeto }),
        marcarAvisoLido(contexto, { projetoId: doProjeto, ...aviso }),
        marcarTodosOsAvisosLidos(contexto, { projetoId: doProjeto, ultimoId: aviso.ultimoId }),
      ].map(recusa),
    );

  let doEdu: { grupo: string; ultimoId: string };
  beforeEach(async () => {
    await compartilhar("R00");
    const { avisos, ultimoId } = await listar(pessoas().edu);
    doEdu = { grupo: avisos[0].grupo, ultimoId: ultimoId! };
  });

  it("sem sessão, os casos de uso respondem NAO_AUTENTICADO (C20)", async () => {
    const respostas = await tudo({ unitOfWork, identidade: "identidade-inexistente", agora: AGORA }, doEdu);
    expect(respostas.map((resposta) => (resposta as ErroDeDominio["dados"]).codigo)).toEqual(Array(3).fill("NAO_AUTENTICADO"));
  });

  it("de outro projeto, removido e administrador não membro recebem NAO_ENCONTRADO (C21)", async () => {
    const { rafael, edu } = pessoas();
    const ipe = await cenario.projeto("IPE");
    const admin = await cenario.administrador();
    const estranho = await cenario.conta("estranho");
    await removerMembro(rafael.em(), { projetoId: projetoId(), membroId: edu.membroId });
    const antes = await fotografar();
    for (const pessoa of [ipe.coordenador, estranho, admin, edu]) {
      expect(await tudo(pessoa.em(), doEdu)).toEqual([INEXISTENTE, INEXISTENTE, INEXISTENTE]);
    }
    expect(await tudo(rafael.em(), doEdu, randomUUID())).toEqual([INEXISTENTE, INEXISTENTE, INEXISTENTE]);
    // O administrador abre o projeto pelas pessoas, mas não tem sino.
    expect(await contar(admin)).toBeNull();
    expect(await fotografar()).toEqual(antes);
  });

  it("o aviso de um projeto não se marca pelo endereço de outro em que a pessoa também está", async () => {
    const { edu } = pessoas();
    const ipe = await cenario.projeto("IPE");
    await cenario.convidar(ipe, edu.email);
    const antes = await fotografar();
    const [lista, ...marcas] = await tudo(edu.em(), doEdu, ipe.id);
    expect(lista).toBe("SEM ERRO");
    expect(marcas).toEqual([INEXISTENTE, INEXISTENTE]);
    expect(await fotografar()).toEqual(antes);
    expect(await listarAvisos(edu.em(), { projetoId: ipe.id })).toMatchObject({ total: 0, ultimoId: null });
  });

  it("marcar o aviso de outra pessoa é igual a marcar um inexistente, e não grava nada (C22)", async () => {
    const antes = await fotografar();
    for (const pessoa of [pessoas().rafael, pessoas().ana, pessoas().liberado, pessoas().obra]) {
      for (const aviso of [doEdu, { grupo: randomUUID(), ultimoId: randomUUID() }, { grupo: "x", ultimoId: "' OR 1=1" }]) {
        expect((await tudo(pessoa.em(), aviso)).slice(1)).toEqual([INEXISTENTE, INEXISTENTE]);
      }
    }
    expect(await fotografar()).toEqual(antes);
    expect(await contar(pessoas().edu)).toBe(1);
  });

  it("nem com um corte da própria pessoa, posterior aos avisos da outra (C22)", async () => {
    await compartilhar("R00", { folha: "ARQ-EX-PL-F002" });
    for (const pessoa of [pessoas().ana, pessoas().liberado]) {
      const { avisos, ultimoId } = await listar(pessoa);
      const marcar = (grupo: string) =>
        recusa(marcarAvisoLido(pessoa.em(), { projetoId: projetoId(), grupo, ultimoId: ultimoId! }));
      const antes = await fotografar();
      for (const grupo of [doEdu.grupo, randomUUID(), "x"]) expect(await marcar(grupo)).toEqual(INEXISTENTE);
      expect(await fotografar()).toEqual(antes);
      expect(await marcar(avisos[0].grupo)).toBe("SEM ERRO");
    }
    expect(await contar(pessoas().edu)).toBe(1);
  });
});

describe("varredura por papel (C23)", () => {
  const PRANCHAS = {
    X: {
      disciplina: "ARQ",
      fase: "EXECUTIVO",
      revisoes: [{ estado: "ARQUIVADO" }, { estado: "PUBLICADO" }, { estado: "COMPARTILHADO" }, { estado: "WIP" }],
    },
    Y: { disciplina: "ARQ", fase: "ANTEPROJETO", revisoes: [{ estado: "PUBLICADO" }] },
    Z: { disciplina: "EST", fase: "EXECUTIVO", revisoes: [{ estado: "WIP" }] },
  } as const satisfies Record<string, { disciplina: string; fase: string; revisoes: readonly RevisaoAGravar[] }>;
  type Prancha = keyof typeof PRANCHAS;
  const NOMES = Object.keys(PRANCHAS) as Prancha[];
  const REVISOES = NOMES.flatMap((nome) => PRANCHAS[nome].revisoes.map((_, numero) => `${nome}${numero}`));

  /** ARQ é da equipe de Ana e EST, da de Edu. */
  const APONTAMENTOS = {
    interno: { disciplina: "ARQ", visibilidade: "INTERNO" },
    selecionado: { disciplina: "ARQ", visibilidade: "EQUIPES_SELECIONADAS" },
    aberto: { disciplina: "ARQ", visibilidade: "TODAS_EQUIPES" },
    alheio: { disciplina: "EST", visibilidade: "INTERNO" },
  } as const;
  type NomeDoApontamento = keyof typeof APONTAMENTOS;
  const DE_APONTAMENTO = Object.keys(APONTAMENTOS) as NomeDoApontamento[];

  interface Alcance {
    readonly revisoes: readonly string[];
    /** As de que ela acompanha o trabalho: aprovações e devoluções. */
    readonly internas: readonly string[];
    readonly pedidos: readonly string[];
    readonly apontamentos: readonly NomeDoApontamento[];
    readonly liberacoes: readonly string[];
  }
  /** Escrito à mão, sem nenhuma função do domínio. */
  const ALCANCES: Record<string, Alcance> = {
    rafael: { revisoes: REVISOES, internas: REVISOES, pedidos: ["X3", "Z0"], apontamentos: DE_APONTAMENTO, liberacoes: [] },
    ana: {
      revisoes: ["X0", "X1", "X2", "X3", "Y0"],
      internas: ["X0", "X1", "X2", "X3", "Y0"],
      pedidos: [],
      apontamentos: ["interno", "selecionado", "aberto"],
      liberacoes: ["da ana"],
    },
    edu: {
      revisoes: ["X1", "X2", "Y0", "Z0"],
      internas: ["Z0"],
      pedidos: [],
      apontamentos: ["selecionado", "aberto", "alheio"],
      liberacoes: ["da estrutura"],
    },
    // Com uma liberação do WIP de ARQ: vê a X3, e nem o pedido dela nem o apontamento interno.
    liberado: {
      revisoes: ["X1", "X2", "X3", "Y0", "Z0"],
      internas: ["Z0"],
      pedidos: [],
      apontamentos: ["selecionado", "aberto", "alheio"],
      liberacoes: ["do liberado", "da estrutura"],
    },
    obra: { revisoes: ["X1"], internas: [], pedidos: [], apontamentos: [], liberacoes: [] },
    leitor: { revisoes: ["X1", "Y0"], internas: [], pedidos: [], apontamentos: [], liberacoes: [] },
    convidado: { revisoes: ["X1", "X3", "Y0"], internas: [], pedidos: [], apontamentos: [], liberacoes: ["do convidado"] },
  };
  const PAPEIS = Object.keys(ALCANCES);

  const alcance = (tipo: TipoDeAviso, { revisoes, internas, pedidos, apontamentos, liberacoes }: Alcance): readonly string[] => {
    switch (tipo) {
      case "PEDIDO_DE_APROVACAO":
        return pedidos;
      case "PEDIDO_APROVADO":
      case "PEDIDO_DEVOLVIDO":
        return internas;
      case "REVISAO_SUBSTITUIDA":
      case "REVISAO_COMPARTILHADA":
      case "REVISAO_PUBLICADA":
        return revisoes;
      case "ACESSO_A_PASTA":
        return liberacoes;
      default:
        return apontamentos;
    }
  };

  const titulo = (alvo: string) => `Título ${alvo} reservado`;
  const motivo = (alvo: string) => `Motivo ${alvo} reservado`;

  let membros: Record<string, Pessoa & { readonly membroId: string }>;
  let gravadas: Record<Prancha, DocumentoGravado>;
  let apontamentos: Record<NomeDoApontamento, string>;
  let liberacoes: Record<string, string>;

  /** Todos os alvos possíveis de cada tipo, pelo nome. */
  let alvos: Record<TipoDeAviso, Record<string, AlvosDoAviso>>;
  /** `id` do aviso → o alvo dele. */
  let gravados: Map<string, string>;

  const revisaoDe = (alvo: string) => gravadas[alvo[0] as Prancha].revisoes[Number(alvo[1])];
  const documentoDe = (alvo: string) => gravadas[alvo[0] as Prancha].documento;

  beforeEach(async () => {
    const { ria, equipes, pessoas: doFluxo } = fluxo.projeto();
    const { rafael, ana, edu, liberado, obra, leitor } = doFluxo;
    membros = {
      rafael: { ...rafael, membroId: await cenario.membroId(ria, rafael) },
      ana,
      edu,
      liberado,
      obra,
      leitor,
      convidado: await cenario.membro(ria, "convidado", "LEITOR"),
    };

    gravadas = {} as typeof gravadas;
    for (const nome of NOMES) {
      const { revisoes, fase, disciplina: codigo } = PRANCHAS[nome];
      gravadas[nome] = await gravarDocumento(unitOfWork, {
        projetoId: ria.id,
        disciplinaId: ria.disciplinas[codigo],
        fase,
        chavePrancha: `${codigo}-${nome}`,
        autorId: ana.usuario.id,
        revisoes: revisoes.map((revisao, numero) => ({
          ...revisao,
          codigo: `RIA-${nome}${numero}`,
          titulo: titulo(`${nome}${numero}`),
        })),
      });
    }

    /** Uma de cada situação por revisão. A pendente, só nas que estão em WIP. */
    const submissoes: Record<string, string> = {};
    await unitOfWork.run(async ({ documentos }) => {
      for (const alvo of REVISOES) {
        const revisao = revisaoDe(alvo);
        for (const situacao of ["PENDENTE", "APROVADA", "DEVOLVIDA"] as const) {
          if (situacao === "PENDENTE" && revisao.estado !== "WIP") continue;
          const submissao: Submissao = {
            id: randomUUID(),
            projetoId: ria.id,
            revisaoId: revisao.id,
            versao: 1,
            situacao,
            oQueMudou: null,
            pedidaPor: ana.usuario.id,
            pedidaEm: AGORA,
            decididaPor: situacao === "PENDENTE" ? null : rafael.usuario.id,
            decididaEm: situacao === "PENDENTE" ? null : AGORA,
            motivo: situacao === "DEVOLVIDA" ? motivo(alvo) : null,
          };
          submissoes[`${situacao} ${alvo}`] = submissao.id;
          await documentos.salvarSubmissao(submissao);
        }
      }
    });

    apontamentos = {} as typeof apontamentos;
    for (const nome of DE_APONTAMENTO) {
      const { disciplina: codigo, visibilidade } = APONTAMENTOS[nome];
      const autor = codigo === "ARQ" ? ana : edu;
      apontamentos[nome] = (
        await criarApontamento(autor.em(), {
          projetoId: ria.id,
          disciplinaId: ria.disciplinas[codigo],
          titulo: titulo(nome),
          pavimento: "Térreo",
          responsavelId: autor.usuario.id,
          prazo: "2027-02-10",
          visibilidade,
          equipesVisiveisIds: visibilidade === "EQUIPES_SELECIONADAS" ? [equipes.estrutura] : [],
        })
      ).apontamentoId;
    }

    const LIBERACOES: Record<string, Partial<LiberacaoPasta> & Pick<LiberacaoPasta, "para">> = {
      "do liberado": { para: { tipo: "MEMBRO", id: liberado.membroId }, estados: ["WIP"] },
      "do convidado": { para: { tipo: "MEMBRO", id: membros.convidado.membroId }, estados: ["WIP"] },
      "da ana": { para: { tipo: "MEMBRO", id: ana.membroId }, disciplinaId: ria.disciplinas.PAI },
      "da estrutura": { para: { tipo: "EQUIPE", id: equipes.estrutura }, disciplinaId: ria.disciplinas.PAI },
      "vencida, do edu": { para: { tipo: "MEMBRO", id: edu.membroId }, estados: ["WIP"], validoAte: AGORA },
      "encerrada, do leitor": { para: { tipo: "MEMBRO", id: leitor.membroId }, estados: ["WIP"], encerradaEm: AGORA },
    };
    const criadaEm = diasDepois(-1);
    const lugarDaLiberacao: Record<string, string> = {};
    liberacoes = {};
    await unitOfWork.run(async ({ projetos }) => {
      for (const [nome, dada] of Object.entries(LIBERACOES)) {
        const liberacao: LiberacaoPasta = {
          id: randomUUID(),
          projetoId: ria.id,
          disciplinaId: ria.disciplinas.ARQ,
          fase: null,
          pastaId: null,
          estados: ["COMPARTILHADO"],
          validoAte: null,
          liberadaPor: rafael.usuario.id,
          criadaEm,
          encerradaEm: null,
          ...dada,
        };
        liberacoes[nome] = liberacao.id;
        lugarDaLiberacao[nome] = liberacao.disciplinaId;
        await projetos.salvarLiberacao(liberacao);
      }
    });

    const VAZIO = {
      documentoId: null, revisaoId: null, submissaoId: null, apontamentoId: null, liberacaoId: null, revisaoBaixadaId: null,
    };
    const daRevisao = (situacao: "PENDENTE" | "APROVADA" | "DEVOLVIDA" | null, baixada = false) =>
      Object.fromEntries(
        REVISOES.map((alvo): [string, AlvosDoAviso] => {
          const { id, disciplinaId } = documentoDe(alvo);
          return [
            alvo,
            {
              ...VAZIO,
              disciplinaId,
              documentoId: id,
              revisaoId: revisaoDe(alvo).id,
              // Onde não há pendente, o aviso aponta para um pedido já decidido.
              submissaoId: situacao && (submissoes[`${situacao} ${alvo}`] ?? submissoes[`APROVADA ${alvo}`]),
              revisaoBaixadaId: baixada ? revisaoDe(alvo).id : null,
            },
          ];
        }),
      );
    const doApontamento = Object.fromEntries(
      DE_APONTAMENTO.map((nome): [string, AlvosDoAviso] => [
        nome,
        { ...VAZIO, disciplinaId: ria.disciplinas[APONTAMENTOS[nome].disciplina], apontamentoId: apontamentos[nome] },
      ]),
    );
    alvos = {
      PEDIDO_DE_APROVACAO: daRevisao("PENDENTE"),
      REVISAO_SUBSTITUIDA: daRevisao("APROVADA", true),
      PEDIDO_APROVADO: daRevisao("APROVADA"),
      REVISAO_COMPARTILHADA: daRevisao("APROVADA"),
      PEDIDO_DEVOLVIDO: daRevisao("DEVOLVIDA"),
      REVISAO_PUBLICADA: daRevisao(null),
      ACESSO_A_PASTA: Object.fromEntries(
        Object.entries(liberacoes).map(([nome, liberacaoId]): [string, AlvosDoAviso] => [
          nome,
          { ...VAZIO, disciplinaId: lugarDaLiberacao[nome], liberacaoId },
        ]),
      ),
      APONTAMENTO_ATRIBUIDO: doApontamento,
      PRAZO_ALTERADO: doApontamento,
      APONTAMENTO_COMENTADO: doApontamento,
      APONTAMENTO_REABERTO: doApontamento,
      APONTAMENTO_RESOLVIDO: doApontamento,
      APONTAMENTO_ENCERRADO: doApontamento,
    };

    // Todos os avisos para todas as pessoas, como se ninguém conferisse ao gravar. Cada grupo mistura o que a pessoa
    // vê e o que não vê.
    await consultar("DELETE FROM cde.notificacao");
    const aGravar = PAPEIS.flatMap((papel) =>
      TIPOS_DE_AVISO.flatMap((tipo): AvisoAgrupado[] => {
        const grupos = new Map<string, string>();
        return Object.values(alvos[tipo]).map((dados) => {
          const grupo = grupos.get(dados.disciplinaId) ?? randomUUID();
          grupos.set(dados.disciplinaId, grupo);
          return {
            projetoId: ria.id,
            membroId: membros[papel].membroId,
            tipo,
            atorUsuarioId: rafael.usuario.id,
            ocorridoEm: AGORA,
            grupo,
            ...dados,
          };
        });
      }),
    );
    await unitOfWork.run(({ avisos }) => avisos.criar(aGravar));
    const linhas = await consultar<{ id: string; tipo: TipoDeAviso; alvo: string }>(
      "SELECT id, tipo, coalesce(liberacao_id, apontamento_id, revisao_id) AS alvo FROM cde.notificacao",
    );
    const nomes = new Map([
      ...REVISOES.map((alvo) => [revisaoDe(alvo).id, alvo] as const),
      ...DE_APONTAMENTO.map((nome) => [apontamentos[nome], nome] as const),
      ...Object.entries(liberacoes).map(([nome, id]) => [id, nome] as const),
    ]);
    gravados = new Map(linhas.map(({ id, alvo }) => [id, nomes.get(alvo)!]));
  });

  const todasAsPaginas = async (pessoa: Pessoa, filtro: "todos" | "nao-lidos") => {
    const avisos: AvisoListado[] = [];
    for (let pagina = 1; ; pagina += 1) {
      const lida = await listar(pessoa, { filtro, pagina });
      if (lida.avisos.length === 0) return { avisos, total: lida.total, naoLidos: lida.naoLidos };
      avisos.push(...lida.avisos);
    }
  };

  /** Nada do que ela não vê aparece em nenhum ponto da resposta, nem por dentro de um grupo que ela vê. */
  const semOQueNaoVe = (papel: string, resposta: string) => {
    const { revisoes, internas, pedidos, apontamentos: dela, liberacoes: dasLiberacoes } = ALCANCES[papel];
    for (const alvo of REVISOES) {
      const { id, codigo } = revisaoDe(alvo);
      if (!revisoes.includes(alvo)) {
        for (const sinal of [id, `${codigo}-${codigoDaRevisao(Number(alvo[1]))}`, titulo(alvo)]) expect(resposta).not.toContain(sinal);
      }
      if (!internas.includes(alvo)) expect(resposta).not.toContain(motivo(alvo));
      // O destino da fila de Aprovações só existe nos pedidos que esperam decisão.
      if (!pedidos.includes(alvo)) {
        for (const fila of [`"tipo":"PEDIDO","revisaoId":"${id}"`, `aprovacoes?item=${id}`]) expect(resposta).not.toContain(fila);
      }
    }
    for (const nome of DE_APONTAMENTO.filter((nome) => !dela.includes(nome))) {
      for (const sinal of [apontamentos[nome], titulo(nome)]) expect(resposta).not.toContain(sinal);
    }
    for (const [nome, id] of Object.entries(liberacoes)) {
      if (!dasLiberacoes.includes(nome)) expect(resposta).not.toContain(id);
    }
  };

  it.each(PAPEIS)("%s só recebe o que ainda pode ver: lista, itens, texto e contador", async (papel) => {
    const pessoa = membros[papel];
    for (const filtro of ["todos", "nao-lidos"] as const) {
      const { avisos, total, naoLidos } = await todasAsPaginas(pessoa, filtro);
      for (const tipo of TIPOS_DE_AVISO) {
        const itens = avisos.filter((aviso) => aviso.tipo === tipo).flatMap((aviso) => aviso.itens);
        expect([tipo, itens.map(({ id }) => gravados.get(id)!).sort()]).toEqual([tipo, [...alcance(tipo, ALCANCES[papel])].sort()]);
      }
      expect([total, naoLidos]).toEqual([avisos.length, avisos.length]);
      expect(await contar(pessoa)).toBe(avisos.length);
      for (const { itens, texto } of avisos) {
        expect(itens.length).toBeGreaterThan(0);
        if (itens.length === 1) expect(texto).toBe(itens[0].texto);
        else expect(texto).toMatch(new RegExp(`\\b${itens.length}\\b`));
      }

      semOQueNaoVe(papel, JSON.stringify(avisos));
    }
  });

  it.each(PAPEIS)("%s: o resumo por e-mail traz só o que ainda pode ver, e nenhum motivo", async (papel) => {
    const pessoa = membros[papel];
    const { total } = await listar(pessoa);
    const mensagens: MensagemDeEmail[] = [];
    await enviarResumoDiario({
      unitOfWork,
      correio: { enderecoDoSite: "https://cde.exemplo.com", email: { enviar: async (mensagem) => void mensagens.push(mensagem) } },
      relogio: () => AGORA,
      maximoDeMensagens: 200,
      caminhos: { destino: enderecoDoDestino, avisos: enderecoDosAvisos, perfil: "/perfil" },
      relatar: (falha) => expect.fail(String(falha)),
    });
    const [dela, ...outras] = mensagens.filter(({ para }) => para === pessoa.email);
    expect(outras).toEqual([]);
    expect(dela.assunto).toBe(`CDE: ${total} avisos não lidos`);
    for (const conteudo of [dela.texto, dela.html]) {
      semOQueNaoVe(papel, conteudo);
      expect(conteudo).not.toMatch(/Motivo .* reservado/);
      const { revisoes, apontamentos: visiveis } = ALCANCES[papel];
      // O da coordenação passa dos 20 avisos, e só ele não traz todos os itens.
      if (total <= 20) for (const alvo of [...revisoes, ...visiveis]) expect(conteudo).toContain(titulo(alvo));
    }
  });

  it.each(PAPEIS)("%s: o alcance é o de `podeVer` e `podeVerApontamento`", async (papel) => {
    const pessoa = membros[papel];
    const escopo = await lerEscopo(unitOfWork, projetoId(), pessoa);
    const { membro, disciplinas } = await unitOfWork.run(async ({ projetos }) => ({
      membro: (await projetos.membroAtivo(projetoId(), pessoa.usuario.id))!,
      disciplinas: await projetos.disciplinas(projetoId()),
    }));
    const { revisoes, internas, apontamentos: dela } = ALCANCES[papel];
    expect(REVISOES.filter((alvo) => podeVer(escopo, documentoDe(alvo), revisaoDe(alvo)))).toEqual(revisoes);
    const acesso = { usuario: pessoa.usuario, projetoId: projetoId(), membro };
    expect(
      REVISOES.filter((alvo) =>
        podeVerVersoesInternas(acesso, disciplinas.find(({ id }) => id === documentoDe(alvo).disciplinaId)!),
      ),
    ).toEqual(internas);
    expect(
      DE_APONTAMENTO.filter((nome) =>
        podeVerApontamento(escopoDeApontamentos(membro, disciplinas), {
          projetoId: projetoId(),
          tipo: "PROJETO",
          disciplinaId: disciplina(APONTAMENTOS[nome].disciplina),
          visibilidade: APONTAMENTOS[nome].visibilidade,
          equipesVisiveisIds: nome === "selecionado" ? [fluxo.projeto().equipes.estrutura] : [],
        }),
      ),
    ).toEqual(dela);
  });

  it("na revisão substituída, só a equipe lê que o pedido foi aprovado", async () => {
    const falaDoPedido = async (papel: string) =>
      (await todasAsPaginas(membros[papel], "todos")).avisos
        .filter(({ tipo }) => tipo === "REVISAO_SUBSTITUIDA")
        .flatMap(({ itens }) => itens.filter(({ texto }) => texto.includes("pedido")).map(({ id }) => gravados.get(id)!))
        .sort();
    expect(await falaDoPedido("ana")).toEqual(ALCANCES.ana.revisoes);
    expect(await falaDoPedido("edu")).toEqual(["Z0"]);
    expect(await falaDoPedido("liberado")).toEqual(["Z0"]);
    for (const papel of ["rafael", "obra", "leitor", "convidado"]) expect(await falaDoPedido(papel)).toEqual([]);
  });
});

describe("páginas com avisos ocultos no meio (C18, C23)", () => {
  it("saem cheias, na ordem e com o total exato", async () => {
    const { ana, edu } = pessoas();
    const visivel = await apontar(ana, ana, "Visível");
    const oculto = await apontar(ana, ana, "Oculto", "INTERNO");
    const VISIVEIS = 45;
    // Dois ocultos para cada visível: mais de uma página inteira deles antes do fim da primeira.
    const avisos = Array.from({ length: VISIVEIS * 3 }, (_, indice): AvisoAgrupado => ({
      projetoId: projetoId(),
      membroId: edu.membroId,
      tipo: "APONTAMENTO_COMENTADO",
      atorUsuarioId: ana.usuario.id,
      ocorridoEm: new Date(AGORA.getTime() + indice * 1000),
      grupo: randomUUID(),
      disciplinaId: disciplina("ARQ"),
      documentoId: null,
      revisaoId: null,
      submissaoId: null,
      apontamentoId: indice % 3 === 0 ? visivel : oculto,
      liberacaoId: null,
      revisaoBaixadaId: null,
    }));
    await unitOfWork.run((repositorios) => repositorios.avisos.criar(avisos));
    const esperados = avisos.filter(({ apontamentoId }) => apontamentoId === visivel).map(({ grupo }) => grupo).reverse();

    for (const filtro of ["todos", "nao-lidos"] as const) {
      const paginas = [];
      for (const pagina of [1, 2, 3, 4]) paginas.push(await listar(edu, { filtro, pagina }));
      expect(paginas.map((lida) => lida.avisos.length)).toEqual([20, 20, 5, 0]);
      expect(paginas.map(({ total, naoLidos }) => [total, naoLidos])).toEqual(Array(4).fill([VISIVEIS, VISIVEIS]));
      expect(paginas.flatMap((lida) => lida.avisos.map(({ grupo }) => grupo))).toEqual(esperados);
    }
    expect(await contar(edu)).toBe(VISIVEIS);
  });
});

describe("o que a pessoa deixa de ver (C24)", () => {
  it("revisão arquivada: só o item dela sai do grupo, e o texto acompanha", async () => {
    const { ana, edu, leitor } = pessoas();
    const documentoId = await compartilhar("R00");
    const outro = await compartilhar("R00", { folha: "ARQ-EX-PL-F002" });
    await publicar(documentoId, 0);
    await publicar(outro, 0);
    expect(await textos(edu)).toEqual(["2 revisões de Arquitetura publicadas por coord-ria", "2 revisões de Arquitetura compartilhadas por coord-ria"]);
    expect(await textos(leitor)).toEqual(["2 revisões de Arquitetura publicadas por coord-ria"]);

    await compartilhar("R01", { dia: 1 });
    await publicar(documentoId, 1, { contexto: pessoas().rafael.em(diasDepois(1)) });
    expect(await textos(edu)).toEqual([
      "RIA-ARQ-EX-PL-F001-R01 publicada por coord-ria",
      "RIA-ARQ-EX-PL-F001-R01 compartilhada por coord-ria",
      "RIA-ARQ-EX-PL-F002-R00 publicada por coord-ria",
      "RIA-ARQ-EX-PL-F002-R00 compartilhada por coord-ria",
    ]);
    expect(await textos(leitor)).toEqual([
      "RIA-ARQ-EX-PL-F001-R01 publicada por coord-ria",
      "RIA-ARQ-EX-PL-F002-R00 publicada por coord-ria",
    ]);
    expect(await contar(leitor)).toBe(2);
    // A equipe ainda vê a arquivada.
    expect(await textos(ana)).toContain("2 revisões de Arquitetura publicadas por coord-ria");

    await compartilhar("R01", { folha: "ARQ-EX-PL-F002", dia: 2 });
    await publicar(outro, 1, { contexto: pessoas().rafael.em(diasDepois(2)) });
    // O grupo inteiro se foi, da lista e do contador.
    expect(await textos(leitor)).toEqual(["RIA-ARQ-EX-PL-F002-R01 publicada por coord-ria", "RIA-ARQ-EX-PL-F001-R01 publicada por coord-ria"]);
    expect(await contar(leitor)).toBe(2);
  });

  it("apontamento que deixou de ser visível", async () => {
    const { rafael, ana, edu } = pessoas();
    const um = await apontar(ana, edu, "Primeiro");
    await apontar(ana, edu, "Segundo");
    await comentarApontamento(ana.em(), { projetoId: projetoId(), apontamentoId: um, texto: "Veja" });
    expect(await textos(edu)).toEqual(["ana comentou no apontamento “Primeiro”", "2 apontamentos de Arquitetura atribuídos a você por ana"]);
    const [{ grupo }] = (await listar(edu)).avisos;
    await alterarVisibilidadeApontamento(rafael.em(), {
      projetoId: projetoId(),
      apontamentoId: um,
      visibilidade: "INTERNO",
      novoResponsavelId: ana.usuario.id,
    });
    expect(await textos(edu)).toEqual(["ana atribuiu a você o apontamento “Segundo”"]);
    expect(await contar(edu)).toBe(1);
    // O que sumiu não se distingue do que não existe.
    const { ultimoId } = await listar(edu);
    expect(await recusa(marcarAvisoLido(edu.em(), { projetoId: projetoId(), grupo, ultimoId: ultimoId! }))).toEqual(INEXISTENTE);
  });

  it("liberação vencida ou removida", async () => {
    const { rafael, leitor } = pessoas();
    await liberar({ estados: ["WIP"], ultimoDia: "2027-01-12" });
    const removida = await liberar({ estados: ["COMPARTILHADO"] });
    expect(await contar(leitor)).toBe(2);
    await removerAcesso(rafael.em(), { projetoId: projetoId(), liberacaoId: removida });
    expect(await contar(leitor)).toBe(1);
    await semAvisos(leitor, diasDepois(5));
  });

  it("o que só se via pela liberação também some quando ela vence", async () => {
    const { leitor } = pessoas();
    await liberar({ ultimoDia: "2027-01-12" });
    await compartilhar("R00");
    expect(await textos(leitor)).toEqual([
      "RIA-ARQ-EX-PL-F001-R00 compartilhada por coord-ria",
      "coord-ria liberou seu acesso a documentos de Arquitetura",
    ]);
    await semAvisos(leitor, diasDepois(5));
  });

  it("disciplina que mudou de equipe", async () => {
    const { rafael, ana, edu } = pessoas();
    const { equipes } = fluxo.projeto();
    const documentoId = await mandar("R00.pdf");
    await devolver(await pedir(documentoId, 0));
    await compartilhar("R00", { folha: "ARQ-EX-PL-F002" });
    await apontar(rafael, ana, "Interno", "INTERNO");
    expect(await contar(ana)).toBe(3);
    await alterarDisciplina(rafael.em(), {
      projetoId: projetoId(),
      disciplinaId: disciplina("ARQ"),
      origem: { codigo: "ARQ", nome: "Arquitetura", equipeId: equipes.arquitetura },
      codigo: "ARQ",
      nome: "Arquitetura",
      equipeId: equipes.estrutura,
    });
    await semAvisos(ana);
    // A equipe nova não herda os avisos da antiga.
    expect(await textos(edu)).toEqual(["RIA-ARQ-EX-PL-F002-R00 compartilhada por coord-ria"]);
  });
});

describe("pedidos (C25)", () => {
  it.each(["aprovado", "devolvido", "cancelado"])("%s, some dos avisos de todos os coordenadores", async (fim) => {
    const { rafael } = pessoas();
    const lia = await cenario.membro(fluxo.projeto().ria, "lia", "COORDENADOR");
    const documentoId = await mandar("R00.pdf");
    const outro = await mandar("R00.pdf", { folha: "ARQ-EX-PL-F002" });
    const submissaoId = await pedir(documentoId, 0);
    await pedir(outro, 0);
    for (const pessoa of [rafael, lia]) expect(await textos(pessoa)).toEqual(["ana pediu a aprovação de 2 revisões de Arquitetura"]);

    await { aprovado: aprovar, devolvido: devolver, cancelado: cancelar }[fim]!(submissaoId);
    for (const pessoa of [rafael, lia]) {
      expect((await textos(pessoa)).at(-1)).toBe("ana pediu a aprovação de RIA-ARQ-EX-PL-F002-R00");
    }
    expect(await contar(rafael)).toBe(1);
    // Quem não decidiu sabe da aprovação como qualquer membro; da devolução e do cancelamento, não.
    expect(await contar(lia)).toBe(fim === "aprovado" ? 2 : 1);
  });

  it("quem vê a revisão por liberação de WIP nunca é avisado de pedido, aprovação ou devolução", async () => {
    const { leitor, liberado } = pessoas();
    for (const { membroId } of [leitor, liberado]) await liberar({ para: { tipo: "MEMBRO", id: membroId }, estados: ["WIP"] });
    const documentoId = await mandar("R00.pdf");
    const nomes = ["leitor", "liberado"];
    const doisDeles = (avisos: string[]) => avisos.filter((aviso) => nomes.includes(aviso.split(" ")[0]));
    let submissaoId = "";
    const pedirDeNovo = () => avisadosPor(async () => (submissaoId = await pedir(documentoId, 0)));
    expect(doisDeles(await pedirDeNovo())).toEqual([]);
    expect(doisDeles(await avisadosPor(() => devolver(submissaoId)))).toEqual([]);
    expect(doisDeles(await pedirDeNovo())).toEqual([]);
    // O projetista de outra equipe vê a compartilhada pelo papel; o aviso é o de todos, sem o pedido.
    expect(doisDeles(await avisadosPor(() => aprovar(submissaoId)))).toEqual(["liberado REVISAO_COMPARTILHADA"]);
    expect(await textos(leitor)).toEqual(["coord-ria liberou seu acesso a documentos de Arquitetura"]);
  });
});

describe("acesso liberado a uma subpasta (C26)", () => {
  it("não revela o nome dela enquanto não há nada visível ali", async () => {
    const { rafael, ana, leitor } = pessoas();
    const { pastaId } = await criarSubpasta(ana.em(), {
      projetoId: projetoId(),
      disciplinaId: disciplina("ARQ"),
      fase: "EXECUTIVO",
      maeId: null,
      nome: "Sala reservada",
    });
    await liberar({ fase: "EXECUTIVO", pastaId });
    const documentoId = await mandar("R00.pdf");
    await moverDocumento(ana.em(), { projetoId: projetoId(), documentoId, destinoId: pastaId });

    // Há um documento ali, em WIP, que a liberação não alcança.
    const antes = await listar(leitor);
    expect(antes.avisos).toMatchObject([
      {
        texto: "coord-ria liberou seu acesso a documentos de Arquitetura",
        itens: [{ texto: "coord-ria liberou seu acesso a documentos de Arquitetura", codigo: null, titulo: null, detalhe: null }],
      },
    ]);
    expect(antes.avisos[0].itens[0].destino).toEqual({ tipo: "PASTA" });
    for (const sinal of ["reservada", pastaId, "EXECUTIVO", "Executivo"]) expect(JSON.stringify(antes)).not.toContain(sinal);

    const submissaoId = await pedir(documentoId, 0);
    await aprovar(submissaoId, rafael.em());
    const liberado = (await listar(leitor)).avisos.find(({ tipo }) => tipo === "ACESSO_A_PASTA")!;
    expect(liberado.texto).toBe("coord-ria liberou seu acesso a documentos de Arquitetura, em Executivo / Sala reservada");
    expect(liberado.itens[0].destino).toEqual({ tipo: "PASTA", disciplinaId: disciplina("ARQ"), fase: "EXECUTIVO", pastaId });
  });

  it("na fase, o destino só abre o lugar quando há algo nele", async () => {
    const { leitor } = pessoas();
    await liberar({ fase: "EXECUTIVO" });
    const [vazio] = (await listar(leitor)).avisos;
    expect([vazio.texto, vazio.itens[0].destino]).toEqual([
      "coord-ria liberou seu acesso a documentos de Arquitetura, em Executivo",
      { tipo: "PASTA" },
    ]);
    await compartilhar("R00");
    const comAlgo = (await listar(leitor)).avisos.find(({ tipo }) => tipo === "ACESSO_A_PASTA")!;
    expect(comAlgo.itens[0].destino).toEqual({ tipo: "PASTA", disciplinaId: disciplina("ARQ"), fase: "EXECUTIVO" });
  });
});

describe("sair e voltar (C27)", () => {
  it("quem volta ao projeto começa sem avisos, e recebe só os novos", async () => {
    const { rafael, edu } = pessoas();
    const { ria, equipes } = fluxo.projeto();
    await compartilhar("R00");
    const antiga = await listar(edu);
    expect(antiga.total).toBe(1);

    await removerMembro(rafael.em(), { projetoId: ria.id, membroId: edu.membroId });
    expect(await avisadosPor(() => compartilhar("R00", { folha: "ARQ-EX-PL-F002" }))).not.toContain("edu REVISAO_COMPARTILHADA");
    await cenario.convidar(ria, edu.email, "PROJETISTA", equipes.estrutura);
    await semAvisos(edu);
    expect(await recusa(abrirAviso(edu, antiga))).toEqual(INEXISTENTE);
    expect(await recusa(marcarTodosOsAvisosLidos(edu.em(), { projetoId: ria.id, ultimoId: antiga.ultimoId! }))).toEqual(INEXISTENTE);

    await compartilhar("R00", { folha: "ARQ-EX-PL-F003" });
    expect(await textos(edu)).toEqual(["RIA-ARQ-EX-PL-F003-R00 compartilhada por coord-ria"]);
  });
});
