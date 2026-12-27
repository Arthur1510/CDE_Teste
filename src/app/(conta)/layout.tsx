import type { Metadata } from "next";
import { CartaoCentral } from "./partes";

export const metadata: Metadata = { robots: { index: false } };

export default function LayoutDeConta({ children }: LayoutProps<"/">) {
  return <CartaoCentral>{children}</CartaoCentral>;
}
