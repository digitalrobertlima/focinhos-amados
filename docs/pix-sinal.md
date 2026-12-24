# Agenda da loja e entrada por Pix (desligado)

Proposta de transição: tudo pronto, com o interruptor desligado. Enquanto `payments.sinalOnline.ativo` for `false` no `config.json`, o agendamento funciona como antes e não faz nenhum pedido a mais.

## Como fica quando ligar

1. O cliente responde às perguntas de sempre e confere tudo.
2. Aparece a pergunta: **"Quer prioridade nesse horário?"** Nos dois casos, a ficha completa cai sozinha na agenda da loja, sem depender do WhatsApp.
   - **Pagar entrada no Pix:** paga o sinal, a tela confirma o pagamento sozinha e o cliente ganha prioridade no horário.
   - **Pedir sem entrada:** o pedido chega marcado como `A CONFIRMAR` e só ocupa a vaga quando a dona passa para o Bem Prático. Quem paga tem prioridade.
3. O WhatsApp vira opcional, para mandar o vídeo e tirar dúvidas. A tela mostra também o telefone fixo.

Se o serviço estiver fora do ar, o site volta sozinho ao caminho de hoje, pelo WhatsApp.

**Dá para ligar em duas etapas.** Com valor 0, só os pedidos na agenda funcionam, sem Pix. Depois é só ligar de novo com o valor da entrada.

**Por que sinal, e não o preço:** o valor do banho depende do porte e do pelo, e só sai depois do vídeo. O sinal é fixo e é descontado do valor final.

**Na tela, o cliente sempre lê "entrada".** Antes de pagar, um aviso em destaque diz que aquele não é o preço do serviço, que o valor final é fechado no fim e que hidratação ou corte específico podem mudá-lo. O mesmo aviso aparece ao confirmar o pagamento e vai na mensagem do WhatsApp.

## Decisões de projeto

| Decisão | Motivo |
|---|---|
| Serviço na Cloudflare, sem máquina ligada 24 horas | A chave do Mercado Pago não pode ficar no site, onde qualquer um copia |
| Um interruptor só, no `config.json` | O serviço lê o mesmo arquivo: desligou no site, desligou a cobrança |
| Vaga ocupada no momento em que o Pix é gerado, por 40 minutos | Duas pessoas não pagam pela mesma vaga |
| Três formas de confirmar: tela, aviso e conferência a cada 5 minutos | O cliente pode fechar a tela depois de pagar |
| A agenda é nossa; o Google só recebe uma cópia | Se o Google cair, nada para |
| Fichas apagadas 180 dias depois da data | Guarda só o que a loja ainda usa |

## Resolver antes de ligar

- [ ] **Serviço sem conta nova.** Em 24/12/2026 o Robert decidiu não criar conta em lugar nenhum. O serviço em `pix-sinal/` foi feito para a Cloudflare e precisa ser trocado (em estudo: rede Nostr, Pix direto na chave da loja e avisos pelo ntfy). As telas continuam valendo.
- [ ] **Vagas por horário.** O site aceita 2 pets por horário. Num dia real no Bem Prático havia até 3 clientes começando na mesma hora, e atendimentos a partir das 12h. Conferir a regra com a dona.

- [ ] **Dia a dia com a dona.** Tudo o que for marcado por telefone ou WhatsApp precisa entrar **primeiro no aplicativo**, em "Marcar um horário". O que entrar direto no Bem Prático continua aparecendo livre no site.
- [ ] **Valor da entrada.** Deixado em R$ 35, o meio da faixa de R$ 30 a R$ 40 que o Robert imaginou. Falta comparar com o preço do banho mais barato, para a entrada nunca passar do valor final.
- [ ] **Aviso de pedido novo.** O aplicativo mostra os pedidos quando é aberto, mas ainda não manda notificação.
- [ ] **Texto de privacidade.** Antes de ligar, incluir em `sobre.html` que a ficha fica guardada no serviço da loja por até 180 dias.
- [ ] **Telefone fixo.** A tela mostra o +55 31 3322-3070. Confirmar que o banho e tosa atende nele.
- [ ] **Extras combinados antes.** O aviso promete que a loja fala com o cliente antes de fazer qualquer extra. Confirme com a dona que é assim no dia a dia.
- [ ] **Regra de falta e desistência.** O texto atual só diz: "Se a gente não puder te atender, devolvemos a entrada". Defina o que acontece quando o cliente desiste ou falta.
- [ ] **Conta que recebe.** De quem é a conta do Mercado Pago.

## O fluxo

**Site → nossa agenda (aplicativo da dona) → Bem Prático.**

1. O cliente marca pelo site. O pedido entra na nossa agenda.
2. De manhã, a dona abre o aplicativo e vê "Falta passar para o Bem Prático".
3. Ela combina o que precisar pelo **WhatsApp**, toca em **Copiar ficha**, marca no Bem Prático e toca em **Já passei**. Isso também confirma o horário e tira a vaga do site.

O lançamento no Bem Prático é manual de propósito: é ali que a loja confere os detalhes, como a foto do pet (sem foto = primeira vez). Ele ainda não tem API de agendamento; segundo o Robert, uma versão futura terá. Quando existir, o passo 3 pode virar automático.

A tela do cliente promete **prioridade**, e não horário garantido, porque alguém ainda pode marcar direto no Bem Prático. Com todos usando o aplicativo primeiro, dá para trocar o texto para "horário reservado".

## O aplicativo da dona

Endereço: `focinhosamados.com.br/agenda.html`. Fica na tela inicial do celular como um aplicativo.

- **Falta passar para o Bem Prático:** o que é novo, com **WhatsApp**, **Mudar horário**, **Copiar ficha** e **Já passei**.
- **WhatsApp:** abre a conversa com aquele cliente, com a mensagem já começada (nome, pet, dia e hora).
- **Mudar horário:** qualquer dia e hora. A nova vaga fica segura enquanto o cliente responde, e o aplicativo oferece o aviso pronto no WhatsApp. O item volta para "Falta passar", porque o Bem Prático precisa ser atualizado.
- **Por dia:** todos os agendamentos, no mesmo desenho da agenda do Bem Prático: início e fim, tutor (pet) e ícones de banho e táxi. Tocar na linha abre as ações. Em **Mais**: a ficha, ligar e cancelar.
- **Marcar um horário:** para quem liga ou chama no WhatsApp. Some do site na hora.
- **Fechar um horário ou o dia:** ninguém marca naquele período.

Para entrar, usa-se o **código da loja**, que fica guardado só naquele celular. Quem tem o código vê os dados dos clientes. Se o celular for perdido, troque a `LOJA_CHAVE`: o código antigo para de funcionar.

## Se alguma coisa cair

| Caiu | O que acontece |
|---|---|
| WhatsApp | Nada para. Os pedidos continuam entrando na agenda |
| Google | Nada para. A cópia é atualizada quando ele volta |
| Mercado Pago | O cliente pode pedir sem entrada |
| Nosso serviço (Cloudflare) | O site volta ao caminho de hoje, pelo WhatsApp. O aplicativo abre com a última cópia guardada no celular |

**Próxima camada, em estudo:** mandar uma cópia criptografada da agenda para vários servidores independentes (rede Nostr), para não depender só da Cloudflare.

## Como ligar

Precisa de uma conta gratuita na Cloudflare. O Mercado Pago só é necessário para a entrada por Pix, e o Google só para a cópia.

**1. Crie o banco e as tabelas**

```bash
cd pix-sinal
npx wrangler login
npx wrangler d1 create focinhos-pix
```

Copie o `database_id` mostrado para o `wrangler.toml` e preencha `PAGADOR_EMAIL`. Depois:

```bash
npx wrangler d1 execute focinhos-pix --remote --file=schema.sql
```

**2. Guarde os segredos e publique**

```bash
openssl rand -hex 24
npx wrangler secret put LOJA_CHAVE
npx wrangler secret put MP_ACCESS_TOKEN
npx wrangler deploy
```

O primeiro comando mostra o código da loja: cole-o quando o segundo pedir, e guarde-o. O último comando mostra o endereço do serviço, parecido com `https://focinhos-pix.SUA-CONTA.workers.dev`.

**3. Cadastre o aviso no Mercado Pago**

Em **Suas integrações → Webhooks**, cadastre `https://ENDEREÇO-DO-SERVIÇO/aviso`, marque **Pagamentos** e copie a assinatura secreta:

```bash
npx wrangler secret put MP_WEBHOOK_SECRET
```

**4. Ligue no site** (usa o valor do `config.json`; para trocar, ponha o número no fim)

```bash
cd ..
node tools/sinal.js ligar https://ENDEREÇO-DO-SERVIÇO
```

Suba a versão do site (`npm run set:version`), rode `npm run build:dist` e publique.

**5. Entre no celular da dona**

Abra `https://focinhosamados.com.br/agenda.html`, cole o código da loja e adicione a página à tela inicial.

**6. Cópia no Google (opcional)**

Precisa de um computador, porque o aplicativo do Google Agenda não deixa compartilhar.

1. Em [calendar.google.com](https://calendar.google.com), crie a agenda `Banho e tosa`.
2. Em [console.cloud.google.com](https://console.cloud.google.com), crie um projeto, ative a **Google Calendar API** e crie uma **conta de serviço** com chave **JSON**. O arquivo é uma senha: não mande para ninguém nem para o GitHub.
3. Nas configurações da agenda, compartilhe com o e-mail da conta de serviço, com **Fazer alterações nos eventos**, e copie o **ID da agenda**.
4. Guarde os dois:

```bash
npx wrangler secret put GOOGLE_AGENDA_ID
npx wrangler secret put GOOGLE_CREDENCIAL < CAMINHO-DO-ARQUIVO.json
```

**7. Teste com um Pix real** antes de avisar os clientes: pague, feche a tela, confira se confirmou e se apareceu na agenda e devolva pelo Mercado Pago.

## Como desligar

```bash
node tools/sinal.js desligar
```

Publique. Para uma emergência, basta trocar `"ativo": true` por `false` no `config.json`. Quem já pagou continua sendo reconhecido.

## Como devolver um sinal

No aplicativo do Mercado Pago, abra o pagamento e toque em devolver. A vaga é liberada sozinha.

## Testes

`npm run test:sinal` cobre o serviço e as telas com o Mercado Pago e o Google simulados. **Nenhum Pix real foi feito e nenhuma agenda real foi conectada.**
