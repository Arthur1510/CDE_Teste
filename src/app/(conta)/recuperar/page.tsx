import type { Metadata } from "next";
import { FormularioDeRecuperacao } from "./formulario";

export const metadata: Metadata = { title: "Criar nova senha · CDE" };

export default function PaginaDeRecuperacao() {
  return <FormularioDeRecuperacao />;
}
