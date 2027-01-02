import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import type { Banco } from "./banco";
import { lerErroDoBanco } from "./erro-do-banco";
import { ApontamentoRepository } from "./repositorios/apontamento-repository";
import { DocumentoRepository } from "./repositorios/documento-repository";
import { EventoRepository } from "./repositorios/evento-repository";
import { NotificacaoRepository } from "./repositorios/notificacao-repository";
import { ProjetoRepository } from "./repositorios/projeto-repository";
import { UsuarioRepository } from "./repositorios/usuario-repository";

export const criarUnitOfWork = (banco: Banco): IUnitOfWork => ({
  async run(fn) {
    try {
      return await banco.transaction((transacao) =>
        fn({
          usuarios: new UsuarioRepository(transacao),
          projetos: new ProjetoRepository(transacao),
          documentos: new DocumentoRepository(transacao),
          apontamentos: new ApontamentoRepository(transacao),
          eventos: new EventoRepository(transacao),
          avisos: new NotificacaoRepository(transacao),
        }),
      );
    } catch (erro) {
      throw lerErroDoBanco(erro);
    }
  },
});
