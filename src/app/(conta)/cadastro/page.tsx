import type { Metadata } from "next";
import { FormularioDeCadastro } from "./formulario";

export const metadata: Metadata = { title: "Criar conta · CDE" };

export default function PaginaDeCadastro() {
  return <FormularioDeCadastro />;
}
