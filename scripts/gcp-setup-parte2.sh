#!/bin/bash
# ============================================================
# PARTE 2 - Cole este bloco no Cloud Shell, dentro da pasta controlealmoxarifado
# (o mesmo terminal onde voce rodou o gcp-bootstrap.sh)
# ============================================================
set -e

PROJECT_ID="laudo-penetrante"
REGION="southamerica-east1"
DB_INSTANCE="controlealmoxarifado-db"
DB_NAME="controlealmoxarifado"

gcloud config set project "${PROJECT_ID}"

echo "1/6 - Confirmando que todas as APIs estao ativas..."
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  vpcaccess.googleapis.com

echo "2/6 - Criando repositorio Docker no Artifact Registry..."
gcloud artifacts repositories create controlealmoxarifado \
  --repository-format=docker \
  --location="${REGION}" \
  --description="Imagens da API ControleAlmoxarifado" \
  || echo "(repositorio ja existe, seguindo em frente)"

echo "3/6 - Criando instancia Cloud SQL (isso demora de 5 a 10 minutos, aguarde)..."
gcloud sql instances create "${DB_INSTANCE}" \
  --database-version=POSTGRES_16 \
  --tier=db-g1-small \
  --region="${REGION}" \
  --storage-size=10GB \
  --storage-auto-increase \
  --backup-start-time=03:00 \
  || echo "(instancia ja existe, seguindo em frente)"

echo "4/6 - Criando banco de dados e usuario de aplicacao..."
gcloud sql databases create "${DB_NAME}" --instance="${DB_INSTANCE}" || true

DB_PASSWORD=$(openssl rand -base64 24)
gcloud sql users create app_role --instance="${DB_INSTANCE}" --password="${DB_PASSWORD}" \
  || gcloud sql users set-password app_role --instance="${DB_INSTANCE}" --password="${DB_PASSWORD}"

CONNECTION_NAME=$(gcloud sql instances describe "${DB_INSTANCE}" --format="value(connectionName)")

echo "5/6 - Gerando chaves JWT e subindo os secrets..."
openssl genrsa -out /tmp/private.pem 2048
openssl rsa -in /tmp/private.pem -pubout -out /tmp/public.pem

gcloud secrets create JWT_PRIVATE_KEY --data-file=/tmp/private.pem 2>/dev/null || \
  gcloud secrets versions add JWT_PRIVATE_KEY --data-file=/tmp/private.pem
gcloud secrets create JWT_PUBLIC_KEY --data-file=/tmp/public.pem 2>/dev/null || \
  gcloud secrets versions add JWT_PUBLIC_KEY --data-file=/tmp/public.pem

DATABASE_URL="postgresql://app_role:${DB_PASSWORD}@localhost/${DB_NAME}?host=/cloudsql/${CONNECTION_NAME}&schema=public"
echo -n "${DATABASE_URL}" | (gcloud secrets create DATABASE_URL --data-file=- 2>/dev/null || \
  gcloud secrets versions add DATABASE_URL --data-file=-)

openssl rand -hex 32 | (gcloud secrets create MFA_ENCRYPTION_KEY --data-file=- 2>/dev/null || \
  gcloud secrets versions add MFA_ENCRYPTION_KEY --data-file=-)

rm /tmp/private.pem /tmp/public.pem

echo "6/6 - Dando permissao a Service Account do Cloud Build..."
PROJECT_NUMBER=$(gcloud projects describe "${PROJECT_ID}" --format="value(projectNumber)")
CLOUDBUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"

for ROLE in roles/run.admin roles/iam.serviceAccountUser roles/cloudsql.client roles/secretmanager.secretAccessor roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${CLOUDBUILD_SA}" \
    --role="${ROLE}" \
    --condition=None \
    --quiet
done

echo ""
echo "========================================================"
echo "CONFIGURACAO CONCLUIDA"
echo "Project ID:       ${PROJECT_ID}"
echo "Connection Name:  ${CONNECTION_NAME}"
echo "========================================================"
echo ""
echo "IMPORTANTE: copie a linha CONNECTION_NAME acima e envie de volta na conversa."
echo "Ainda faltam: credenciais do Google OAuth (Client ID/Secret) e o gatilho do Cloud Build."
