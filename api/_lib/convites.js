import crypto from 'node:crypto';

// Códigos de convite: sem eles ninguém cria conta. São gerados pela seguradora (dono), valem uma vez só
// e expiram. No banco fica apenas o hash, então um vazamento do banco não revela códigos válidos.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 símbolos, sem 0/O e 1/I para não confundir
export const VALIDADE_DIAS = 7;

export function geraCodigo() {
  const b = crypto.randomBytes(8);
  const c = Array.from(b, (x) => ALFABETO[x % 32]).join('');
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

// Aceita minúsculas, espaços e traço. Devolve '' se o formato não bate.
export function normalizaCodigo(v) {
  const c = String(typeof v === 'string' ? v : '').toUpperCase().replace(/[\s-]/g, '');
  return c.length === 8 && [...c].every((x) => ALFABETO.includes(x)) ? c : '';
}

export const hashCodigo = (codigo) =>
  crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update('convite:' + normalizaCodigo(codigo)).digest('hex');

// Gasta o código e cria a conta numa ÚNICA instrução: se o cadastro falhar (ex.: e-mail repetido),
// o código não é consumido; se duas pessoas usarem o mesmo código juntas, só uma consegue.
export const SQL_CRIA_COM_CONVITE = (colunas, valores, retorno) => `
  with c as (
    update convites set usado_em = now(), usado_por = $1
    where codigo_hash = $2 and usado_em is null and revogado_em is null and expira_em > now()
    returning id
  )
  insert into usuarios (${colunas}) select ${valores} from c returning ${retorno}`;
