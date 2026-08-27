# ControleAlmoxarifado

Sistema SaaS Multi-Tenant (B2B) de controle de estoque para peças automotivas de linha pesada, com cadastro assistido por **OCR** (foto) e **código de barras**.

## Stack

- Node.js + TypeScript + NestJS
- PostgreSQL + Prisma ORM
- Isolamento multi-tenant: **Row-Level Security (RLS)** no Postgres + Middleware de contexto no backend
- Autenticação: Google OAuth 2.0 → JWT (RS256) em cookies `HttpOnly` + `Secure` + `SameSite=Strict`
- MFA (TOTP) obrigatório para ações de privilégio elevado
- Rate limiting via `@nestjs/throttler`

## Arquitetura de segurança (resumo)

1. **Sessão**: o `id_token` do Google é validado no backend e trocado por um JWT próprio (RS256), nunca exposto a JavaScript no navegador (cookie `HttpOnly`).
2. **Isolamento de Tenant**: o `tenant_id` usado em toda query vem **exclusivamente do JWT**, nunca de parâmetros de URL/body. Além disso, toda tabela com dado de negócio do tenant tem uma *policy* de RLS no Postgres (`prisma/sql/rls.sql`) que filtra as linhas mesmo que o filtro no código falhe — defesa em profundidade.
3. **RBAC**: três papéis (`SUPER_ADMIN`, `TENANT_ADMIN`, `USUARIO_PADRAO`) controlados via `@Roles()` + `RolesGuard`.
4. **Auditoria**: tabela `audit_logs` é *append-only* (sem `UPDATE`/`DELETE` liberado para a role de aplicação).
5. **Estoque como ledger**: `pecas.quantidade_atual` nunca é editado diretamente — toda alteração nasce em `movimentacoes_estoque` (imutável) dentro da mesma transação.

Ver documentação completa de arquitetura no histórico de planejamento do projeto.

## Deploy

Este projeto será publicado no **Google Cloud** (Cloud Run + Cloud SQL for PostgreSQL). Ver guia completo passo a passo em [`README-DEPLOY.md`](./README-DEPLOY.md). Arquivos já prontos:
- `Dockerfile` — build multi-stage, imagem final enxuta e roda como usuário não-root
- `cloudbuild.yaml` — pipeline de CI/CD (build → push no Artifact Registry → migrations → deploy no Cloud Run)

## Como rodar localmente

```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis de ambiente
cp .env.example .env
# edite .env com suas credenciais (Google OAuth, banco de dados)

# 3. Gerar par de chaves RSA para assinatura do JWT
mkdir -p keys
openssl genrsa -out keys/private.pem 2048
openssl rsa -in keys/private.pem -pubout -out keys/public.pem

# 4. Rodar migrations do Prisma (gera a migration real a partir do schema.prisma
#    contra o seu banco - este repositorio nao inclui migrations pre-geradas
#    porque elas precisam ser criadas contra uma instancia real do Postgres)
npx prisma migrate dev --name init

# 5. Aplicar as policies de RLS (fora do fluxo do Prisma)
psql "$DATABASE_URL" -f prisma/sql/rls.sql

# 6. Subir a API em modo desenvolvimento
npm run start:dev
```

## Estrutura de pastas

```
src/
├── auth/                 # Login Google OAuth, emissão/validação de JWT
├── tenants/               # CRUD de empresas clientes (Super Admin)
├── users/                 # Gestão de usuários dentro do tenant
├── roles/                 # Papéis e permissões (RBAC)
├── pecas/                  # Cadastro de peças + ajuste de estoque (ledger)
├── catalogo-global/        # Lookup por código de barras / fuzzy match OCR
├── movimentacoes/          # Histórico de movimentações (somente leitura)
├── alertas/                # Alertas de estoque mínimo
├── audit/                  # Logs de auditoria imutáveis (LGPD)
├── lgpd/                    # Versionamento de termos + registro de consentimento
└── common/
    ├── guards/              # JwtAuthGuard, RolesGuard, MfaGuard
    ├── middleware/           # TenantContextMiddleware
    ├── decorators/           # @Roles()
    └── prisma/                # PrismaService (com withTenantContext)

prisma/
├── schema.prisma          # Modelo de dados completo
└── sql/rls.sql             # Policies de Row-Level Security
```

## Status do projeto (MVP em construção)

- [x] Estrutura base NestJS + Prisma
- [x] Schema de dados completo (tenants, peças, catálogo global, auditoria, LGPD)
- [x] Policies de RLS
- [x] Fluxo de autenticação Google OAuth → JWT → cookies blindados
- [x] Middleware de isolamento de tenant + Guards de RBAC/MFA
- [x] Cadastro e ajuste de estoque com padrão de ledger
- [x] Tabela `session_tokens` com hash (bcrypt) do refresh token, rotação (rotation-on-use) e revogação (`/auth/refresh`, `/auth/logout`, `/auth/logout-all`)
- [x] Arquivos de deploy para Google Cloud (Dockerfile, cloudbuild.yaml, guia passo a passo)
- [x] MFA (TOTP) completo: setup, confirmação e verificação step-up (`/auth/mfa/setup`, `/auth/mfa/confirm-setup`, `/auth/mfa/challenge`), secret criptografado em repouso (AES-256-GCM)
- [x] Health check (`/health/live`, `/health/ready`) para o Cloud Run
- [x] CI no GitHub Actions (lint, build, testes unitários e E2E de isolamento de tenant a cada push/PR)
- [x] LGPD: versionamento de termos, registro de consentimento (append-only) e `ConsentGuard` global que bloqueia acesso à API até o usuário aceitar a versão vigente
- [ ] Projeto GCP criado e configurado (Cloud SQL, Artifact Registry, Secret Manager — ver `README-DEPLOY.md`)
- [ ] Cloud Armor (WAF) + Load Balancer na frente do Cloud Run
- [ ] Integração real de OCR (Google Vision / Textract / Tesseract — decisão pendente)
- [ ] Fila assíncrona (BullMQ + Redis) para envio de e-mails de alerta
- [ ] Testes automatizados de isolamento de tenant (E2E)
- [ ] Frontend
