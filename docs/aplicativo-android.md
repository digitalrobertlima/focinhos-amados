# Aplicativo Android da agenda (versão de teste)

**Baixar:** https://github.com/digitalrobertlima/focinhos-amados/releases/download/app-teste/agenda.apk

- As telas são as mesmas de `agenda.html`, guardadas dentro do aplicativo. Funciona com o site fora do ar.
- **Aviso de pedido novo sem Google e sem ntfy:** um serviço fica ligado aos servidores Nostr. Ele só conhece o código público: sabe que chegou um pedido, mas não consegue abri-lo. As 12 palavras não passam para a parte nativa.
- **Atualiza sozinho:** procura versão nova a cada 12 horas, confere o SHA-256, o nome e a assinatura, e instala quando a agenda não está na tela. O Android pode perguntar na primeira vez.
- **Cópia no Google Drive:** abre a tela de guardar arquivo do Android.

## Como instalar

1. No celular, abra o endereço acima e baixe.
2. Abra o arquivo. O Android pede para permitir instalar desta fonte. Em Samsung, o "Bloqueador automático" pode impedir: desligue em Configurações → Segurança.
3. Abra a agenda, digite as 12 palavras ou crie uma agenda nova.
4. Em "Avisos no celular", toque em **Deixar os avisos sempre ligados** e aceite. Depois, em **Testar o aviso**.
5. Permita que o aplicativo instale as próprias atualizações quando ele pedir.

## Como é montado e testado

Um envio para a branch `app-android` monta o APK no GitHub, testa num Android 14 virtual com os servidores de verdade (`android/teste/ponta-a-ponta.mjs`) e só publica se tudo passar: pedido com o aplicativo fechado, em sono profundo, depois de reiniciar, cópia e duas atualizações.

**Ainda não testado:** celular de verdade. Alguns fabricantes encerram aplicativos em segundo plano para poupar bateria.

A chave `android/chave-de-teste.jks` é pública de propósito e só assina o teste. **O aplicativo oficial precisa de outra chave**, guardada nos segredos do GitHub: quem tem a chave consegue assinar uma atualização.
