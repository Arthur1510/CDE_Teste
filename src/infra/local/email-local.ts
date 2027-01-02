import type { IEmailGateway, MensagemDeEmail } from "@/core/ports/email-gateway";
import { gravarMensagem } from "./mensagens";

/** Grava em `emails/`, na pasta local, ao lado das mensagens de login. */
export class EmailLocal implements IEmailGateway {
  constructor(private readonly pastaLocal: string) {}

  enviar({ para, assunto, texto }: MensagemDeEmail): Promise<void> {
    return gravarMensagem(this.pastaLocal, { para, assunto, texto });
  }
}
