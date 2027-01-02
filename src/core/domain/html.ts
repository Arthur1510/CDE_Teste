const ENTIDADES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Para pôr dado vindo de pessoas no HTML de um e-mail, em texto ou entre aspas em um atributo. */
export const escaparHtml = (texto: string): string =>
  texto.replace(/[&<>"']/g, (caractere) => ENTIDADES[caractere] ?? caractere);
