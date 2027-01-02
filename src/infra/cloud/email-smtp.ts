import { createTransport, type Transporter } from "nodemailer";
import type { IEmailGateway, MensagemDeEmail } from "@/core/ports/email-gateway";

export interface AcessoAoSmtp {
  /** O endereço do Gmail do sistema, que também é o remetente. */
  readonly usuario: string;
  /** Senha de aplicativo. */
  readonly senha: string;
}

export class EmailSmtp implements IEmailGateway {
  private readonly transporte: Transporter;

  constructor(private readonly acesso: AcessoAoSmtp) {
    this.transporte = createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: acesso.usuario, pass: acesso.senha },
    });
  }

  async enviar({ para, assunto, texto, html }: MensagemDeEmail): Promise<void> {
    await this.transporte.sendMail({
      from: { name: "CDE", address: this.acesso.usuario },
      to: para,
      subject: assunto,
      text: texto,
      html,
    });
  }
}
