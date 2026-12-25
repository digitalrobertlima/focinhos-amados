#!/usr/bin/env bash
# Guarda as chaves do Mercado Pago só nesta máquina, uma por vez. O que você colar não aparece na tela.
#   ligar-pix.sh token        guarda o Access Token
#   ligar-pix.sh assinatura   guarda a assinatura secreta do webhook
# Com as duas guardadas, liga o Pix de teste (R$ 1).
set -euo pipefail
cd "$(dirname "$0")"
sair() { echo; echo "PAROU: $1 Nada mudou."; exit 1; }
[ -f .env ] || sair "rode antes o subir.sh."
ler() { grep "^$1=" .env | cut -d= -f2- || true; }
guardar() {
  local novo; novo=$(umask 077; mktemp ./.env.XXXXXX)
  grep -v "^$1=" .env > "$novo" || true
  printf '%s=%s\n' "$1" "$2" >> "$novo"
  mv "$novo" .env
}
pedir() { read -rsp "Cole $1 e aperte Enter (não vai aparecer nada na tela, é assim mesmo): " valor; echo; valor=$(printf '%s' "$valor" | tr -d '[:space:]'); }

case "${1:-}" in
  token)
    pedir "o Access Token"
    [[ "$valor" == TEST-* ]] && sair "essa é a chave de teste. Preciso da de produção, que começa com APP_USR."
    [[ "$valor" =~ ^APP_USR-[A-Za-z0-9_-]{30,}$ ]] || sair "isso não parece o Access Token. Ele é bem comprido e começa com APP_USR."
    # A chave vai pela entrada do curl, para não aparecer na lista de programas da máquina.
    codigo=$(printf 'header = "Authorization: Bearer %s"\n' "$valor" | curl -s --max-time 15 -o /dev/null -w '%{http_code}' -K - https://api.mercadopago.com/users/me || true)
    [ "$codigo" = 200 ] || sair "o Mercado Pago não aceitou essa chave (resposta $codigo)."
    guardar MP_ACCESS_TOKEN "$valor"
    echo "CHAVE CERTA! O Mercado Pago aceitou, e ela ficou guardada só nesta máquina." ;;
  assinatura)
    pedir "a assinatura secreta"
    [[ "$valor" =~ ^[A-Za-z0-9_-]{16,}$ && "$valor" != APP_USR-* ]] || sair "isso não parece a assinatura secreta."
    guardar MP_WEBHOOK_SECRET "$valor"
    echo "Assinatura guardada." ;;
  *) sair "faltou dizer qual chave: token ou assinatura." ;;
esac

if [ -n "$(ler MP_ACCESS_TOKEN)" ] && [ -n "$(ler MP_WEBHOOK_SECRET)" ]; then
  guardar PIX_LIGADO sim
  docker compose up -d
  echo; echo "PIX LIGADO! Valor do teste, em centavos: $(ler ENTRADA_CENTAVOS)"
else
  echo "O Pix continua desligado até a outra chave ser guardada."
fi
