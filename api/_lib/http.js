// Utilitários HTTP comuns às funções da Vercel.

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  if (body === undefined) return res.end();
  if (body instanceof Uint8Array) return res.end(Buffer.from(body)); // Buffer ou Uint8Array (PDF do Puppeteer)
  if (typeof body === 'string') return res.end(body);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(body));
}

// Envolve um handler: trata erros sem nunca registrar conteúdo de requisições (LGPD).
export function handler(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof HttpError) {
        return send(res, err.status, { erro: err.message, ...(err.extra || {}) });
      }
      // Só o tipo/código do erro vai para o log; nunca dados do usuário.
      console.error('erro_interno', err && (err.code || err.name));
      return send(res, 500, { erro: 'Erro interno. Tente novamente em instantes.' });
    }
  };
}

export function metodo(req, ...permitidos) {
  if (!permitidos.includes(req.method)) {
    throw new HttpError(405, 'Método não permitido.');
  }
}

export function query(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  const u = new URL(req.url, 'http://x');
  return Object.fromEntries(u.searchParams.entries());
}

// Corpo JSON (a Vercel já converte application/json para objeto).
export function jsonBody(req) {
  const ct = String(req.headers['content-type'] || '');
  if (!ct.includes('application/json')) throw new HttpError(415, 'Envie os dados em JSON.');
  let b = req.body;
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { throw new HttpError(400, 'JSON inválido.'); }
  }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Corpo da requisição inválido.');
  return b;
}

// Lê o corpo bruto (para uploads), com limite de tamanho.
export async function rawBody(req, maxBytes) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > maxBytes) throw new HttpError(413, 'Arquivo muito grande.');
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new HttpError(413, 'Arquivo muito grande.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Proteção CSRF extra (além do SameSite=Lax): mutações só do mesmo site.
export function mesmaOrigem(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin) {
    let h;
    try { h = new URL(origin).host; } catch { h = ''; }
    if (h !== host) throw new HttpError(403, 'Origem não permitida.');
  } else if (req.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, 'Origem não permitida.');
  }
}

export function ip(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || req.socket?.remoteAddress || 'desconhecido';
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
