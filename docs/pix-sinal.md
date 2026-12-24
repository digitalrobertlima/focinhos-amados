# Pedidos na agenda e entrada por Pix (desligado)

Proposta de transição: tudo pronto, com o interruptor desligado. Enquanto `payments.sinalOnline.ativo` for `false` no `config.json`, o agendamento funciona como antes e não faz nenhum pedido a mais.

## Como fica quando ligar

1. O cliente responde às perguntas de sempre e confere tudo.
2. Aparece a pergunta: **"Quer prioridade nesse horário?"** Nos dois casos, a ficha completa cai sozinha na agenda da loja, sem depender do WhatsApp.
   - **Pagar entrada no Pix:** paga o sinal, a tela confirma o pagamento sozinha e o cliente ganha prioridade no horário.
   - **Pedir sem entrada:** o pedido chega marcado como `A CONFIRMAR` e só ocupa a vaga quando a dona confirma. Quem paga tem prioridade.
3. O WhatsApp vira opcional, para mandar o vídeo e tirar dúvidas. A tela mostra também o telefone fixo.

Se o serviço ou o Google estiverem fora do ar, o site volta sozinho ao caminho de hoje, pelo WhatsApp.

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
| O Google é o espelho do Bem Prático e a caixa de entrada dos pedidos | O Bem Prático ainda não tem API, e o lançamento manual nele serve para conferir os detalhes do pet |
| Nome e telefone saem do serviço assim que vão para a agenda | Menos dado de cliente guardado; o resto (dia, horário, valor e código) é apagado após 180 dias |

## Resolver antes de ligar

- [ ] **Dia a dia com a dona.** Combinar quem passa os pedidos do site para o Bem Prático, e quem copia para o Google, na hora, o que é marcado no Bem Prático.
- [ ] **Valor da entrada.** Deixado em R$ 35, o meio da faixa de R$ 30 a R$ 40 que o Robert imaginou. Falta comparar com o preço do banho mais barato, para a entrada nunca passar do valor final.
- [ ] **Aviso no celular.** Conferir se o celular da dona notifica quando um pedido novo entra na agenda. Se não notificar, ela precisa abrir a agenda algumas vezes por dia.
- [ ] **Telefone fixo.** A tela mostra o +55 31 3322-3070. Confirmar que o banho e tosa atende nele.
- [ ] **Extras combinados antes.** O aviso promete que a loja fala com o cliente antes de fazer qualquer extra. Confirme com a dona que é assim no dia a dia.
- [ ] **Regra de falta e desistência.** O texto atual só diz: "Se a gente não puder te atender, devolvemos a entrada". Defina o que acontece quando o cliente desiste ou falta.
- [ ] **Conta que recebe.** De quem é a conta do Mercado Pago.

## Bem Prático e Google: quem faz o quê

O **Bem Prático continua sendo a agenda oficial**. O lançamento nele é manual de propósito: é ali que a loja confere os detalhes do pet, como a foto (sem foto = primeira vez). Ele ainda não tem API de agendamento; segundo o Robert, uma versão futura terá.

A agenda do Google faz dois papéis, no celular da dona:

- **Espelho:** o que é marcado no Bem Prático é copiado para o Google. É só ali que o site consulta o que está ocupado. Horário cheio no Google some do site, e ninguém consegue pagar por ele.
- **Caixa de entrada:** os pedidos feitos no site chegam ali com a ficha completa, para serem passados ao Bem Prático. Cada evento traz a lista do que conferir.

**O ponto fraco é a cópia manual.** Se alguém marcar no Bem Prático e esquecer de copiar, o site continua oferecendo aquele horário. Por isso a tela promete **prioridade** e avisa: "Se o horário já estiver ocupado, a gente combina outro ou devolve a entrada". Com o espelho em dia por algumas semanas, dá para trocar o texto para "horário reservado".

**Se o Google falhar:** hoje o serviço não cobra, e o pedido segue pelo WhatsApp. Guardar uma cópia da agenda em outro lugar está em estudo.

Quando a API do Bem Prático existir, dá para o site consultar as vagas de verdade e então prometer a reserva.

## A agenda no celular da dona

Ela usa o aplicativo Google Agenda, normalmente. Para ver os pedidos, não precisa saber mais nada. Se quiser controlar o que o site oferece:

| Ela escreve no título | O site entende |
|---|---|
| `Rex banho` | 1 vaga ocupada no horário em que o evento começa |
| `Mel tosa` | 1 vaga e a tosa daquele horário |
| `2 cães da Ana` | 2 vagas |
| `Fechado`, `Folga` ou `Bloqueado` | Ninguém marca nesse período (vale para o dia inteiro também) |
| `A CONFIRMAR • Thor • Banho` (pedido sem entrada) | Ainda não ocupa. Depois de passar para o Bem Prático, ela escreve `OK` no começo do título |
| `Cancelado Rex` ou apagar o evento | A vaga volta |
| `Bob unha` | Não ocupa vaga de banho |

Quando alguém paga a entrada, aparece sozinho: `Thor • Banho • entrada paga R$ 35,00`, com o nome e o WhatsApp do tutor. Se a entrada for devolvida, o título muda para `CANCELADO` e a vaga volta.

**O que ainda depende de alguém:** confirmar ao cliente que pediu sem entrada, por telefone ou mensagem, e receber o vídeo, que continua pelo WhatsApp. Um próximo passo possível é o cliente ver a confirmação no próprio site.

## Como ligar

Precisa de uma conta gratuita na Cloudflare e de uma no Mercado Pago. A parte da agenda tem de ser feita num computador: o Google não deixa compartilhar agenda pelo aplicativo.

**0. Conecte a agenda do Google**

1. Com a conta Google da dona, abra [calendar.google.com](https://calendar.google.com) no computador. Ao lado de **Outras agendas**, toque em **+** e em **Criar nova agenda**. Nome: `Banho e tosa`.
2. Em [console.cloud.google.com](https://console.cloud.google.com), crie um projeto, procure **Google Calendar API** e toque em **Ativar**.
3. Em **IAM e administrador → Contas de serviço**, crie uma conta chamada `site-agenda`. Abra-a e vá em **Chaves → Adicionar chave → JSON**. Um arquivo será baixado: ele é uma senha, não mande para ninguém nem para o GitHub.
4. Volte à agenda `Banho e tosa` → **Configurações e compartilhamento** → **Compartilhar com pessoas específicas**. Cole o e-mail da conta de serviço e escolha **Fazer alterações nos eventos**.
5. Na mesma página, em **Integrar agenda**, copie o **ID da agenda**.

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
npx wrangler secret put GOOGLE_AGENDA_ID
npx wrangler secret put GOOGLE_CREDENCIAL < CAMINHO-DO-ARQUIVO.json
npx wrangler deploy
```

O último comando mostra o endereço do serviço, parecido com `https://focinhos-pix.SUA-CONTA.workers.dev`.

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

**5. Teste com um Pix real** antes de avisar os clientes: pague, feche a tela, confira se confirmou e se apareceu na agenda e devolva pelo Mercado Pago.

## Como desligar

```bash
node tools/sinal.js desligar
```

Publique. Para uma emergência, basta trocar `"ativo": true` por `false` no `config.json`. Quem já pagou continua sendo reconhecido.

## Como devolver um sinal

No aplicativo do Mercado Pago, abra o pagamento e toque em devolver. A vaga é liberada sozinha.

## Testes

`npm run test:sinal` cobre o serviço e as telas com o Mercado Pago e o Google simulados. **Nenhum Pix real foi feito e nenhuma agenda real foi conectada.**
