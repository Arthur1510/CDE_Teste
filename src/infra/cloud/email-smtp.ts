import { createTransport, type Transporter } from "nodemailer";
import type { IEmailGateway, MensagemDeEmail } from "@/core/ports/email-gateway";

export interface AcessoAoSmtp {
  /** O endereço do Gmail do sistema, que também é o remetente. */
  readonly usuario: string;
  /** Senha de aplicativo. */
  readonly senha: string;
}

export interface ServidorSmtp {
  readonly host: string;
  readonly port: number;
  /** TLS desde o início da conexão. */
  readonly secure: boolean;
  /** Em milissegundos, para o envio inteiro. */
  readonly prazo: number;
}

/** O prazo é o de quem espera na tela pelo convite: depois dele, ninguém mais aguarda a resposta. */
const GMAIL: ServidorSmtp = { host: "smtp.gmail.com", port: 465, secure: true, prazo: 10_000 };

export class EmailSmtp implements IEmailGateway {
  private readonly transporte: Transporter;
  private readonly prazo: number;

  constructor(
    private readonly acesso: AcessoAoSmtp,
    { prazo, ...servidor }: ServidorSmtp = GMAIL,
  ) {
    this.prazo = prazo;
    this.transporte = createTransport({
      ...servidor,
      auth: { user: acesso.usuario, pass: acesso.senha },
      connectionTimeout: prazo,
      greetingTimeout: prazo,
      socketTimeout: prazo,
    });
  }

  async enviar({ para, assunto, texto, html }: MensagemDeEmail): Promise<void> {
    try {
      await this.transporte.sendMail({
        from: { name: "CDE", address: this.acesso.usuario },
        // Como objeto: em texto, o nodemailer leria a vírgula de `a,b@exemplo.com` como dois destinatários.
        to: { name: "", address: para },
        subject: assunto,
        text: texto,
        html,
        // Os prazos do transporte valem por etapa; este vale para a soma e fecha a conexão.
        signal: AbortSignal.timeout(this.prazo),
      });
    } catch (erro) {
      throw new EmailNaoAceito(erro);
    }
  }
}

/** O erro original repete a resposta do servidor, que pode citar a mensagem, com o token do convite. Só os códigos seguem. */
class EmailNaoAceito extends Error {
  /** Ex.: `EAUTH, 535`. */
  readonly code: string;

  constructor(original: unknown) {
    const { code, originalCode, responseCode } = original as Record<"code" | "originalCode" | "responseCode", unknown>;
    const codigos = [code, originalCode, responseCode].filter(Boolean).join(", ") || "sem código";
    super(`O servidor de e-mail não aceitou a mensagem (${codigos}).`);
    this.name = "EmailNaoAceito";
    this.code = codigos;
  }
}
