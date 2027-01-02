import { createServer, type AddressInfo, type Socket } from "node:net";

interface Comportamento {
  /** No lugar da resposta de sucesso de cada etapa. */
  readonly recusas?: Partial<Record<"AUTH" | "MAIL" | "RCPT" | "MENSAGEM", string>>;
  /** `muda`: aceita a conexão e nunca responde. `sem-fim`: manda sempre mais um pedaço de uma resposta que não termina. */
  readonly demora?: "muda" | "sem-fim";
}

export interface Recebida {
  readonly credencial: string;
  readonly destinatarios: readonly string[];
  /** Cabeçalhos e corpo, como viajaram. */
  readonly conteudo: string;
}

/** Atende só esta máquina, sem TLS. Entende o mínimo do SMTP que o `nodemailer` usa. */
export async function abrirSmtpFalso({ recusas = {}, demora }: Comportamento = {}) {
  const recebidas: Recebida[] = [];
  const abertas = new Set<Socket>();

  const servidor = createServer((conexao) => {
    abertas.add(conexao);
    conexao.on("close", () => abertas.delete(conexao));
    conexao.on("error", () => {});
    const responder = (linha: string) => conexao.write(`${linha}\r\n`);

    if (demora === "muda") return;
    if (demora === "sem-fim") {
      const gotejar = setInterval(() => responder("220-aguarde"), 20);
      conexao.on("close", () => clearInterval(gotejar));
      return;
    }

    let credencial = "";
    let destinatarios: string[] = [];
    let pendente = "";
    let recebendoMensagem = false;

    const atender = (comando: string) => {
      const verbo = comando.split(" ")[0].toUpperCase();
      if (verbo === "EHLO") return responder("250-falso\r\n250 AUTH PLAIN");
      if (verbo === "AUTH") {
        credencial = Buffer.from(comando.split(" ")[2], "base64").toString("utf8");
        return responder(recusas.AUTH ?? "235 aceito");
      }
      if (verbo === "MAIL") return responder(recusas.MAIL ?? "250 aceito");
      if (verbo === "RCPT") {
        destinatarios.push(/<(.*)>/.exec(comando)![1]);
        return responder(recusas.RCPT ?? "250 aceito");
      }
      if (verbo === "DATA") {
        recebendoMensagem = true;
        return responder("354 pode mandar");
      }
      if (verbo === "QUIT") return conexao.end("221 ate logo\r\n");
      return responder("502 desconhecido");
    };

    responder("220 falso");
    conexao.setEncoding("utf8").on("data", (pedaco: string) => {
      pendente += pedaco;
      while (true) {
        const fim = recebendoMensagem ? "\r\n.\r\n" : "\r\n";
        const posicao = pendente.indexOf(fim);
        if (posicao < 0) return;
        const trecho = pendente.slice(0, posicao);
        pendente = pendente.slice(posicao + fim.length);
        if (!recebendoMensagem) {
          atender(trecho);
          continue;
        }
        recebendoMensagem = false;
        if (!recusas.MENSAGEM) recebidas.push({ credencial, destinatarios, conteudo: trecho });
        destinatarios = [];
        responder(recusas.MENSAGEM ?? "250 aceito");
      }
    });
  });

  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  return {
    porta: (servidor.address() as AddressInfo).port,
    recebidas,
    conexoesAbertas: () => abertas.size,
    async encerrar() {
      for (const conexao of abertas) conexao.destroy();
      await new Promise((pronto) => servidor.close(pronto));
    },
  };
}
