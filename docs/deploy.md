# Deploy de demonstração (Neon + Render)

A entrega oficial continua sendo o `docker compose` do [README](../README.md). Isto é só uma demonstração na internet,
a partir da branch `deploy`, que precisa estar no GitHub antes de começar.

A API fica pública e sem login: qualquer pessoa com o endereço pode dar lances e criar lotes (`/swagger`).

## 1. Neon (banco)

1. Crie um projeto com **Postgres 16** e região **AWS US East 1 (N. Virginia)**.
2. Barra lateral > **SQL Editor**, banco `neondb`. Cole e rode o conteúdo inteiro de
   [db/01_schema.sql](../db/01_schema.sql) (uma vez só).
3. Depois, o conteúdo inteiro de [db/02_carga.sql](../db/02_carga.sql).
4. Confira: `SELECT situacao, count(*) FROM lotes_resumo GROUP BY situacao;`
5. Botão **Connect**, com **Connection pooling desligado** (o host não pode ter `-pooler`). Anote host, usuário e senha.
6. Monte a string no formato do Npgsql, em uma linha (não use o formato `postgresql://` que o Neon mostra):

```
Host=<host>;Database=neondb;Username=<usuario>;Password=<senha>;SSL Mode=VerifyFull;Channel Binding=Require;GSS Encryption Mode=Disable
```

A senha vai direto no painel do Render. Não grave no repositório.

## 2. Render: API

**New > Web Service**, no repositório do projeto:

| Campo | Valor |
| --- | --- |
| Branch | `deploy` |
| Region | Virginia (US East) |
| Language | Docker |
| Root Directory | `api` |
| Dockerfile Path | `./Dockerfile` (relativo ao Root Directory) |
| Docker Build Context Directory | `.` (relativo ao Root Directory) |
| Instance Type | Free |
| Health Check Path (em **Advanced**) | `/arrematantes` |

Variáveis de ambiente (em **Advanced**):

| Nome | Valor |
| --- | --- |
| `ConnectionStrings__Leilao` | a string do passo 1 |
| `ASPNETCORE_HTTP_PORTS` | `10000` (a porta que o Render espera; a imagem usa 8080 por padrão) |
| `Logging__LogLevel__Microsoft.AspNetCore` | `Warning` (opcional: só reduz o log; se o Render recusar o ponto no nome, deixe de fora; não verificado) |

Crie o serviço, copie o endereço (`https://<api>.onrender.com`) e abra `https://<api>.onrender.com/arrematantes`:
devem aparecer os nomes da carga.

## 3. Render: site

**New > Static Site**, no mesmo repositório:

| Campo | Valor |
| --- | --- |
| Branch | `deploy` |
| Root Directory | `web` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dist` (relativo ao Root Directory) |

Variáveis de ambiente:

| Nome | Valor |
| --- | --- |
| `VITE_API_URL` | `https://<api>.onrender.com` (sem `/api` no fim) |
| `NODE_VERSION` | `24` (a mesma do Dockerfile do front) |

Depois de criar, na aba **Redirects/Rewrites** adicione: Source `/*`, Destination `/index.html`, Action **Rewrite**.
Sem isso, abrir `/lotes/6` direto dá 404. Copie o endereço do site (`https://<site>.onrender.com`).

O `VITE_API_URL` entra no build: se mudar, é preciso gerar o site de novo.

## 4. Liberar o site na API

No serviço da API: **Environment > Add variable**, depois **Save, rebuild, and deploy**.

| Nome | Valor |
| --- | --- |
| `CORS_ORIGEM` | `https://<site>.onrender.com` (só o endereço, sem caminho) |

Sem essa variável, o navegador bloqueia as chamadas do site. Abra o site, entre em um lote e dê um lance.

## Antes de mostrar

- O plano grátis dorme após 15 minutos sem tráfego e leva cerca de 1 minuto para acordar. Enquanto isso o site mostra
  "O servidor está acordando". Abra-o alguns minutos antes.
- As datas da carga são contadas a partir do momento em que ela roda, e os lotes encerram com o tempo.
  Recarregue os dados pouco antes de apresentar.

## Recarregar os dados

No SQL Editor do Neon, **apaga tudo** o que está no banco, inclusive os lances feitos na demonstração:

1. Rode [scripts/recarregar.sql](../scripts/recarregar.sql).
2. Rode [db/02_carga.sql](../db/02_carga.sql).
