# Deploy no Google Cloud — ControleAlmoxarifado

Este guia assume que você **ainda não tem** o projeto GCP criado. Siga na ordem.

## 0. Pré-requisitos

- Conta Google Cloud com billing ativado
- [`gcloud` CLI](https://cloud.google.com/sdk/docs/install) instalado e autenticado (`gcloud auth login`)

## 1. Criar e configurar o projeto GCP

```bash
# Criar o projeto (escolha um ID único globalmente)
gcloud projects create controlealmoxarifado-prod --name="ControleAlmoxarifado"

# Definir como projeto ativo
gcloud config set project controlealmoxarifado-prod

# Vincular uma conta de billing (substitua pelo seu BILLING_ACCOUNT_ID)
gcloud billing accounts list
gcloud billing projects link controlealmoxarifado-prod --billing-account=BILLING_ACCOUNT_ID

# Habilitar as APIs necessárias
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  vpcaccess.googleapis.com
```

## 2. Criar o repositório Docker (Artifact Registry)

```bash
gcloud artifacts repositories create controlealmoxarifado \
  --repository-format=docker \
  --location=southamerica-east1 \
  --description="Imagens da API ControleAlmoxarifado"
```

## 3. Criar a instância Cloud SQL (PostgreSQL)

```bash
gcloud sql instances create controlealmoxarifado-db \
  --database-version=POSTGRES_16 \
  --tier=db-g1-small \
  --region=southamerica-east1 \
  --storage-size=10GB \
  --storage-auto-increase \
  --backup-start-time=03:00

# Criar o banco de dados
gcloud sql databases create controlealmoxarifado \
  --instance=controlealmoxarifado-db

# Criar a role de aplicacao (mesma que o script prisma/sql/rls.sql espera)
gcloud sql users create app_role \
  --instance=controlealmoxarifado-db \
  --password=SENHA_FORTE_AQUI
```

Guarde o **connection name** da instância (formato `PROJECT_ID:REGION:INSTANCE`):

```bash
gcloud sql instances describe controlealmoxarifado-db --format="value(connectionName)"
```

## 4. Gerar as chaves JWT e subir para o Secret Manager

```bash
openssl genrsa -out /tmp/private.pem 2048
openssl rsa -in /tmp/private.pem -pubout -out /tmp/public.pem

gcloud secrets create JWT_PRIVATE_KEY --data-file=/tmp/private.pem
gcloud secrets create JWT_PUBLIC_KEY --data-file=/tmp/public.pem

# DATABASE_URL usando o socket do Cloud SQL (sem IP publico)
echo -n "postgresql://app_role:SENHA_FORTE_AQUI@localhost/controlealmoxarifado?host=/cloudsql/PROJECT_ID:southamerica-east1:controlealmoxarifado-db&schema=public" \
  | gcloud secrets create DATABASE_URL --data-file=-

# Credenciais do Google OAuth (criadas no Google Cloud Console > APIs & Services > Credentials)
echo -n "SEU_GOOGLE_CLIENT_ID" | gcloud secrets create GOOGLE_CLIENT_ID --data-file=-
echo -n "SEU_GOOGLE_CLIENT_SECRET" | gcloud secrets create GOOGLE_CLIENT_SECRET --data-file=-

# Chave de criptografia do secret TOTP (MFA) em repouso
openssl rand -hex 32 | gcloud secrets create MFA_ENCRYPTION_KEY --data-file=-

# Limpar arquivos temporarios das chaves
rm /tmp/private.pem /tmp/public.pem
```

> Nunca commite chaves reais no repositório. `keys/` e `*.pem` já estão no `.gitignore`.

## 5. Dar permissões à Service Account do Cloud Build

```bash
PROJECT_NUMBER=$(gcloud projects describe controlealmoxarifado-prod --format="value(projectNumber)")
CLOUDBUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"

for ROLE in roles/run.admin roles/iam.serviceAccountUser roles/cloudsql.client roles/secretmanager.secretAccessor roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding controlealmoxarifado-prod \
    --member="serviceAccount:${CLOUDBUILD_SA}" \
    --role="${ROLE}"
done
```

## 6. Aplicar o schema e o RLS pela primeira vez

Antes do primeiro deploy automatizado, rode manualmente uma vez (usando o [Cloud SQL Auth Proxy](https://cloud.google.com/sql/docs/postgres/sql-proxy)):

```bash
# Em um terminal, abra o proxy
./cloud-sql-proxy PROJECT_ID:southamerica-east1:controlealmoxarifado-db

# Em outro terminal, na raiz do projeto:
export DATABASE_URL="postgresql://app_role:SENHA_FORTE_AQUI@localhost:5432/controlealmoxarifado?schema=public"
npx prisma migrate deploy
psql "$DATABASE_URL" -f prisma/sql/rls.sql
npx prisma db seed
```

## 7. Conectar o repositório GitHub ao Cloud Build (gatilho automático)

```bash
gcloud builds triggers create github \
  --repo-name=controlealmoxarifado \
  --repo-owner=rodrigopercy-png \
  --branch-pattern="^main$" \
  --build-config=cloudbuild.yaml \
  --substitutions=_CLOUDSQL_INSTANCE=PROJECT_ID:southamerica-east1:controlealmoxarifado-db
```

Isso exige autorizar o Cloud Build a acessar sua conta GitHub — o comando acima abre um fluxo de autenticação no navegador na primeira vez.

A partir daqui, **todo push na branch `main` builda e publica automaticamente** no Cloud Run.

## 8. Primeiro deploy manual (opcional, para não esperar o gatilho)

```bash
gcloud builds submit --config=cloudbuild.yaml \
  --substitutions=_CLOUDSQL_INSTANCE=PROJECT_ID:southamerica-east1:controlealmoxarifado-db
```

## 9. Cloud Armor (WAF) na frente do Cloud Run

O `cloudbuild.yaml` publica o serviço com `--no-allow-unauthenticated` por padrão — ou seja, **sem Load Balancer + Cloud Armor na frente, o serviço fica inacessível publicamente**, o que é proposital: até você configurar isso, o serviço não deve ficar exposto. Passos resumidos:

1. Criar um **Serverless NEG** apontando para o Cloud Run.
2. Criar um **Load Balancer HTTPS externo** com esse NEG como backend.
3. Criar uma **política Cloud Armor** com as regras pré-configuradas do OWASP (SQLi, XSS, RCE) e anexar ao backend do Load Balancer.
4. Apontar seu domínio (`api.seudominio.com.br`) para o IP do Load Balancer.

Isso fica melhor tratado com você já tendo um domínio definido — retomamos quando chegarmos nessa etapa.

## Variáveis de ambiente esperadas em produção (resumo)

| Variável | Origem |
|---|---|
| `DATABASE_URL` | Secret Manager (via `--set-secrets` no `cloudbuild.yaml`) |
| `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY` | Secret Manager |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Secret Manager |
| `NODE_ENV=production`, `COOKIE_SECURE=true` | `--set-env-vars` no `cloudbuild.yaml` |
| `PORT` | Injetada automaticamente pelo Cloud Run (não configurar manualmente) |
