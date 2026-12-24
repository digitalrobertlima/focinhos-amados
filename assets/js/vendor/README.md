# Código de terceiros

- `qrcode.mjs`: gerador de QR Code (MIT).
- `nostr.mjs` e `nostr-palavras.mjs`: criptografia da rede Nostr e as 12 palavras. Nada disso é escrito por nós.

Para gerar de novo:

```bash
npm i nostr-tools@2.27.0 esbuild@0.28.2
printf "export { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent, getEventHash } from 'nostr-tools/pure';\nexport { v2 as nip44 } from 'nostr-tools/nip44';\n" > a.mjs
printf "export { generateSeedWords, privateKeyFromSeedWords, validateWords } from 'nostr-tools/nip06';\n" > b.mjs
npx esbuild a.mjs --bundle --format=esm --minify --target=es2020 --legal-comments=inline --outfile=nostr.mjs
npx esbuild b.mjs --bundle --format=esm --minify --target=es2020 --legal-comments=inline --outfile=nostr-palavras.mjs
```
