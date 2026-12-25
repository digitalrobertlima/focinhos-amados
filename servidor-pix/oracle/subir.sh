#!/usr/bin/env bash
# Coloca o site de teste do Focinhos no ar nesta máquina. Pode rodar de novo quando quiser: atualiza e não apaga as chaves.
set -euo pipefail
cd "$(dirname "$0")"
parar() { echo; echo "PAROU: $1"; exit 1; }
command -v docker >/dev/null || parar "não achei o Docker."
docker compose version >/dev/null 2>&1 || parar "falta o 'docker compose' nesta máquina."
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
    echo; echo "PRONTO! Abra: https://$endereco/agendar.html"; exit 0
  fi
  sleep 3
done
echo; echo "O site subiu, mas o endereço ainda não abre por fora. Provavelmente falta liberar as portas 80 e 443 na Oracle."
echo "Endereço: https://$endereco/agendar.html"
