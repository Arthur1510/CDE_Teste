export interface Cookie {
  readonly name: string;
  readonly value: string;
}

export interface CookieGravado extends Cookie {
  readonly options: {
    readonly httpOnly?: boolean;
    readonly sameSite?: boolean | "lax" | "strict" | "none";
    readonly secure?: boolean;
    readonly path?: string;
    readonly maxAge?: number;
  };
}

/** O que a borda (action, página ou proxy) entrega da requisição, para os adapters não importarem `next/*`. */
export interface Requisicao {
  readonly cookies: {
    ler(): Cookie[];
    /** `cabecalhos` impedem que um cache guarde a resposta que leva a sessão. */
    gravar(cookies: readonly CookieGravado[], cabecalhos?: Readonly<Record<string, string>>): void;
  };
  readonly https: boolean;
  /** Endereço do site, para os links das mensagens do modo local. */
  readonly origem: string;
  readonly ip: string | null;
}

export const opcoesDoCookieDeSessao = ({ https }: Requisicao) =>
  ({ httpOnly: true, sameSite: "lax", secure: https, path: "/" }) as const;
