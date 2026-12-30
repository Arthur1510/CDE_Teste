import { expect, it } from "vitest";
import { abrirPrancha, emitirDownload } from "@/core/use-cases/emitir-download";
import { AGORA } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, cenario, disputar } = usarServidorDeTeste();
const { contextoDe, enviar } = usarArmazenamento();

it("a mesma prancha aberta em duas abas ao mesmo tempo: as duas recebem a URL, com um só registro (C49)", async () => {
  const projeto = await cenario.projeto("ABRE");
  const { id: projetoId } = projeto;
  const equipe = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  const ana = await cenario.membro(projeto, "abre-ana", "PROJETISTA", equipe.id);
  const { arquivoId, documentoId } = await enviar(ana, { projetoId, nome: "ABRE-ARQ-EX-PL-F001-R00.pdf" });
  const abrir = () => abrirPrancha(contextoDe(ana), { projetoId, arquivoId });

  // Uma terceira aba já registrou e ainda não concluiu: as duas ficam paradas na mesma linha do índice.
  const resultados = await disputar(
    (transacao) => transacao`
      INSERT INTO cde.evento (tipo, projeto_id, ator_usuario_id, alvo_tipo, alvo_id, depois, ocorrido_em)
      VALUES ('PRANCHA_ABERTA', ${projetoId}, ${ana.usuario.id}, 'DOCUMENTO', ${documentoId},
        jsonb_build_object('arquivoId', ${arquivoId}::text), ${AGORA.toISOString()})`,
    [abrir, abrir],
  );

  expect(resultados.map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
  const registrados = () => banco`SELECT tipo FROM cde.evento WHERE alvo_id = ${documentoId} AND tipo <> 'ARQUIVO_ENVIADO'`;
  expect(await registrados()).toMatchObject([{ tipo: "PRANCHA_ABERTA" }]);

  const baixar = () => emitirDownload(contextoDe(ana), { projetoId, arquivoId });
  await Promise.all([baixar(), baixar(), abrir()]);
  expect((await registrados()).map(({ tipo }) => tipo).sort()).toEqual(["ARQUIVO_BAIXADO", "ARQUIVO_BAIXADO", "PRANCHA_ABERTA"]);
});
