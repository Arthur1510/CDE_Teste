import { describe, expect, it } from "vitest";
import { diaDoBrasil, diasEntre, fimDoDia, inicioDoDia, inicioDoPeriodo } from "./dia";

describe("dia do Brasil", () => {
  it.each([
    ["2027-01-15T02:59:59.999Z", "2027-01-14"],
    ["2027-01-15T03:00:00.000Z", "2027-01-15"],
    ["2027-01-16T00:00:00.000Z", "2027-01-15"],
    ["2027-01-16T02:59:59.999Z", "2027-01-15"],
    // Em 2018 havia horário de verão: a meia-noite era às 02:00 UTC.
    ["2018-12-01T02:00:00.000Z", "2018-12-01"],
  ])("%s é %s", (instante, dia) => {
    expect(diaDoBrasil(new Date(instante))).toBe(dia);
  });

  it.each([
    ["2027-01-15", "2027-01-16T03:00:00.000Z"],
    ["2026-12-31", "2027-01-01T03:00:00.000Z"],
    ["2028-02-29", "2028-03-01T03:00:00.000Z"],
    ["2018-12-01", "2018-12-02T02:00:00.000Z"],
  ])("%s termina em %s", (dia, instante) => {
    const fim = fimDoDia(dia)!;
    expect(fim.toISOString()).toBe(instante);
    expect(diaDoBrasil(new Date(fim.getTime() - 1))).toBe(dia);
  });

  it.each([
    "",
    " ",
    "x",
    "2027-02-29",
    "2027-02-30",
    "2027-13-01",
    "2027-00-10",
    "2027-1-5",
    "15/01/2027",
    "2027-01-15T10:00:00Z",
    " 2027-01-15",
    "2027-01-15\n",
    "2027-01-15\u0000",
    "+012027-01-15",
    "9999-12-31",
  ])("%j não é um dia que se possa usar", (dia) => {
    expect(fimDoDia(dia)).toBeNull();
  });
});

describe("dias entre dois instantes", () => {
  const ate31 = (iso: string) => diasEntre(new Date(iso), new Date("2026-12-31T12:00:00Z"));

  it("conta dias do calendário de Brasília, e não períodos de 24 horas", () => {
    expect(ate31("2026-12-31T03:00:00Z")).toBe(0);
    // 23h59 do dia 30 em Brasília, já dia 31 em UTC.
    expect(ate31("2026-12-31T02:59:00Z")).toBe(1);
    expect(ate31("2026-12-30T03:00:00Z")).toBe(1);
    expect(ate31("2026-12-30T02:59:00Z")).toBe(2);
    expect(ate31("2027-01-02T12:00:00Z")).toBe(-2);
  });
});

describe("início do dia e do período em Brasília", () => {
  it.each([
    ["2027-01-15", "2027-01-15T03:00:00.000Z"],
    ["2026-12-31", "2026-12-31T03:00:00.000Z"],
    ["2018-12-01", "2018-12-01T02:00:00.000Z"],
  ])("%s começa em %s", (dia, instante) => {
    const inicio = inicioDoDia(dia)!;
    expect(inicio.toISOString()).toBe(instante);
    expect(diaDoBrasil(inicio)).toBe(dia);
    expect(diaDoBrasil(new Date(inicio.getTime() - 1))).not.toBe(dia);
  });

  it("rejeita dias inexistentes em inicioDoDia", () => {
    expect(inicioDoDia("2027-02-29")).toBeNull();
    expect(inicioDoDia("invalido")).toBeNull();
  });

  it("inicioDoPeriodo vira à meia-noite de Brasília", () => {
    expect(inicioDoPeriodo(new Date("2026-12-31T02:59:59.999Z"), 7).toISOString()).toBe("2026-12-24T03:00:00.000Z");
    expect(inicioDoPeriodo(new Date("2026-12-31T03:00:00.000Z"), 7).toISOString()).toBe("2026-12-25T03:00:00.000Z");
    expect(inicioDoPeriodo(new Date("2026-12-31T15:00:00.000Z"), 1).toISOString()).toBe("2026-12-31T03:00:00.000Z");
  });
});
