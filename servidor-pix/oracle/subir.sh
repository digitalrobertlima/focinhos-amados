#!/usr/bin/env bash
# Coloca o site de teste do Focinhos no ar nesta máquina. Pode rodar de novo quando quiser: atualiza e não apaga as chaves.
set -euo pipefail
cd "$(dirname "$0")"
parar() { echo; echo "PAROU: $1"; exit 1; }
command -v docker >/dev/null || parar "não achei o Docker."
# Instala só as duas peças do Docker que faltarem. "--no-upgrade" não atualiza nenhum desses pacotes que já exista.
tem_pecas() { docker compose version >/dev/null 2>&1 && docker buildx version >/dev/null 2>&1; }
if ! tem_pecas; then
  echo "Falta uma peça do Docker. Instalando..."
  sudo apt-get update -qq || true
  if dpkg -s docker-ce-cli >/dev/null 2>&1; then pecas="docker-compose-plugin docker-buildx-plugin"; else pecas="docker-compose-v2 docker-buildx"; fi
  # NEEDRESTART_MODE=l: só lista, não reinicia os outros programas da máquina.
  sudo env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y -q --no-upgrade --no-install-recommends --no-remove $pecas || parar "não consegui instalar a peça do Docker. Mande um print."
  tem_pecas || parar "instalei a peça, mas o Docker não a reconheceu. Mande um print."
fi
docker info >/dev/null 2>&1 || parar "o Docker está desligado, ou este usuário não pode usá-lo. Mande um print."
livre=$(df -Pk / | awk 'NR==2 {print $4}')
[ "$livre" -gt 2000000 ] || parar "pouco espaço no disco. Preciso de 2 GB livres."
if [ -z "$(docker compose ps -q porta 2>/dev/null || true)" ] && ss -Htln | awk '{print $4}' | grep -qE ':(80|443)$'; then
  parar "outro programa já usa a porta 80 ou 443. Não mexi em nada."
fi
if [ ! -f .env ]; then
  ip=$(curl -fsS --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')
  [[ "$ip" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || parar "não descobri o endereço desta máquina."
  (umask 077; sed "s/^ENDERECO=.*/ENDERECO=focinhos.$ip.nip.io/" .env.example > .env)
fi
endereco=$(grep '^ENDERECO=' .env | cut -d= -f2)
echo "Montando. Na primeira vez leva alguns minutos..."
export ENDERECO="$endereco"
docker compose up -d --build || parar "o Docker não conseguiu montar. Mande um print."
echo "Esperando o cadeado (HTTPS)..."
for _ in $(seq 1 20); do
  if curl -fsS --max-time 5 -o /dev/null "https://$endereco/agendar.html" 2>/dev/null; then
    if grep -q '^PIX_LIGADO=sim' .env; then
      lista=$(curl -fsS --max-time 30 -H 'Content-Type: application/json' -d '{"acao":"reservados"}' "https://$endereco/api/pix/loja" 2>/dev/null || true)
      if [[ "$lista" == '{"reservas":'* ]]; then echo; echo "Horários guardados por quem já pagou: $(grep -o '"dia"' <<<"$lista" | wc -l)"
        for _ in 1 2 3 4 5; do reg=$(docker compose logs pix 2>/dev/null | grep -o "Registro próprio: [0-9]* Pix" | tail -1 || true); [ -n "$reg" ] && break; sleep 2; done; echo "${reg:-ATENÇÃO: o registro próprio não respondeu.}"
      else echo; echo "ATENÇÃO: não consegui ler os pagamentos no Mercado Pago. Mande um print."; fi
    fi
    echo; echo "PRONTO! Abra: https://$endereco/agendar.html"; exit 0
  fi
  sleep 3
done
echo; echo "O site subiu, mas o endereço ainda não abre por fora. Provavelmente falta liberar as portas 80 e 443 na Oracle."
echo "Endereço: https://$endereco/agendar.html"
