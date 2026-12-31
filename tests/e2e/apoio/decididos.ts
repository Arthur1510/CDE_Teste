/**
 * O projeto em que a coordenação já decidiu, criado por preparar-dados.mts pelos casos de uso, para quem só precisa do
 * resultado. O caminho pelas telas está em aprovacoes.spec.ts.
 * Cada teste que grava usa o seu documento.
 */
export const DECIDIDOS = {
  codigo: "DEC",
  nome: "Obra com pedidos decididos",
  projetista: { nome: "Davi Projetista", email: "davi@exemplo.com" },
  coordenadora: { nome: "Célia Coordenadora", email: "celia@exemplo.com" },
  outraEquipe: { nome: "Estela Estrutural", email: "estela@exemplo.com" },
  devolvida: {
    codigo: "DEC-ARQ-EX-PL-F001",
    titulo: "Planta F001",
    oQueMudou: "Porta do lavabo invertida",
    motivo: "Falta a cota do eixo B.\nRever o selo.",
  },
  aprovada: {
    codigo: "DEC-ARQ-EX-PL-F002",
    titulo: "Planta F002",
    anotacao: "Anotação reservada à equipe",
    oQueMudou: "Escada deslocada para o eixo C",
  },
} as const;
