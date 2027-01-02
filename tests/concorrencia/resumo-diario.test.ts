import { expect, it } from "vitest";
import { enderecoDoDestino, enderecoDosAvisos } from "@/app/(sessao)/p/[projetoId]/avisos/endereco";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { enviarResumoDiario, type TotaisDoResumo } from "@/core/use-cases/enviar-resumo-diario";
import { diasDepois } from "../apoio/cenario";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, unitOfWork, cenario, disputar } = usarServidorDeTeste();

it("duas execuções simultâneas enviam um só resumo a cada pessoa (F05, C43)", async () => {
  const projeto = await cenario.projeto("RES");
  const equipe = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  const pessoas = [];
  for (const nome of ["ana", "bia", "edu", "lia"]) {
    const pessoa = await cenario.membro(projeto, `res-${nome}`, "PROJETISTA", equipe.id);
    pessoas.push(pessoa);
    await criarApontamento(projeto.coordenador.em(), {
      projetoId: projeto.id,
      disciplinaId: projeto.disciplinas.ARQ,
      titulo: `Para ${nome}`,
      pavimento: "Térreo",
      responsavelId: pessoa.usuario.id,
      prazo: "2027-02-10",
      visibilidade: "TODAS_EQUIPES",
      equipesVisiveisIds: [],
    });
  }

  const enviadas: string[] = [];
  const falhas: unknown[] = [];
  const rodar = () =>
    enviarResumoDiario({
      unitOfWork,
      correio: { enderecoDoSite: "https://cde.exemplo.com", email: { enviar: async ({ para }) => void enviadas.push(para) } },
      relogio: () => diasDepois(1),
      maximoDeMensagens: 200,
      caminhos: { destino: enderecoDoDestino, avisos: enderecoDosAvisos, perfil: "/perfil" },
      relatar: (falha) => void falhas.push(falha),
    });

  // A reserva confere a conta da pessoa: com as contas travadas, as duas execuções já leram os avisos da primeira pessoa
  // e param ao reservar o mesmo dia.
  const resultados = await disputar((transacao) => transacao`SELECT id FROM cde.usuario FOR UPDATE`, [rodar, rodar]);

  expect(resultados.map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
  const totais = resultados.map((resultado) => (resultado as PromiseFulfilledResult<TotaisDoResumo>).value);
  expect(totais[0].enviados + totais[1].enviados).toBe(pessoas.length);
  expect(totais.map(({ falhas: quantas, paraDepois }) => [quantas, paraDepois])).toEqual([[0, 0], [0, 0]]);
  expect(falhas).toEqual([]);
  expect(enviadas.sort()).toEqual(pessoas.map(({ email }) => email).sort());

  const gravados = await banco`SELECT situacao, count(*)::int AS total FROM cde.resumo_enviado GROUP BY situacao`;
  expect([...gravados]).toEqual([{ situacao: "ENVIADO", total: pessoas.length }]);
  const [{ pendentes }] = await banco`SELECT count(*)::int AS pendentes FROM cde.notificacao WHERE resumida_em IS NULL`;
  expect(pendentes).toBe(0);
});
