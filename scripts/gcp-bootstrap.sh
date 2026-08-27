#!/bin/bash
# ============================================================
# Cole este bloco inteiro no Cloud Shell (https://shell.cloud.google.com/)
# Ele cria o projeto GCP e ativa as APIs necessarias para o ControleAlmoxarifado.
# ============================================================
set -e

PROJECT_ID="controlealmoxarifado-prod"   # troque se esse ID ja estiver em uso
PROJECT_NAME="ControleAlmoxarifado"
REGION="southamerica-east1"

echo "Criando o projeto ${PROJECT_ID}..."
gcloud projects create "${PROJECT_ID}" --name="${PROJECT_NAME}"

echo "Definindo como projeto ativo..."
gcloud config set project "${PROJECT_ID}"

echo ""
echo "Contas de billing disponiveis na sua conta Google:"
gcloud billing accounts list

echo ""
read -p "Cole aqui o BILLING_ACCOUNT_ID da lista acima: " BILLING_ACCOUNT_ID

echo "Vinculando billing ao projeto..."
gcloud billing projects link "${PROJECT_ID}" --billing-account="${BILLING_ACCOUNT_ID}"

echo "Ativando APIs necessarias (isso pode levar 1-2 minutos)..."
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  vpcaccess.googleapis.com

echo ""
echo "========================================================"
echo "PROJETO CRIADO COM SUCESSO"
echo "Project ID: ${PROJECT_ID}"
echo "========================================================"
echo "Copie o Project ID acima e envie de volta na conversa com o Claude."
