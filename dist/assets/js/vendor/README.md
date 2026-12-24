# Código de terceiros

- `qrcode.mjs`: gerador de QR Code (MIT).
- `nostr.mjs` e `nostr-palavras.mjs`: criptografia da rede Nostr e as 12 palavras. A criptografia não é escrita por nós. As palavras usam a lista oficial em português (BIP-39) e o caminho de chave do NIP-06.

Para gerar de novo:

```bash
npm i nostr-tools@2.27.0 @scure/bip39@2.4.0 @scure/bip32@2.4.0 esbuild@0.28.2
printf "export { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent, getEventHash } from 'nostr-tools/pure';\nexport { v2 as nip44 } from 'nostr-tools/nip44';\n" > a.mjs
cat > b.mjs <<'FIM'
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/portuguese.js';
import { HDKey } from '@scure/bip32';
export { wordlist };
export const generateSeedWords = () => generateMnemonic(wordlist);
export const validateWords = (w) => validateMnemonic(w, wordlist);
export const privateKeyFromSeedWords = (w) => HDKey.fromMasterSeed(mnemonicToSeedSync(w)).derive("m/44'/1237'/0'/0/0").privateKey;
FIM
npx esbuild a.mjs --bundle --format=esm --minify --target=es2020 --legal-comments=inline --outfile=nostr.mjs
npx esbuild b.mjs --bundle --format=esm --minify --target=es2020 --legal-comments=inline --outfile=nostr-palavras.mjs
```
