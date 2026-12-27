import { it } from "vitest";
import { conferirFalhasDoBanco } from "../apoio/falhas-do-banco";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { unitOfWork } = usarBancoDeTeste();

it("a falha do banco diz o que falhou, sem os valores recebidos", () => conferirFalhasDoBanco(unitOfWork));
