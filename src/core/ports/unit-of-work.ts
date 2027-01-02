import type { IApontamentoRepository } from "./apontamento-repository";
import type { IDocumentoRepository } from "./documento-repository";
import type { IEventoRepository } from "./evento-repository";
import type { INotificacaoRepository } from "./notificacao-repository";
import type { IProjetoRepository } from "./projeto-repository";
import type { IUsuarioRepository } from "./usuario-repository";

export interface Repositorios {
  readonly usuarios: IUsuarioRepository;
  readonly projetos: IProjetoRepository;
  readonly documentos: IDocumentoRepository;
  readonly apontamentos: IApontamentoRepository;
  readonly eventos: IEventoRepository;
  readonly avisos: INotificacaoRepository;
}

export interface IUnitOfWork {
  /**
   * Executa `fn` em uma transação e devolve o seu resultado. Qualquer erro desfaz tudo, inclusive os
   * eventos, e é relançado. Os repositórios só valem dentro de `fn`.
   */
  run<T>(fn: (repositorios: Repositorios) => Promise<T>): Promise<T>;
}
