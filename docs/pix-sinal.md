# Sinal por Pix (desligado)

Proposta de transição: tudo pronto, com o interruptor desligado. Enquanto `payments.sinalOnline.ativo` for `false` no `config.json`, o agendamento funciona como antes e não faz nenhum pedido a mais.

## Como fica quando ligar

1. O cliente responde às perguntas de sempre e confere tudo.
2. Aparece a pergunta: **"Quer garantir esse horário agora?"**
   - **Pagar entrada no Pix:** paga o sinal, a tela confirma sozinha e o horário fica reservado.
   - **Só combinar no WhatsApp:** segue como hoje.
3. Nos dois casos, a ficha vai para o WhatsApp. Se houve Pix, ela leva o valor e um código, como `FA-7K2QX`.

**Por que sinal, e não o preço:** o valor do banho depende do porte e do pelo, e só sai depois do vídeo. O sinal é fixo e é descontado do valor final.

**Na tela, o cliente sempre lê "entrada".** Antes de pagar, um aviso em destaque diz que aquele não é o preço do serviço, que o valor final é fechado no fim e que hidratação ou corte específico podem mudá-lo. O mesmo aviso aparece ao confirmar o pagamento e vai na mensagem do WhatsApp.

## Decisões de projeto

| Decisão | Motivo |
|---|---|
| Serviço na Cloudflare, sem máquina ligada 24 horas | A chave do Mercado Pago não pode ficar no site, onde qualquer um copia |
| Um interruptor só, no `config.json` | O serviço lê o mesmo arquivo: desligou no site, desligou a cobrança |
| Vaga ocupada no momento em que o Pix é gerado, por 40 minutos | Duas pessoas não pagam pela mesma vaga |
| Três formas de confirmar: tela, aviso e conferência a cada 5 minutos | O cliente pode fechar a tela depois de pagar |
| O serviço não guarda nome, telefone nem endereço | Só dia, horário, valor e código, apagados após 180 dias |

## Resolver antes de ligar

- [ ] **Agenda do Bem Prático.** O serviço só conhece os horários pagos pelo site. Ele **não** vê o que foi marcado pelo WhatsApp ou direto no Bem Prático. Sem resolver isso, alguém pode pagar por um horário já ocupado. Combine com a dona: ou ela confere e lança cada sinal na hora, ou só alguns horários ficam abertos para Pix.
- [ ] **Valor do sinal.**
- [ ] **Extras combinados antes.** O aviso promete que a loja fala com o cliente antes de fazer qualquer extra. Confirme com a dona que é assim no dia a dia.
- [ ] **Regra de falta e desistência.** O texto atual só diz: "Se a gente não puder te atender, devolvemos a entrada". Defina o que acontece quando o cliente desiste ou falta.
- [ ] **Conta que recebe.** De quem é a conta do Mercado Pago.
- [ ] **Quem confere no dia a dia.** O pagamento aparece no Mercado Pago com data, hora e código. Se o cliente pagar e não mandar a ficha, só dá para achá-lo pelo nome do pagador.

## Como ligar

Precisa de uma conta gratuita na Cloudflare e de uma no Mercado Pago.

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
npx wrangler secret put MP_ACCESS_TOKEN
npx wrangler deploy
```

O último comando mostra o endereço do serviço, parecido com `https://focinhos-pix.SUA-CONTA.workers.dev`.

**3. Cadastre o aviso no Mercado Pago**

Em **Suas integrações → Webhooks**, cadastre `https://ENDEREÇO-DO-SERVIÇO/aviso`, marque **Pagamentos** e copie a assinatura secreta:

```bash
npx wrangler secret put MP_WEBHOOK_SECRET
```

**4. Ligue no site** (exemplo com sinal de R$ 20)

```bash
cd ..
node tools/sinal.js ligar https://ENDEREÇO-DO-SERVIÇO 20
```

Suba a versão do site (`npm run set:version`), rode `npm run build:dist` e publique.

**5. Teste com um Pix real** antes de avisar os clientes: pague, feche a tela, confira se confirmou e devolva pelo Mercado Pago.

## Como desligar

```bash
node tools/sinal.js desligar
```

Publique. Para uma emergência, basta trocar `"ativo": true` por `false` no `config.json`. Quem já pagou continua sendo reconhecido.

## Como devolver um sinal

No aplicativo do Mercado Pago, abra o pagamento e toque em devolver. A vaga é liberada sozinha.

## Testes

`npm run test:sinal` cobre o serviço e as telas com o Mercado Pago simulado. **Nenhum Pix real foi feito.**
