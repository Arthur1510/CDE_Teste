const FORMATO = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** `dd/mm/aaaa hh:mm`, no horário de Brasília. */
export const formatarDataHora = (data: Date): string => FORMATO.format(data).replace(",", "");
