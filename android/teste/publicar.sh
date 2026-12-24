#!/usr/bin/env bash
# publicar.sh ETIQUETA APK — põe o APK e a ficha dele (versão e SHA-256) na página de versões do GitHub
set -euo pipefail
F=$(mktemp -d); cp "$2" "$F/agenda.apk"
A=$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)aapt2
I=$("$A" dump badging "$F/agenda.apk" | head -1)
C=$(sed -E "s/.*versionCode='([0-9]+)'.*/\1/" <<<"$I"); V=$(sed -E "s/.*versionName='([^']+)'.*/\1/" <<<"$I")
printf '{"codigo":%s,"versao":"%s","sha256":"%s"}\n' "$C" "$V" "$(sha256sum "$F/agenda.apk" | cut -d' ' -f1)" > "$F/versao.json"; cat "$F/versao.json"
T=$([ "$1" = app-teste ] && echo "Agenda TESTE (Android)" || echo "Uso interno: teste de atualização")
gh release view "$1" >/dev/null 2>&1 || gh release create "$1" --prerelease --target "$GITHUB_SHA" --title "$T" --notes "Versão de teste. Não é o aplicativo oficial."
gh release upload "$1" "$F/agenda.apk" "$F/versao.json" --clobber
