# Agenda da loja: independente, sem conta em lugar nenhum (desligada)

Proposta de transição. Enquanto `agendaLoja.ativo` for `false` no `config.json`, o agendamento funciona como hoje e não faz nenhum pedido a mais.

## O fluxo

**Site → nossa agenda (aplicativo da dona) → Bem Prático.**

1. O cliente responde às perguntas de sempre. No fim, escolhe **pagar a entrada no Pix** (tem prioridade) ou **pedir sem entrada**.
2. O pedido é criptografado no celular dele e vai para quatro servidores da rede Nostr. Só a loja abre.
3. De manhã, a dona abre `agenda.html` e vê "Falta passar para o Bem Prático". Combina pelo **WhatsApp**, usa **Mudar horário** se precisar, **copia a ficha**, marca no Bem Prático e toca em **Já passei**.
4. O horário confirmado some do site.

O lançamento no Bem Prático é manual de propósito: é ali que a loja confere os detalhes, como a foto do pet (sem foto = primeira vez). Ele ainda não tem API; segundo o Robert, uma versão futura terá.

**Vagas:** até 3 cães por horário, ou 2 quando há tosa, no máximo 1 tosa. Pedido sem confirmação não segura vaga. Um horário proposto pela dona segura.

**Entrada:** o cliente lê, antes do botão, que o valor é só a entrada, descontada do valor final, que é fechado no fim do serviço. O Pix cai direto na conta da loja. **A dona confere no aplicativo do banco** e marca **Sinal: Pagou**, com o valor. O botão existe em todo agendamento e vale também para dinheiro ou Mercado Pago. Comprovante enviado pelo cliente não vale como prova.

## As 12 palavras

- São a chave da agenda, no mesmo padrão das carteiras (BIP-39), com a lista oficial **em português**, sem acento. Palavras em inglês não são aceitas. Muitos outros aplicativos só aceitam a lista em inglês; aqui não faz falta, porque elas só abrem esta agenda. São **novas**: nunca use as de uma carteira de Bitcoin.
- Ficam no papel, em dois lugares. No celular, ficam trancadas por um PIN.
- Celular perdido: em outro aparelho, digite as 12 palavras e a agenda volta.
- Palavras perdidas **e** celular perdido: ninguém recupera.
- Palavras vazadas: quem as tiver lê a agenda, inclusive os pedidos antigos. É preciso criar outra e trocar o código público no site.

## Se alguma coisa cair

| Caiu | O que acontece |
|---|---|
| WhatsApp | Os pedidos continuam chegando. A dona toca em Mais → **Ligar** e fala com o cliente |
| Até dois dos quatro servidores | Nada muda. Quando voltam vazios, o aplicativo devolve os dados |
| Todos os servidores | O site volta ao caminho de hoje, pelo WhatsApp. O aplicativo funciona e envia depois |
| Internet da loja, ou o próprio site | O aplicativo abre do celular, com a última agenda |
| Bem Prático | Tudo o que passou pelo aplicativo está na tela, no mesmo desenho |
| Conta do Google | Nada. Ela só guarda uma cópia a mais |
| Banco | Sem Pix. O cliente pede sem entrada |

## Cópia no Google Drive

Uma camada a mais, além do celular e dos servidores. Não precisa registrar nada no Google: usa a conta que já está no aparelho.

- **Guardar:** "Cópia no Google" → **Guardar cópia no Google** → escolher **Drive** → **Salvar**. O aplicativo lembra depois de 7 dias. Não é automático.
- **O que vai:** um arquivo `.txt` trancado, com a agenda toda. O Google não consegue ler. As 12 palavras **não** vão junto. Elas nunca devem ir ao Google abertas (nota, foto, print ou documento).
- **Trazer de volta:** no celular novo, digitar as 12 palavras, criar o PIN e, em "Cópia no Google", escolher o arquivo mais novo. Vale a mudança mais nova de cada horário, então uma cópia antiga não desfaz nada.
- Sem as 12 palavras, a cópia não abre.

### As 12 palavras num arquivo trancado

Pedido do Robert (25/12/2026): guardar as palavras no Drive sem o Google conseguir ler.

- **Guardar:** "Cópia no Google" → **Guardar as 12 palavras trancadas**. Pede uma senha de 14 letras ou mais (o botão sugere 6 palavras sorteadas) e o PIN. O celular confere que o arquivo abre antes de entregar.
- **Como é trancado:** AES-256-GCM, com a chave tirada da senha por PBKDF2-SHA-256 (2 milhões de voltas, sal sorteado). A senha não é guardada nem enviada. O PIN não serve: quem tivesse o arquivo testaria todos em pouco tempo.
- **Abrir:** no celular novo, "Usar a cópia trancada das palavras", escolher o arquivo e digitar a senha. Depois, criar o PIN.
- **Cuidado:** arquivo e senha juntos abrem a agenda. A senha fica no papel, nunca no Google, no gerenciador de senhas do Google nem em mensagem. Esqueceu a senha, o arquivo não abre. O papel das 12 palavras continua sendo a cópia principal.
- O aplicativo sabe que entregou o arquivo ao Drive, mas não que o envio terminou. Confira no Drive.

## Verificação de ponta a ponta: do que ainda dependemos

Feita em 24/12/2026, olhando o código e os endereços que o site usa.

| Peça | Depende de | Situação |
|---|---|---|
| Pedidos e agenda | Quatro servidores públicos, de quatro donos | **Independente.** Troca-se qualquer um. Testados de verdade em 24/12/2026 |
| Cópia da agenda | Celular da dona, servidores e papel | **Independente** |
| Pix | Banco e Banco Central | Não tem como evitar. Sem intermediário e sem taxa de gateway |
| Aviso de pedido novo | ntfy, sem conta | Um servidor só, trocável. Se cair, os pedidos chegam do mesmo jeito |
| Endereço do CEP (Táxi Dog) | ViaCEP | Se cair, o cliente digita o endereço |
| **Site no ar** | **DigitalOcean e GitHub** | A DigitalOcean atende o endereço oficial. Já existe uma cópia no GitHub Pages (`digitalrobertlima.github.io/focinhos-amados`), mas os dois publicam a partir do GitHub |
| **Endereço focinhosamados.com.br** | **Registro do domínio** | **Ponto único.** Conferir de quem é a conta e quando vence |
| **Rastreadores nas páginas públicas** | **Meta e Google** | **Conflito com a privacidade:** rodam também na página do agendamento e, tecnicamente, conseguem ler o que se digita ali |
| Conversa e vídeo do pet | WhatsApp | Sem substituto no site |
| Bem Prático | Empresa do sistema | Só o lançamento manual. A agenda não depende dele |

### O que falta fazer, por ordem de importância

1. **Testar com os servidores reais**, no celular da dona: "Ajustes e segurança" → "Testar os servidores".
2. **Tirar os rastreadores da página do agendamento** antes de ligar. Os anúncios perdem parte da medição.
3. **Atualizar a privacidade** em `sobre.html`: hoje ela diz que os dados só saem do celular pelo WhatsApp.
4. **Plano para a hospedagem cair:** a cópia do GitHub Pages já existe; falta ensaiar a troca do domínio para ela. Enquanto o Pages mostra a versão de teste, essa cópia não vale como reserva.
5. **Aplicativo em endereço separado** (por exemplo, `agenda.focinhosamados.com.br`), isolado dos rastreadores do site.
6. **Resposta ao cliente no próprio site** ("confirmado", "mudou para 15h"), para não precisar do WhatsApp nem nisso.
7. **Servidor próprio da rede**, como sexta cópia. Exige abrir uma porta na internet, o contrário da regra da Fortaleza Digital, então é uma decisão à parte.

## Limites que convém conhecer

- Os servidores públicos são gratuitos e não prometem guardar para sempre. Por isso são vários, e o celular é a cópia principal.
- O que foi enviado fica criptografado, mas não dá para garantir que seja apagado.
- Dois clientes podem pedir a mesma vaga quase juntos. A dona decide.
- Alguém mal-intencionado pode mandar pedidos falsos. Eles aparecem como "A confirmar" e não ocupam vaga.
- O que for marcado direto no Bem Prático continua livre no site: por telefone ou WhatsApp, marque primeiro no aplicativo.

## Branches e versão de teste

| Branch | Para que serve |
|---|---|
| `v0.4.x` | **Site oficial.** Tudo o que entra aqui vai ao ar sozinho pela DigitalOcean |
| `proposta-pix-sinal` | Onde a proposta é desenvolvida. Não publica nada |
| `teste` | A proposta com faixa "Versão de teste", sem rastreadores e com `[TESTE]` nas mensagens da loja. Para o GitHub Pages |

A `teste` é gerada a partir da proposta com `node tools/versao-teste.js`. **Nunca publique a `teste` no site oficial.**

Para ver no ar: GitHub → Settings → Pages → Branch → `teste` → Save. Depois do teste, volte para `v0.4.x`.

**Quando a versão for aprovada:** criar a `v0.5.x` a partir da proposta e, na DigitalOcean, trocar a branch do aplicativo de `v0.4.x` para `v0.5.x`. A `v0.4.x` fica intacta: se algo der errado, basta voltar a branch.

As 12 palavras criadas no teste são descartáveis. A agenda oficial fica em outro endereço e terá as próprias palavras.

## Como ligar

**1. No celular da dona**, abra `focinhosamados.com.br/agenda.html`, toque em **Criar a agenda da loja**, anote as 12 palavras e crie o PIN. Adicione a página à tela inicial.

**2.** Em **Ajustes e segurança**, toque em **Testar os servidores**. Precisa de pelo menos três com ✓. Cada ✗ mostra o motivo. As reservas (`agendaLoja.reservas`) só entram no teste: servem para escolher substitutos. Para trocar: `node tools/agenda-loja.js servidores wss://... wss://... wss://...`

**3.** Copie o **código público** e ligue no site:

```bash
node tools/agenda-loja.js ligar CODIGO-PUBLICO
node tools/agenda-loja.js pix celular "31 99999-9999" "NOME DE QUEM RECEBE" 35
```

O segundo comando é opcional. Sem ele, só há pedidos, sem entrada.

**4. Avisos:** instale o **ntfy** pela loja F-Droid e assine o endereço que o comando mostrou. O aviso diz só "Pedido novo no site".

**5.** Publique (`npm run set:version`, `npm run build:dist`) e teste: faça um pedido, pague um Pix de verdade e confira o nome de quem recebe antes de confirmar.

**Desligar:** `node tools/agenda-loja.js desligar` e publicar. A agenda da dona continua funcionando.

## Testes

`npm run test:agenda` cobre regras, criptografia, Pix, servidores e telas, com servidores de teste neste computador. **Nenhum servidor público foi testado e nenhum Pix real foi feito.**

## Diário das decisões (24/12/2026)

1. Entrada por Pix com Mercado Pago e serviço na Cloudflare. Descartado: o Robert não quer conta em lugar nenhum.
2. Google Agenda como espelho. Descartado: virava ponto único de falha.
3. Agenda própria, com aplicativo para a dona, e o Bem Prático como cópia.
4. Rede Nostr no lugar do serviço central. As 12 palavras combinam com o que a dona já usa.
5. As 12 palavras passaram do inglês para o português: só a dona usa, e fica mais fácil anotar e digitar.
6. Telefone fixo retirado do site.
7. Google volta só como cofre de uma cópia trancada, nunca como peça de que a agenda dependa.
8. Tudo começa na versão de teste. Aprovada, vira a versão 0.5, na branch `v0.5.x`, e a `v0.4.x` fica de reserva.
9. Primeiro teste com servidores reais: 1 de 5 passou, mas o teste tinha um defeito (pedido com data de 2020, já vencido). Corrigido e repetido: 4 de 11 passaram (`relay.primal.net`, `nos.lol`, `nostr.data.haus`, `nostr.mom`) e viraram os oficiais. `nos.lol` e `nostr.mom` são do mesmo dono: contam como um só ponto de falha. Damus e Snort aceitavam o pedido e não devolviam; o aplicativo passou a se identificar antes de ler, o Snort passou a funcionar e entrou no lugar do `nostr.mom`. Assim são quatro donos diferentes. `relay.nos.social` não aceita o tipo de documento da agenda.
10. No teste de 25/12/2026, em celular real, o Snort voltou a não entregar o pedido e o Damus não conectou. Os outros 6 passaram. O `offchain.pub` entrou no lugar do Snort, e não o `nostr.mom`, que é do mesmo dono do `nos.lol`.
11. Vagas: 3 cães por horário, 2 com tosa. Num dia real havia até 3 clientes começando na mesma hora.
