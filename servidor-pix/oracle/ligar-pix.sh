#!/usr/bin/env bash
# Guarda as chaves do Mercado Pago só nesta máquina e liga o Pix de teste (R$ 1). O que você colar não aparece na tela.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Rode antes: bash subir.sh"; exit 1; }
read -rsp "Cole o Access Token e aperte Enter: " token; echo
read -rsp "Cole a assinatura secreta do webhook e aperte Enter: " segredo; echo
[[ "$token" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "Esse Access Token não parece certo. Nada mudou."; exit 1; }
[[ "$segredo" =~ ^[A-Za-z0-9_-]{16,}$ ]] || { echo "Essa assinatura não parece certa. Nada mudou."; exit 1; }
novo=$(umask 077; mktemp ./.env.XXXXXX)
grep -vE '^(PIX_LIGADO|MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET)=' .env > "$novo"
printf 'PIX_LIGADO=sim\nMP_ACCESS_TOKEN=%s\nMP_WEBHOOK_SECRET=%s\n' "$token" "$segredo" >> "$novo"
mv "$novo" .env
docker compose up -d
echo "Pix ligado. Valor do teste, em centavos: $(grep '^ENTRADA_CENTAVOS=' .env | cut -d= -f2)"
