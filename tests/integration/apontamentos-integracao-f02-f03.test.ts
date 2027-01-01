import { describe, expect, it } from "vitest";
import { abrirApontamento } from "@/core/use-cases/abrir-apontamento";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { encerrarApontamento } from "@/core/use-cases/alterar-status-apontamento";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { aprovarPedido, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { listarFila } from "@/core/use-cases/listar-fila";
import { cancelarPedido, pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { prepararDecisao } from "@/core/use-cases/preparar-decisao";
import { publicarRevisao } from "@/core/use-cases/publicar-revisao";
import { diasDepois } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { usarFluxo } from "./apoio/fluxo";

const banco = usarBancoDeTeste();
const { consultar, cenario } = banco;
const fluxo = usarFluxo(banco);

describe("propagação de apontamentos entre fases no primeiro envio (C24)", () => {
  it("propaga apontamentos em aberto atravessando 3 fases (pulando fase intermediária), sem propagar encerrados nem avulsos", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { ana, rafael } = pessoas;

    // 1. Fase 1: Estudo Preliminar (EP) — envia R00
    const docEp = await fluxo.mandar("R00.pdf", { folha: "ARQ-EP-PL-F001" });
    const revEp = await fluxo.idDaRevisao(docEp, 0);

    // Apontamento em aberto na fase EP
    const { apontamentoId: abertoEp } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docEp,
      revisaoId: revEp,
      titulo: "Ajustar recuo frontal",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-02-10",
      visibilidade: "INTERNO",
    });

    // Apontamento ENCERRADO na fase EP (não deve propagar)
    const { apontamentoId: encerradoEp } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docEp,
      revisaoId: revEp,
      titulo: "Já encerrado no EP",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-02-10",
      visibilidade: "INTERNO",
    });
    await encerrarApontamento(ana.em(), { projetoId: ria.id, apontamentoId: encerradoEp });

    // Apontamento avulso de ARQ (não deve propagar)
    const { apontamentoId: avulsoArq } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      titulo: "Avulso de arquitetura",
      pavimento: "Geral",
      responsavelId: ana.usuario.id,
      prazo: "2027-02-10",
      visibilidade: "INTERNO",
    });

    // 2. Fase 2: Pré-executivo (PE) — pula Anteprojeto (AP), primeira revisão da mesma prancha F001
    const docPe = await fluxo.mandar("R00.pdf", { folha: "ARQ-PE-PL-F001", agora: diasDepois(1) });
    const revPe = await fluxo.idDaRevisao(docPe, 0);

    const abertoDocPe = await abrirDocumento(ana.em(), { projetoId: ria.id, documentoId: docPe });
    expect(abertoDocPe.apontamentos?.map((a) => ({ id: a.id, relacao: a.relacao, origemDoc: a.documentoId }))).toEqual([
      { id: abertoEp, relacao: "FASE_SEGUINTE", origemDoc: docEp },
    ]);

    // Cria novo apontamento diretamente na fase PE
    const { apontamentoId: abertoPe } = await criarApontamento(ana.em(diasDepois(1)), {
      projetoId: ria.id,
      documentoId: docPe,
      revisaoId: revPe,
      titulo: "Atender detalhamento técnico",
      pavimento: "1º Pavimento",
      responsavelId: ana.usuario.id,
      prazo: "2027-02-15",
      visibilidade: "INTERNO",
    });

    // 3. Fase 3: Executivo (EX) — deve herdar abertoEp (já propagado) e abertoPe (origem em PE)
    const docEx = await fluxo.mandar("R00.pdf", { folha: "ARQ-EX-PL-F001", agora: diasDepois(2) });
    // Segundo envio na mesma fase EX não duplica propagação nem eventos
    await fluxo.mandar("R00.pdf", { folha: "ARQ-EX-PL-F001", agora: diasDepois(3) });

    const abertoDocEx = await abrirDocumento(rafael.em(), { projetoId: ria.id, documentoId: docEx });
    expect(abertoDocEx.apontamentos?.map((a) => a.id).sort()).toEqual([abertoEp, abertoPe].sort());
    expect(abertoDocEx.apontamentos?.every((a) => a.relacao === "FASE_SEGUINTE")).toBe(true);
    expect(abertoDocEx.apontamentos?.some((a) => a.id === encerradoEp || a.id === avulsoArq)).toBe(false);

    // Origem do apontamento propagado permanece inalterada (EP)
    const detalheEp = await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: abertoEp });
    expect(detalheEp.documentoId).toBe(docEp);
    expect(detalheEp.revisaoId).toBe(revEp);
    expect(detalheEp.propagadoParaDocumentos.map((d) => d.documentoId)).toEqual([docPe, docEx]);

    // Eventos APONTAMENTO_SEGUIU_FASE: 1 para PE (abertoEp) + 2 para EX (abertoEp e abertoPe) = 3
    const evs = await fluxo.eventos("APONTAMENTO_SEGUIU_FASE");
    expect(evs).toHaveLength(3);
  });
});

describe("destinos no pedido de aprovação e alertas em Aprovações (C25, C26, C27)", () => {
  it("grava destinos sem alterar apontamentos ainda; devolver e cancelar preservam tudo (C25)", async () => {
    const { ria, equipes, pessoas } = fluxo.projeto();
    const { ana, edu, rafael } = pessoas;

    const docId = await fluxo.mandar("R00.pdf");
    const revId = await fluxo.idDaRevisao(docId, 0);

    const { apontamentoId: resolverId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "Cota corrigida nesta revisão",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });
    const { apontamentoId: liberarId } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "Liberar para estrutura",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });

    // Pedido 1 com destinos -> devolver -> nada muda nos apontamentos
    const { submissaoId: sub1 } = await pedirAprovacao(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      numero: 0,
      versao: 1,
      destinos: [
        { apontamentoId: resolverId, destino: "RESOLVER" },
        {
          apontamentoId: liberarId,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipesIds: [equipes.estrutura],
          novoResponsavelId: edu.usuario.id,
        },
      ],
    });

    // Antes da decisão, continuam ABERTO e INTERNO
    expect(await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: resolverId })).toMatchObject({
      status: "ABERTO",
      resolvidoNaRevisao: null,
    });
    expect(await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: liberarId })).toMatchObject({
      visibilidade: "INTERNO",
      responsavel: { id: ana.usuario.id },
    });

    await devolverPedido(rafael.em(), { projetoId: ria.id, submissaoId: sub1, motivo: "Corrigir legenda" });

    // Após devolução, nada mudou
    expect(await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: resolverId })).toMatchObject({
      status: "ABERTO",
      resolvidoNaRevisao: null,
    });
    expect(await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: liberarId })).toMatchObject({
      visibilidade: "INTERNO",
      responsavel: { id: ana.usuario.id },
    });

    // Novo envio v2 + pedido 2 -> cancelar -> também não altera os apontamentos
    await fluxo.mandar("R00.pdf");
    const { submissaoId: sub2 } = await pedirAprovacao(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      numero: 0,
      versao: 2,
      destinos: [
        { apontamentoId: resolverId, destino: "RESOLVER" },
        {
          apontamentoId: liberarId,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "TODAS_EQUIPES",
          novasEquipesIds: [],
          novoResponsavelId: edu.usuario.id,
        },
      ],
    });
    await cancelarPedido(ana.em(), { projetoId: ria.id, submissaoId: sub2 });

    expect(await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: resolverId })).toMatchObject({
      status: "ABERTO",
      resolvidoNaRevisao: null,
    });
    expect(await abrirApontamento(ana.em(), { projetoId: ria.id, apontamentoId: liberarId })).toMatchObject({
      visibilidade: "INTERNO",
      responsavel: { id: ana.usuario.id },
    });
  });

  it("aprovarPedido aplica destinos atomicamente e degrada sem bloquear se apontamento/equipe/responsável mudou (C26)", async () => {
    const { ria, equipes, pessoas } = fluxo.projeto();
    const { ana, edu, rafael } = pessoas;
    const eqExtra = (await cenario.equipe(ria, "Hidrossanitário Extra", ["HID"])).id;
    const membroTemp = await cenario.membro(ria, "temp-est", "PROJETISTA", equipes.estrutura);

    const docId = await fluxo.mandar("R00.pdf");
    const revId = await fluxo.idDaRevisao(docId, 0);

    // 1. RESOLVER normal
    const { apontamentoId: aResolver } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "A resolver",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });

    // 2. LIBERAR_VISIBILIDADE para Estrutura trocando responsável para Edu
    const { apontamentoId: aLiberar } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "A liberar para Estrutura",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });

    // 3. RESOLVER, mas será ENCERRADO antes da aprovação (deve degradar sem bloquear)
    const { apontamentoId: jaEncerrado } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "Encerrado antes da aprovação",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });

    // 4. LIBERAR_VISIBILIDADE para eqExtra (que será excluída antes da aprovação) e membroTemp (removido antes)
    const { apontamentoId: degradado } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "Equipe e responsável excluídos",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });

    // 5. LIBERAR_VISIBILIDADE para TODAS_EQUIPES com membroTemp (removido) -> visibilidade muda, responsável fica Ana
    const { apontamentoId: respRemovido } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "Só responsável removido",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-25",
      visibilidade: "INTERNO",
    });

    const { submissaoId } = await pedirAprovacao(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      numero: 0,
      versao: 1,
      destinos: [
        { apontamentoId: aResolver, destino: "RESOLVER" },
        {
          apontamentoId: aLiberar,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipesIds: [equipes.estrutura],
          novoResponsavelId: edu.usuario.id,
        },
        { apontamentoId: jaEncerrado, destino: "RESOLVER" },
        {
          apontamentoId: degradado,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipesIds: [eqExtra],
          novoResponsavelId: null,
        },
        {
          apontamentoId: respRemovido,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "TODAS_EQUIPES",
          novasEquipesIds: [],
          novoResponsavelId: membroTemp.usuario.id,
        },
      ],
    });

    // Antes da aprovação, acontecem mudanças que tornam destinos 3, 4 e 5 desatualizados
    await encerrarApontamento(ana.em(), { projetoId: ria.id, apontamentoId: jaEncerrado });
    await excluirEquipe(rafael.em(), { projetoId: ria.id, equipeId: eqExtra });
    await removerMembro(rafael.em(), { projetoId: ria.id, membroId: membroTemp.membroId });

    // Aprovação DEVE funcionar normalmente sem lançar erro!
    await aprovarPedido(rafael.em(), { projetoId: ria.id, submissaoId });

    expect(await fluxo.estados(docId)).toEqual(["R00 COMPARTILHADO"]);

    // 1. Resolvido na revisão R00
    expect(await abrirApontamento(rafael.em(), { projetoId: ria.id, apontamentoId: aResolver })).toMatchObject({
      status: "RESOLVIDO",
      resolvidoNaRevisao: { revisaoId: revId, rxx: "R00" },
    });

    // 2. Liberado para Estrutura com Edu responsável -> Edu agora consegue abrir
    expect(await abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId: aLiberar })).toMatchObject({
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveis: [{ id: equipes.estrutura, nome: "Estrutura" }],
      responsavel: { id: edu.usuario.id },
    });

    // 3. Permaneceu ENCERRADO
    expect(await abrirApontamento(rafael.em(), { projetoId: ria.id, apontamentoId: jaEncerrado })).toMatchObject({
      status: "ENCERRADO",
      resolvidoNaRevisao: null,
    });

    // 4. Todas as equipes selecionadas foram excluídas -> degradou para INTERNO sem erro
    expect(await abrirApontamento(rafael.em(), { projetoId: ria.id, apontamentoId: degradado })).toMatchObject({
      visibilidade: "INTERNO",
      equipesVisiveis: [],
    });

    // 5. Passou para TODAS_EQUIPES, mas manteve Ana como responsável porque membroTemp foi removido
    expect(await abrirApontamento(edu.em(), { projetoId: ria.id, apontamentoId: respRemovido })).toMatchObject({
      visibilidade: "TODAS_EQUIPES",
      responsavel: { id: ana.usuario.id },
    });

    // Eventos de apontamento foram gravados junto na mesma transação
    const tipos = (
      await consultar<{ tipo: string }>(
        "SELECT tipo FROM cde.evento WHERE tipo IN ('REVISAO_COMPARTILHADA', 'APONTAMENTO_STATUS_ALTERADO', 'APONTAMENTO_VISIBILIDADE_ALTERADA') ORDER BY id",
      )
    ).map((r) => r.tipo);
    expect(tipos).toContain("REVISAO_COMPARTILHADA");
    expect(tipos).toContain("APONTAMENTO_STATUS_ALTERADO");
    expect(tipos).toContain("APONTAMENTO_VISIBILIDADE_ALTERADA");
  });

  it("prepararDecisao e listarFila exibem apontamentos em aberto e destinos agendados sem bloquear aprovação nem publicação (C27)", async () => {
    const { ria, equipes, pessoas } = fluxo.projeto();
    const { ana, edu, rafael } = pessoas;

    const docId = await fluxo.mandar("R00.pdf");
    const revId = await fluxo.idDaRevisao(docId, 0);

    const { apontamentoId: aResolver } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "Ajuste de cota",
      pavimento: "Térreo",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-20",
      visibilidade: "INTERNO",
    });
    const { apontamentoId: aLiberar } = await criarApontamento(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      revisaoId: revId,
      titulo: "Conferir passagem de viga",
      pavimento: "1º Pavimento",
      responsavelId: ana.usuario.id,
      prazo: "2027-01-22",
      visibilidade: "INTERNO",
    });

    const { submissaoId } = await pedirAprovacao(ana.em(), {
      projetoId: ria.id,
      documentoId: docId,
      numero: 0,
      versao: 1,
      destinos: [
        { apontamentoId: aResolver, destino: "RESOLVER" },
        {
          apontamentoId: aLiberar,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipesIds: [equipes.estrutura],
          novoResponsavelId: edu.usuario.id,
        },
      ],
    });

    // Fila de pedidos e prepararDecisao mostram ambos os apontamentos + destinos e NÃO bloqueiam aprovar
    const filaPedidos = await listarFila(rafael.em(), { projetoId: ria.id });
    expect(filaPedidos.itens).toHaveLength(1);
    expect(filaPedidos.itens[0].apontamentosEmAberto).toEqual([
      expect.objectContaining({
        id: aResolver,
        titulo: "Ajuste de cota",
        destinoAgendado: { destino: "RESOLVER" },
      }),
      expect.objectContaining({
        id: aLiberar,
        titulo: "Conferir passagem de viga",
        destinoAgendado: {
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipes: [{ id: equipes.estrutura, nome: "Estrutura" }],
          novoResponsavel: { id: edu.usuario.id, nome: edu.usuario.nome },
        },
      }),
    ]);

    const decisaoPedido = await prepararDecisao(rafael.em(), { projetoId: ria.id, revisaoId: revId });
    expect(decisaoPedido?.allowedActions.aprovar).toEqual({ permitida: true, motivoDoBloqueio: null });
    expect(decisaoPedido?.apontamentosEmAberto).toHaveLength(2);

    // Aprova normalmente
    await aprovarPedido(rafael.em(), { projetoId: ria.id, submissaoId });

    // Na aba Publicar, ambos continuam em aberto (RESOLVIDO e ABERTO), sem destinoAgendado, e não bloqueiam publicar
    const filaPublicar = await listarFila(rafael.em(), { projetoId: ria.id, parametros: { aba: "publicar" } });
    expect(filaPublicar.itens).toHaveLength(1);
    expect(filaPublicar.itens[0].apontamentosEmAberto).toHaveLength(2);
    expect(filaPublicar.itens[0].apontamentosEmAberto?.every((a) => a.destinoAgendado === null)).toBe(true);

    const decisaoPublicar = await prepararDecisao(rafael.em(), { projetoId: ria.id, revisaoId: revId });
    expect(decisaoPublicar?.allowedActions.publicar).toEqual({ permitida: true, motivoDoBloqueio: null });
    expect(decisaoPublicar?.apontamentosEmAberto).toHaveLength(2);

    // Publica normalmente mesmo com apontamentos em aberto
    await publicarRevisao(rafael.em(), { projetoId: ria.id, documentoId: docId, revisaoId: revId, ressalvas: null });
    expect(await fluxo.estados(docId)).toEqual(["R00 PUBLICADO"]);
  });
});
