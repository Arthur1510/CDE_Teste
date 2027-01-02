import type { Email } from "@/core/domain/usuario";

export interface MensagemDeEmail {
  readonly para: Email;
  readonly assunto: string;
  /** Para quem não lê HTML. Diz o mesmo que `html`. */
  readonly texto: string;
  /** Com todo dado vindo de pessoas já escapado. */
  readonly html: string;
}

export interface IEmailGateway {
  /** Rejeita se a mensagem não foi aceita para entrega. Chame sempre fora da transação: a entrega pode demorar. */
  enviar(mensagem: MensagemDeEmail): Promise<void>;
}

/** O que é preciso para escrever a alguém: por onde a mensagem sai e para onde os links dela levam. */
export interface Correio {
  readonly email: IEmailGateway;
  /** Sem barra no final. Na nuvem, só da configuração: o cabeçalho da requisição pode ser forjado. */
  readonly enderecoDoSite: string;
}
