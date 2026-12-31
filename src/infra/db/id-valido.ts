/** O PostgreSQL falharia ao comparar um `uuid` com um texto qualquer, vindo de uma URL. */
export const idValido = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
