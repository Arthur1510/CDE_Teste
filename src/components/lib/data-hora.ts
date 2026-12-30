const FORMATO = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** De `2027-01-15` para `15/01/2027`. Só o texto: um dia lido como `Date` pode virar o anterior. */
export const formatarDia = (dia: string): string => dia.split("-").toReversed().join("/");

/** `dd/mm/aaaa hh:mm`, no horário de Brasília. */
export const formatarDataHora = (data: Date): string => FORMATO.format(data).replace(",", "");
