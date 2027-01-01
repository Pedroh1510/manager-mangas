# manager-mangas

API REST para gerenciamento e download de mangás, com suporte a fontes via plugins/connectors (atualmente: Mangeek). Construída com Node.js, Express, PostgreSQL e Redis.

## Funcionalidades

- Listagem de plugins disponíveis (conector: Mangeek)
- Busca de mangás e capítulos por plugin
- Download de páginas individualmente ou em lote
- Gerenciamento de mangás cadastrados (registro, atualização, remoção)
- Autenticação por cookie e credenciais por plugin
- Fila de downloads assíncrona via BullMQ
- Documentação interativa via Swagger UI (`/api-docs`)
- Painel de filas via Bull Board (`/queues`)

## Tecnologias

- **Runtime:** Node.js 26
- **Framework:** Express
- **Banco de dados:** PostgreSQL
- **Fila:** Redis + BullMQ
- **Validação:** Joi
- **Linter/Formatter:** Biome
- **Testes:** Vitest
- **Migrations:** node-pg-migrate

## Pré-requisitos

- Node.js 26+
- PostgreSQL
- Redis
- Docker (opcional, recomendado)

## Variáveis de Ambiente

Crie um arquivo `.env.development` na raiz do projeto:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/mangas
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=mangas
POSTGRES_USER=user
POSTGRES_PASSWORD=password
APPLICATION_NAME=manager-mangas
REDIS_HOST=localhost
REDIS_PORT=6379
PORT=3001
URL=http://localhost:3001
URL_DOC=http://localhost:3001
CONCURRENCY=1
ENABLE_JOB=true
# opcionais
POSTGRES_SSL=false                 # "true" liga SSL na conexão com o Postgres; padrão: desligado, em qualquer ambiente
DB_BACKUP_DIR=/app/appdata/db-backups  # backups feitos antes das migrations ao subir o container
POSTGRES_POOL_MAX=10               # máximo de conexões abertas com o Postgres pelo processo; padrão: 10
IMAGE_CONVERSION_ENABLED=true      # "false" grava as páginas no formato original, sem converter para webp
IMAGE_CONVERSION_CONCURRENCY=3     # conversões simultâneas no processo; padrão: núcleos - 1 (mínimo 1)
```

## Instalação e Execução

### Com Docker (recomendado)

```bash
# Suba apenas os serviços de infraestrutura (PostgreSQL + Redis)
npm run docker:services

# Suba a aplicação completa com hot-reload
npm run docker:dev
```

### Local

```bash
npm install

# Rodar migrations
npm run migrations:up

# Desenvolvimento com hot-reload
npm run dev

# Produção
npm run server
```

## Migrations

```bash
# Listar migrations pendentes
npm run migrations

# Criar nova migration
npm run migrations:create -- nome-da-migration

# Aplicar migrations
npm run migrations:up
```

### Em produção: ao subir o container

O comando da imagem roda `src/scripts/migrateOnStart.js` antes do app:

1. Confere as migrations pendentes. Sem pendentes, o app sobe direto, sem backup.
2. Com pendentes, faz `pg_dump` do schema `public` em `DB_BACKUP_DIR` e guarda os 10 backups mais novos. Só arquivo terminado em `.dump` é backup completo.
3. Aplica todas as pendentes em uma única transação e sobe o app.

Se qualquer etapa falhar, o container sai com erro e o app não sobe. O log traz o erro e, se já houver, o caminho do backup. No Coolify, o container antigo continua no ar.

**O app antigo ainda roda enquanto a migration é aplicada**, e continua rodando se o container novo falhar depois dela. Toda migration precisa funcionar com a versão anterior do app: para remover ou renomear uma coluna, primeiro publique o código que não a usa e só depois a migration. Uma migration com `pgm.noTransaction()` quebra a transação única e pode ficar aplicada pela metade.

**A migração automática é só de estrutura.** Migração de dados que pede revisão vira um script separado em `src/scripts/`, rodado à mão depois do "sim" do usuário.

Para restaurar um backup, pare o app e rode, com a imagem do app (o `pg_restore` do Postgres 16 não lê o arquivo):

```bash
# PGHOST, PGUSER, PGPASSWORD e PGDATABASE apontando para o banco; apaga e recria as tabelas
pg_restore --clean --if-exists --no-owner -d "$PGDATABASE" /app/appdata/db-backups/mangas-<data>.dump
```

Contra o Postgres 16, ele avisa `unrecognized configuration parameter "transaction_timeout"`, diz `errors ignored on restore: 1` e sai com código 1. Esse erro é esperado e não afeta os dados; qualquer outro não é.

## API

### Endpoints Públicos

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET` | `/status` | Verifica status da API e banco de dados |
| `GET` | `/migrations` | Lista migrations pendentes |
| `GET` | `/mangas/plugins` | Lista plugins disponíveis (filtro por `?name=`) |
| `GET` | `/mangas/:pluginId` | Lista mangás de um plugin (filtro por `?title=`) |
| `GET` | `/mangas/:pluginId/manga` | Lista capítulos de um mangá (`?mangaId=`) |
| `GET` | `/mangas/:pluginId/pages` | Lista páginas de um capítulo (`?chapterId=`) |
| `GET` | `/mangas/download` | Download de páginas (`?manga=&chapter=&idChapter=&pages=`) |

### Endpoints de Administração (`/mangas/adm`)

| Método | Rota | Descrição |
|--------|------|-----------|
| `POST` | `/mangas/adm` | Cadastra um mangá para acompanhamento |
| `GET` | `/mangas/adm` | Lista mangás cadastrados (filtro por `?title=`) |
| `DELETE` | `/mangas/adm` | Remove um mangá (`?title=`) |
| `POST` | `/mangas/adm/cookie` | Registra cookie de autenticação por plugin |
| `POST` | `/mangas/adm/credentials` | Registra credenciais (login/senha) por plugin |
| `GET` | `/mangas/adm/download` | Download de um mangá (`?title=&volume=`) |
| `GET` | `/mangas/adm/download-batch` | Download em lote (`?title=`) |
| `GET` | `/mangas/adm/update-mangas` | Atualiza capítulos dos mangás cadastrados |
| `GET` | `/mangas/adm/update-mangas/batch` | Atualização em lote por plugin (`?idPlugin=`) |
| `GET` | `/mangas/adm/chapters` | Atualiza capítulos de um mangá (`?title=`) |
| `DELETE` | `/mangas/adm/chapters` | Remove capítulos (`?title=&volume=`) |
| `POST` | `/mangas/adm/:idManga/chapters/:idChapter/redownload` | Busca as páginas do capítulo na fonte e enfileira o download |
| `GET` | `/mangas/adm/chapters/missing` | Lista capítulos faltantes de um mangá |

Documentação completa disponível em `http://localhost:3001/api-docs` após iniciar o servidor.

## Testes

```bash
# Rodar todos os testes
npm test

# Rodar testes dentro do container Docker
npm run docker:app:test
```

## Linter e Formatação

```bash
# Verificar linting
npm run biome:lint

# Corrigir linting automaticamente
npm run biome:lint:fix

# Verificar formatação
npm run biome:format

# Corrigir formatação automaticamente
npm run biome:format:fix

# Verificar tudo (lint + imports)
npm run biome:check:fix
```

## Build e Deploy

Produção roda no Coolify, que builda este `Dockerfile` a partir da `main` depois que o CI passa (`.github/workflows/deploy.yml`). Nenhuma imagem é publicada no Docker Hub.

```bash
# Build local da imagem
docker build -t mangas .
```

O arquivo `compose.prod.yml` pode ser usado para ambiente de produção.

## Varredura de capítulos vazios

Verifica todos os `.cbz` em `downloads/` com a mesma regra do download (ver "Capítulo vazio" em `GLOSSARY.md`). Rodar dentro do container, em `/app`:

```bash
# Só relatório: não altera nada
docker exec <container> node src/scripts/sweepBlankChapters.js > relatorio.txt

# Aplicar: bloqueia cada capítulo vazio no link de origem e apaga registro e arquivo
docker exec <container> node src/scripts/sweepBlankChapters.js --apply > aplicado.txt
```

- O progresso sai em stderr (a cada 100 arquivos); cada achado sai em stdout assim que é encontrado, uma linha por arquivo, e os totais no fim. Os logs JSON também vão para stdout; `grep '^\['` separa os achados.
- `[found]`: vazio, seria bloqueado. `[blocked]`: bloqueado agora. `[failed]`: o bloqueio falhou (código de saída 1; rodar de novo é seguro).
- `[orphan]`: arquivo vazio sem capítulo correspondente no banco; nunca é alterado. `[unreadable]`: `.cbz` que não abre ou que passou de 60 s de leitura; nunca é alterado.
- Página que na verdade é HTML (erro do site salvo como imagem) conta como página vazia e gera o log `page_not_image`.
- `docker exec -e IMAGE_CONVERSION_CONCURRENCY=1 …` reduz o uso de CPU, com a varredura mais lenta.

## Estrutura do Projeto

```
src/
├── controller/         # Controllers Express (rotas e handlers)
├── service/            # Serviços e regras de negócio
│   └── queue/          # Filas BullMQ (por conector, background-tasks, download)
├── connectors/         # Conectores de fontes de mangá + registry
├── repository/         # Acesso ao banco de dados
├── scripts/            # Comandos avulsos (varredura de capítulos vazios)
├── validators/         # Validação de entrada (Joi)
├── utils/              # Funções puras (parsing, cache de catálogo)
├── infra/
│   ├── migrations/     # Migrations do banco de dados
│   ├── database.js     # Configuração do PostgreSQL
│   ├── env.js          # Variáveis de ambiente
│   ├── errors.js       # Classes de erro customizadas
│   ├── logger.js       # Logger (Winston)
│   └── swagger.js      # Configuração do Swagger
├── routes.js           # Roteamento principal
└── server.js           # Entry point
```

## Análise estática (SAST)

`npm run sast` roda a mesma análise do CI, com as regras do [sast-rules](https://github.com/Pedroh1510/sast-rules). Só achado novo reprova; os antigos ficam em `.sast-baseline.json`, que só pode diminuir (`npm run sast -- --update-baseline` depois de corrigir). Falso positivo: `// nosemgrep: <regra> — <motivo>`.

## Checagens locais (hooks do git)

Os hooks ficam em `.husky/` e param na primeira falha:

| Hook | O que roda |
|------|------------|
| `pre-commit` | `lint-staged` (Biome corrige lint e formatação dos arquivos staged de `src/`) e gitleaks no que está staged |
| `pre-push` | testes unitários, `npm run sast` e `npm run audit:ci`; push que só apaga branch não roda nada |

Só no CI: lint do `src/` inteiro, cobertura mínima dos testes e gitleaks em todos os commits do PR. O build da imagem acontece no deploy.

**Instalação:** `npm ci` traz husky, lint-staged, Biome, Vitest e audit-ci. O gitleaks vem do `PATH` ou, se faltar, do [mise](https://mise.jdx.dev), que baixa a versão do `ci.yml`; sem nenhum dos dois, o commit é barrado. O `npm run sast` baixa o Opengrep sozinho.

**Quem chama os hooks** são os hooks globais do repo `workstation`, que rodam `.husky/<nome>` nos repos próprios. Não rode `npx husky` nem ponha `husky` no `prepare`: isso troca os hooks globais pelos do repo e desliga a proteção da `main`. Sem os hooks globais, rode `.husky/pre-commit` e `.husky/pre-push` à mão.

`HUSKY=0` desliga os dois hooks; o CI e o `Dockerfile` já usam.
