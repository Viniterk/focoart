# Certificados de seguro — guia de instalação (Foco Art Seguros)

Este projeto é o site atual (`index.html`) **mais** o sistema de certificados de seguro de obras de arte.
O site principal continua igual; só ganhou links para o sistema (menu, modal "Obras de Arte" e rodapé).

## Onde fica cada coisa

| Endereço | Quem usa | O que é |
|---|---|---|
| `/certificados/` | Segurado (cliente) | Cria conta/entra, solicita certificado, importa arquivo com IA, acompanha status e baixa o PDF |
| `/certificados/seguradora/` | Seguradora | Lista de solicitações, prévia A4, Assinar e emitir, Baixar PDF, Recusar, Configurações do modelo |
| `/certificados/setup/` | Só você, uma vez | Cria as tabelas no banco e a conta da seguradora |
| `/api/*` | Sistema | 6 funções serverless (auth, requests, certificate, config, import, setup) — cabe no limite de 12 do plano Hobby |

## Passo a passo

### 1. Banco de dados (Neon Postgres, grátis, via Vercel)

1. No painel da Vercel, abra o projeto **focoart** → aba **Storage** → **Create Database** → escolha **Neon** (Marketplace).
2. Crie um banco **novo, só para a Foco Art**. Não reaproveite o do treina+: aqui ficam dados pessoais e valores de obras, e é melhor manter separado.
3. Conecte o banco ao projeto **focoart**. A Vercel cria sozinha a variável `DATABASE_URL`.

### 2. Variáveis de ambiente

Em **Settings → Environment Variables** do projeto focoart, crie (marque Production e Preview):

| Variável | Valor | Obrigatória |
|---|---|---|
| `DATABASE_URL` | criada pela Vercel ao conectar o Neon | sim |
| `SESSION_SECRET` | texto aleatório longo (veja abaixo) | sim |
| `SETUP_TOKEN` | senha temporária só para o setup (mín. 16 caracteres) | só no setup |
| `ANTHROPIC_API_KEY` | chave da API da Anthropic (console.anthropic.com) | para importar arquivo com IA |
| `ANTHROPIC_MODEL` | opcional; padrão `claude-haiku-5-5` | não |
| `RESEND_API_KEY` | chave do Resend | para os e-mails |
| `MAIL_FROM` | ex.: `Foco Art Seguros <certificados@focoartseguros.com.br>` | para os e-mails |
| `NOTIFY_EMAIL` | e-mail que recebe aviso de nova solicitação | para os e-mails |
| `SITE_URL` | `https://www.focoartseguros.com.br` | recomendada |

Para gerar o `SESSION_SECRET` no terminal (comando só gera texto, não altera nada):

```
openssl rand -base64 48
```

`openssl rand` gera bytes aleatórios; `-base64` imprime em texto; `48` é o número de bytes.

**Nunca** coloque chaves ou senhas dentro dos arquivos do projeto nem as envie a ninguém. Elas ficam só nas variáveis da Vercel.

### 3. Subir o projeto

Substitua os arquivos do repositório GitHub do focoart por este conteúdo (**sem** a pasta `node_modules`) e faça o commit na `main`. A Vercel faz o deploy sozinha. Dica: primeiro suba num branch para a Vercel gerar um endereço de **Preview** e teste lá antes de ir para produção.

O primeiro build instala as dependências (`npm install`) — demora alguns minutos por causa do Chromium usado para gerar o PDF.

### 4. Setup (uma vez)

1. Abra `https://www.focoartseguros.com.br/certificados/setup/`.
2. Informe o `SETUP_TOKEN`, o nome, e-mail e senha da conta da **seguradora**.
3. **Depois remova a variável `SETUP_TOKEN`** na Vercel e faça um novo deploy (Deployments → ⋯ → Redeploy). Sem ela, a página de setup responde 404 e ninguém consegue criar outra conta de seguradora.

### 5. Configurar o modelo do certificado

Entre em `/certificados/seguradora/` → **Configurações do modelo** e preencha: razão social, CNPJ/SUSEP, endereço, logo, nome e cargo do signatário, assinatura (desenhada ou imagem), texto de coberturas e rodapé. **Sem signatário e assinatura, o botão "Assinar e emitir" fica bloqueado.**

### 6. E-mails (Resend)

1. Crie conta em resend.com e adicione o domínio `focoartseguros.com.br`.
2. Cadastre no DNS do domínio os registros que o Resend mostrar (SPF/DKIM) e aguarde a verificação. Se o DNS do domínio estiver na Vercel, é em Domains → DNS Records.
3. Coloque `RESEND_API_KEY` e `MAIL_FROM` (com endereço do domínio verificado).

Se o e-mail falhar, a solicitação é salva do mesmo jeito (o envio é "melhor esforço").

## Como testar

1. Em `/certificados/`, crie uma conta de segurado e envie uma solicitação (teste também "Baixar planilha modelo" e importar o CSV).
2. Entre como seguradora, abra a solicitação, confira a prévia, clique em **Assinar e emitir** e baixe o PDF.
3. Volte como segurado: o status deve estar "emitido" e o PDF disponível.
4. Confirme que o segurado **não** abre `/certificados/seguradora/` nem vê solicitações de outro cliente.

Testes automáticos (rodam no seu computador, sem tocar no banco real):

```
npm install
npm test          # 22 verificações da API (banco em memória)
```

## Segurança — resumo

- Senhas com scrypt; sessão em cookie HttpOnly/Secure assinado; papel lido do banco a cada requisição.
- Cadastro público só cria "segurado". Conta da seguradora só via setup.
- Permissões e validações no servidor; limite de tentativas de login, de importações (20/h) e de PDFs (40/h) por usuário.
- Todo texto do usuário é escapado na prévia e no PDF; conteúdo de arquivos importados é tratado só como dado pela IA.
- Certificado emitido guarda uma cópia do modelo da data da emissão e fica travado.
- Nada do conteúdo das solicitações é gravado em log.

## Limitações conhecidas / próximos passos

- Não há "esqueci minha senha" nem confirmação de e-mail.
- Importação aceita `.xlsx` (não `.xls` antigo), `.csv`, `.docx`, PDF, imagem, `.txt`, `.json`.
- O site não tem página de Política de Privacidade; vale criar e linkar no aviso de LGPD.
- Marca d'água "PRÉVIA · NÃO EMITIDO" e rodapé "Página X de Y" no PDF foram acrescentados por precaução (removíveis).

## Login único (atualização)

- O ícone de conta (canto superior direito) existe na home, em /certificados/ e no painel da seguradora.
- É uma conta e uma sessão só: entrou em um lugar, está logado em todos. "Sair" no menu do ícone desloga de tudo.
- O "Portal do Cliente" da home agora é real (mostra o nome e as solicitações de certificado do usuário logado).
- Nenhuma variável de ambiente nova.

## Campos extras do formulário (atualização)

- Em **Área da seguradora → Configurações do modelo → Campos extras do formulário** a seguradora cria campos novos (texto curto, texto longo, número, data ou lista de opções), marca se é obrigatório e se aparece no PDF, e reordena com ↑ ↓. Vale clicar em "Salvar configurações" no fim da página.
- Os campos aparecem no formulário do cliente em "Informações adicionais". A seguradora vê tudo no detalhe da solicitação; só vai para o PDF o que estiver marcado "Aparece no PDF".
- Mudar ou apagar um campo depois não altera solicitações já enviadas nem certificados emitidos (o nome do campo fica "congelado" em cada solicitação).
- Limite: 20 campos. Nenhuma variável de ambiente nova.
- Banco de dados: a coluna nova (`extras`) é criada sozinha na primeira solicitação depois do deploy. Se preferir fazer à mão, no SQL Editor do Neon:
  `alter table solicitacoes add column if not exists extras jsonb not null default '[]'::jsonb;`

---

## Login com Google (opcional)

O botão **"Continuar com o Google"** aparece na janela do ícone de conta (home) e em `/certificados/`. Ele **só aparece depois** que a variável `GOOGLE_CLIENT_ID` for criada na Vercel; sem ela o site funciona normalmente só com e-mail e senha.

### Como ativar (uma vez só)
1. Acesse https://console.cloud.google.com e crie um projeto (ex.: "Foco Art Seguros").
2. **APIs e serviços → Tela de permissão OAuth**: tipo *Externo*; nome do app, e-mail de suporte e logo (opcional). Escopos: só os básicos (e-mail, perfil, openid). Depois clique em **Publicar app** (sem isso só os "usuários de teste" conseguem entrar).
3. **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth** → tipo **Aplicativo da Web**.
4. Em **Origens JavaScript autorizadas** adicione: `https://www.focoartseguros.com.br` (e, para testar no Preview, a URL do preview da Vercel). *Não* precisa de "URI de redirecionamento".
5. Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`).
6. Vercel → Settings → Environment Variables → `GOOGLE_CLIENT_ID` = esse valor (Production e Preview) → faça **Redeploy**.

O ID do cliente é público (aparece no navegador); **não há segredo para guardar**.

### Regras de segurança
- O servidor **verifica o token da Google** (assinatura, emissor, público = nosso ID, validade, e-mail verificado). Nada vindo do navegador é aceito sem isso.
- **A conta da seguradora nunca entra por Google** (continua e-mail + senha).
- Quem entra com Google e ainda não tem conta ganha uma conta de cliente (sem senha).
- Se já existia uma conta com o mesmo e-mail criada por senha (e-mail nunca verificado), ela é vinculada ao Google, **a senha antiga é desativada e as sessões antigas são derrubadas** (impede que alguém que cadastrou o e-mail de outra pessoa continue com acesso).

## Reforço de segurança desta versão
- Cabeçalhos globais: HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, `frame-ancestors`/`object-src`/`base-uri`/`form-action` restritos.
- `package.json`, `package-lock.json` e `vercel.json` deixam de ser públicos (404).
- **Sair** agora invalida o cookie no servidor (sai de todos os aparelhos).
- Limites contra abuso: formulário de solicitação (15/h por conta e 5/h por e-mail de destino — evita usar o site para mandar spam), importação com IA (20/h) e login com Google por IP.
- Chat do n8n fixado numa versão (`@n8n/chat@2.6.2`) em vez de "sempre a mais nova".
- O banco se atualiza sozinho na primeira requisição (nenhum SQL manual).

Testes: `npm test` (54 verificações de API/segurança) e, com o servidor de teste (`node tests/devserver.mjs`), `tests/e2e*.mjs` no navegador; `GOOGLE_TEST=1 node tests/devserver.mjs` + `node tests/e2e-google.mjs` simula o Google.

---

## Criação de conta só com convite
- Na **Área da seguradora → Convites e acesso**, clique em **Gerar código** e envie o **link de convite** ao cliente.
- Cada código vale para **uma conta só**, expira em **7 dias** e pode ser cancelado antes do uso. O código só aparece na hora em que é gerado.
- Vale para cadastro por e-mail/senha e para o primeiro acesso com Google. Quem já tem conta entra normalmente.

## E-mail de acesso da seguradora
Em **Convites e acesso → E-mail de acesso desta área** (pede a senha atual). Os avisos de nova solicitação e de nova cotação vão para esse mesmo e-mail de login (`NOTIFY_EMAIL` só é usado se não existir conta da seguradora).

## Testes
`npm test` (61 verificações) e, no navegador, `tests/e2e-convites.mjs` além dos demais `tests/e2e*.mjs`.

## Cotação da página inicial
O formulário envia os dados por e-mail (`api/quote.js`), com "Responder" apontando para o cliente. Limite: 5 por hora por pessoa e 40 por dia no total.
