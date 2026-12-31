/** `AAAA-MM-DD`, para comparar como texto. */
const FORMATO = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const HORA = 60 * 60 * 1000;

/** Como `2027-01-15`, no horário de Brasília. */
export const diaDoBrasil = (instante: Date): string => FORMATO.format(instante);

/** O primeiro instante daquele dia, em Brasília. Nulo se `dia` não é um dia do calendário, como `2027-01-15`. */
export function inicioDoDia(dia: string): Date | null {
  const inicioEmUtc = /^\d{4}-\d{2}-\d{2}$/.test(dia) ? Date.parse(dia) : NaN;
  // Um dia que não existe, como 30 de fevereiro, pode ser lido como outro.
  if (Number.isNaN(inicioEmUtc) || !new Date(inicioEmUtc).toISOString().startsWith(dia)) return null;
  // Hora a hora, em vez de somar três: vale também com horário de verão.
  const horas = Array.from({ length: 24 }, (_, hora) => new Date(inicioEmUtc + hora * HORA));
  return horas.find((instante) => diaDoBrasil(instante) === dia) ?? null;
}

/** O primeiro instante depois daquele dia, em Brasília. Nulo se `dia` não é um dia do calendário, como `2027-01-15`. */
export function fimDoDia(dia: string): Date | null {
  const inicioEmUtc = /^\d{4}-\d{2}-\d{2}$/.test(dia) ? Date.parse(dia) : NaN;
  // Um dia que não existe, como 30 de fevereiro, pode ser lido como outro.
  if (Number.isNaN(inicioEmUtc) || !new Date(inicioEmUtc).toISOString().startsWith(dia)) return null;
  // Hora a hora, em vez de somar três: vale também com horário de verão.
  const seguintes = Array.from({ length: 24 }, (_, hora) => new Date(inicioEmUtc + (24 + hora) * HORA));
  return seguintes.find((instante) => diaDoBrasil(instante) > dia) ?? null;
}

/** Meia-noite de Brasília do primeiro dia de um período de `dias` dias de calendário encerrando no dia de `agora`. */
export function inicioDoPeriodo(agora: Date, dias: number): Date {
  const hojeEmUtc = Date.parse(diaDoBrasil(agora));
  const primeiroDia = new Date(hojeEmUtc - (dias - 1) * 24 * HORA).toISOString().slice(0, 10);
  return inicioDoDia(primeiroDia)!;
}

/** Dias do calendário de Brasília entre os dois: ontem à noite conta um, ainda que há poucas horas. */
export const diasEntre = (antes: Date, depois: Date): number =>
  Math.round((Date.parse(diaDoBrasil(depois)) - Date.parse(diaDoBrasil(antes))) / (24 * HORA));
