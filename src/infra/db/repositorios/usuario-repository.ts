import { eq, inArray } from "drizzle-orm";
import type { Email, Usuario } from "@/core/domain/usuario";
import type { IUsuarioRepository } from "@/core/ports/usuario-repository";
import type { Banco } from "../banco";
import { usuario as tabela } from "../schema/f00-fundacao";

const COLUNAS = {
  id: tabela.id,
  identidade: tabela.identidadeExterna,
  email: tabela.email,
  nome: tabela.nome,
  emailConfirmadoEm: tabela.emailConfirmadoEm,
  adminGeral: tabela.adminGeral,
  resumoPorEmail: tabela.resumoPorEmail,
};

const lerUsuario = ({ email, ...linha }: Omit<Usuario, "email"> & { readonly email: string }): Usuario => ({
  ...linha,
  email: email as Email,
});

export class UsuarioRepository implements IUsuarioRepository {
  constructor(private readonly banco: Banco) {}

  async porIdentidade(identidade: string): Promise<Usuario | null> {
    const [linha] = await this.banco.select(COLUNAS).from(tabela).where(eq(tabela.identidadeExterna, identidade));
    return linha ? lerUsuario(linha) : null;
  }

  async bloquearPorIdentidade(identidade: string): Promise<Usuario | null> {
    // `NO KEY` deixa passar quem só grava uma referência a esta pessoa, como o ator de um evento. Com
    // `FOR UPDATE`, essa gravação esperaria aqui com um projeto travado, e as duas entrariam em deadlock.
    const [linha] = await this.banco
      .select(COLUNAS)
      .from(tabela)
      .where(eq(tabela.identidadeExterna, identidade))
      .for("no key update");
    return linha ? lerUsuario(linha) : null;
  }

  async porId(usuarioId: string): Promise<Usuario | null> {
    const [linha] = await this.banco.select(COLUNAS).from(tabela).where(eq(tabela.id, usuarioId));
    return linha ? lerUsuario(linha) : null;
  }

  async nomes(usuarioIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (usuarioIds.length === 0) return new Map();
    const linhas = await this.banco
      .select({ id: tabela.id, nome: tabela.nome })
      .from(tabela)
      .where(inArray(tabela.id, [...usuarioIds]));
    return new Map(linhas.map(({ id, nome }) => [id, nome]));
  }

  async porEmail(email: Email): Promise<Usuario | null> {
    const [linha] = await this.banco.select(COLUNAS).from(tabela).where(eq(tabela.email, email));
    return linha ? lerUsuario(linha) : null;
  }

  async salvar({ identidade, ...usuario }: Usuario): Promise<void> {
    const { nome, emailConfirmadoEm, adminGeral, resumoPorEmail } = usuario;
    await this.banco
      .insert(tabela)
      .values({ ...usuario, identidadeExterna: identidade })
      // Incluir identidade ou e-mail, que são chaves, trocaria a trava por uma que causa o deadlock acima.
      .onConflictDoUpdate({ target: tabela.id, set: { nome, emailConfirmadoEm, adminGeral, resumoPorEmail } });
  }
}
