import { q } from './db.js';

// Quem recebe os avisos internos (nova solicitação e nova cotação): o e-mail de LOGIN da área da seguradora.
// Trocar o e-mail no painel já troca o destino. NOTIFY_EMAIL só é usado se não houver conta da seguradora.
export async function destinosAviso() {
  const contas = (await q(`select email from usuarios where papel = 'seguradora'`)).map((r) => r.email);
  if (contas.length) return contas;
  return (process.env.NOTIFY_EMAIL || '').split(',').map((x) => x.trim()).filter(Boolean);
}
