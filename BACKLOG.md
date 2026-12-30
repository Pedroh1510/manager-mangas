# Backlog

Itens levantados no pente fino de 2026-12-30. Mais urgente primeiro.

## Melhorias

### Log de erro para duplicata esperada
- **Onde:** `src/infra/database.js` (`query` faz `logger.error` de todo erro) e `src/repository/chapters.js` (`insertChapter` trata `duplicate key`).
- **Causa:** a regra "primeira fonte a responder" depende do `UNIQUE(idManga, volume)`; o conflito é esperado e tratado, mas o log sai como `error` antes do tratamento.
- **Tamanho:** ~143 `error` por semana (`chapters_uniq_idManga_volume`).
- **Efeito:** ruído que esconde erros reais e pode disparar alerta.
- **Correção:** não logar a violação de unicidade em `insertChapter` (ex.: `ON CONFLICT DO NOTHING`, ou deixar o log para quem chama).

### Uma conexão nova por consulta
- **Onde:** `src/infra/database.js` abre um `pg.Client` e o fecha a cada `query`.
- **Efeito:** cada consulta paga conexão e TLS; sob carga, pode esgotar conexões.
- **Correção:** usar `pg.Pool`.

## Dependências
- PRs do Dependabot abertos: #62 (`cron-parser`, `bullmq`, corrige alertas médios de `cron-parser`/`semver`), #59, #58, #57, #53, #52 (node 26), #51.
- Alertas de `domutils`: ignorados até 2027-01-22.

## Falsos positivos (registrado para não reabrir)
- CodeQL `js/unvalidated-dynamic-method-call` em `src/service/manga.js:108`: o id do conector é conferido no registro (`registry.hasConnector`) antes.
