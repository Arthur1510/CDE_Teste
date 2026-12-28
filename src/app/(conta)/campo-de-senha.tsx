import { Campo } from "@/components/domain/Formulario";

export const CampoDeSenhaNova = ({ rotulo, valorInicial }: { rotulo: string; valorInicial?: string }) => (
  <Campo
    nome="senha"
    rotulo={rotulo}
    type="password"
    autoComplete="new-password"
    defaultValue={valorInicial}
    ajuda="Mínimo de 10 caracteres."
    required
  />
);
