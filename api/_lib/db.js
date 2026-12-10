import { neon } from '@neondatabase/serverless';
import { HttpError } from './http.js';

let sql;

// Executa uma consulta parametrizada ($1, $2...) e devolve as linhas.
// Nunca monte SQL concatenando texto do usuário: sempre use parâmetros.
export async function q(text, params = []) {
  // Gancho usado apenas pelos testes automatizados (banco em memória).
  if (globalThis.__FA_DB__) return globalThis.__FA_DB__(text, params);
  if (!sql) {
    const url = process.env.DATABASE_URL || process.env.STORAGE_DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new HttpError(503, 'Banco de dados não configurado.');
    sql = neon(url);
  }
  return sql.query(text, params);
}
