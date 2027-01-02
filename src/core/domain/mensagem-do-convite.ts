import { escaparHtml } from "./html";
import { descreverPapel, type Papel } from "./membro";
import { limparNome } from "./nome";
import type { Projeto } from "./projeto";
import type { Email } from "./usuario";

/** O que se diz a quem foi convidado ou incluído em um projeto. Leva o token: não pode ser gravado nem registrado em log. */
export interface EntradaNoProjeto {
  readonly para: Email;
  readonly projeto: Pick<Projeto, "id" | "codigo" | "nome">;
  readonly papel: Papel;
  /** Nulo se a pessoa entrou na hora, por ter conta com e-mail confirmado. */
  readonly convite: { readonly token: string; readonly validoAte: Date } | null;
  /** Quem entrou é quem fez a ação. */
  readonly porSiMesmo: boolean;
}

export const enderecoDoConvite = (enderecoDoSite: string, token: string): string => `${enderecoDoSite}/convite/${token}`;

const DATA_E_HORA = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** Uma quebra de linha no assunto acrescentaria cabeçalhos à mensagem. */
const emUmaLinha = (texto: string): string => limparNome(texto.replace(/\p{Cc}/gu, " "));

interface Conteudo {
  readonly assunto: string;
  readonly antes: readonly string[];
  readonly link: { readonly rotulo: string; readonly endereco: string };
  readonly depois: readonly string[];
}

function conteudoDe({ projeto, papel, convite }: EntradaNoProjeto, enderecoDoSite: string): Conteudo {
  const nome = emUmaLinha(projeto.nome);
  const noProjeto = `${nome} (${projeto.codigo})`;
  const doPapel = `O seu papel: ${descreverPapel(papel).nome}.`;
  if (!convite) {
    return {
      assunto: `CDE: você entrou no projeto ${nome}`,
      antes: [`Você agora faz parte do projeto ${noProjeto} no CDE.`, doPapel],
      link: { rotulo: "Abrir o projeto", endereco: `${enderecoDoSite}/p/${projeto.id}/documentos` },
      depois: ["Entre com a conta que você já tem, com este e-mail."],
    };
  }
  return {
    assunto: `CDE: convite para o projeto ${nome}`,
    antes: [
      `Você recebeu um convite para participar do projeto ${noProjeto} no CDE.`,
      doPapel,
      `O convite vale até ${DATA_E_HORA.format(convite.validoAte)}, no horário de Brasília.`,
    ],
    link: { rotulo: "Aceitar o convite", endereco: enderecoDoConvite(enderecoDoSite, convite.token) },
    depois: ["O link é só seu: não o encaminhe. Se você não esperava este convite, ignore esta mensagem."],
  };
}

/** `html` já escapado. `texto` diz o mesmo. */
export function escreverMensagemDoConvite(
  entrada: EntradaNoProjeto,
  enderecoDoSite: string,
): { assunto: string; texto: string; html: string } {
  const { assunto, antes, link, depois } = conteudoDe(entrada, enderecoDoSite);
  const paragrafos = (textos: readonly string[]) => textos.map((texto) => `<p>${escaparHtml(texto)}</p>`);
  const endereco = escaparHtml(link.endereco);
  return {
    assunto,
    texto: [...antes, "", `${link.rotulo}:`, link.endereco, "", ...depois].join("\n"),
    html: [
      '<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1c2733">',
      ...paragrafos(antes),
      `<p><a href="${endereco}" style="color:#0063a3;font-weight:bold">${escaparHtml(link.rotulo)}</a><br>${endereco}</p>`,
      ...paragrafos(depois),
      "</body></html>",
    ].join("\n"),
  };
}
