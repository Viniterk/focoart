import { q } from './db.js';
import { HttpError, UUID_RE } from './http.js';
import { garanteMigracoes } from './migra.js';

const COLUNAS = `id, protocolo, user_id, status, segurado_nome, segurado_doc, segurado_endereco, segurado_email, segurado_tel,
  apolice, finalidade, to_char(vigencia_inicio,'YYYY-MM-DD') as vigencia_inicio, to_char(vigencia_fim,'YYYY-MM-DD') as vigencia_fim,
  local_risco, beneficiario, observacoes, valor_total, criado_em, emitido_em, emitido_por_nome, recusado_em, recusa_motivo, extras`;

const num = (r) => ({ ...r, valor_total: Number(r.valor_total), extras: Array.isArray(r.extras) ? r.extras : [] });

// Carrega a solicitação respeitando as permissões. Segurado só enxerga as próprias.
export async function carregaSolicitacao(id, usuario, { comConfig = false } = {}) {
  if (!UUID_RE.test(id || '')) throw new HttpError(404, 'Solicitação não encontrada.');
  await garanteMigracoes();
  const r = await q(`select ${COLUNAS}${comConfig ? ', config_emissao' : ''} from solicitacoes where id = $1`, [id]);
  const s = r[0];
  if (!s || (usuario.papel !== 'seguradora' && s.user_id !== usuario.id)) {
    throw new HttpError(404, 'Solicitação não encontrada.'); // 404 também para "sem permissão": não revela que existe
  }
  const obras = await q(
    `select titulo, artista, ano, tecnica, dimensoes, valor from obras where solicitacao_id = $1 order by ordem`, [id]);
  return { s: num(s), obras: obras.map((o) => ({ ...o, valor: Number(o.valor) })) };
}

