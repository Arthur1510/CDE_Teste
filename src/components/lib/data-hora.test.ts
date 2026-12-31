import { expect, it } from "vitest";
import { formatarHaQuanto } from "./data-hora";

it("diz há quanto tempo", () => {
  expect([-1, 0, 1, 2, 30].map(formatarHaQuanto)).toEqual(["hoje", "hoje", "ontem", "há 2 dias", "há 30 dias"]);
});
