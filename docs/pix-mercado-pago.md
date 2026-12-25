# Pix da entrada pelo Mercado Pago (`/pix`)

**Situação em 25/12/2026:** pronto para teste, **desligado**. Nenhum Pix real foi feito e o serviço ainda não foi publicado em lugar nenhum. Tudo o que está aqui foi testado com um Mercado Pago de mentira.

## O que é

A entrada é paga **no fim do agendamento**, com os dados que o cliente já preencheu. Ele não digita nada de novo.

1. Na última tela, escolhe **Pagar entrada no Pix** ou **Pedir sem entrada**. A entrada é **opcional**; quem paga tem prioridade no horário.
2. Se escolher pagar, aparecem o QR Code e o copia e cola, e a tela muda sozinha quando o Pix cai.
3. Desistiu, o Pix venceu ou o Mercado Pago caiu? O pedido segue sem entrada.

`focinhosamados.com.br/pix` serve para **pagar depois**: usa o horário guardado no celular do cliente e só mostra um resumo e o botão. Sem horário guardado, leva para o agendamento. Quem combinou só pelo WhatsApp ainda não tem link próprio.

## Peças

| Peça | Onde fica |
|---|---|
| Entrada no agendamento | `assets/js/agendar.js` (tela `pedido`) |
| Cobrança, usada nos dois lugares | `assets/js/pix-cobranca.mjs` |
| Pagar depois | `pix/index.html`, `assets/js/pix.mjs`, `assets/css/pix.css` |
| Serviço (guarda a chave e fala com o Mercado Pago) | `servidor-pix/packages/pix/loja/` |
| O mesmo serviço, para a Oracle | `servidor-pix/oracle/` |
| Pix de mentira, da versão de teste | `assets/js/pix-simulado.mjs` |
| Interruptor do site | `config.json` → `pixSite.api` (vazio = desligada) |
| Interruptor do serviço | variável `PIX_LIGADO` (só `sim` liga) |
| Valor da entrada | variável `ENTRADA_CENTAVOS` do serviço (3500 = R$ 35). O `agendaLoja.entrada` do `config.json` deve ter o mesmo valor |

## Regras de segurança

1. O valor sai do serviço. O que o site mandar é ignorado.
2. Só a consulta ao Mercado Pago diz se foi pago. O aviso (webhook) precisa de assinatura válida e, mesmo assim, só faz o serviço consultar.
3. Valor e referência têm de bater. A conta pode receber pagamentos de outros projetos: o que vier sem a etiqueta `focinhos-` é ignorado.
4. Sem o segredo do webhook, o serviço não liga.
5. Nome, telefone, pet e horário vão ao Mercado Pago junto da cobrança; a página avisa. O aviso no celular da loja leva só valor e código.
6. Cada Pix vale 35 minutos.

Não há banco de dados: a cobrança fica guardada no próprio Mercado Pago, e o Pix em aberto fica no celular do cliente, para ele voltar do banco e continuar.

## O que ainda não faz

- **Não marca "Sinal: Pagou" na agenda da dona.** O aviso traz o código, e ela marca à mão. É a próxima etapa.
- Devolução é feita pela loja no aplicativo do Mercado Pago.
- Não limita quantos Pix uma pessoa pode gerar. Pix não pago só vence.

## Como testar

- `npm run test:pix`: serviço e página, sem dinheiro.
- Versão de teste (`tools/versao-teste.js`): a página usa Pix de mentira, com botões para simular pagamento, vencimento e valor diferente.

### Com Pix real, na Oracle (falta fazer, com o Robert)

Uma máquina da Oracle roda o **site de teste e o serviço juntos**, num endereço próprio com HTTPS. O site oficial continua na DigitalOcean e não muda. A montagem foi ensaiada com Docker fora da Oracle; na máquina de verdade subiu em 25/12/2026, com HTTPS e o Pix ainda desligado.

Escolhida em 25/12/2026: a de 24 GB (ARM), **só para teste**. Ela já roda outros programas do Robert, que não são tocados: os dois contêineres só usam as portas 80 e 443 e têm teto de 128 MB cada.

**1. Subir o site de teste** (pode repetir para atualizar; não apaga as chaves):

```bash
git clone --depth 1 -b pix-mercado-pago https://github.com/digitalrobertlima/focinhos-amados ~/focinhos-teste
bash ~/focinhos-teste/servidor-pix/oracle/subir.sh
```

Para atualizar: `git -C ~/focinhos-teste pull` e o segundo comando de novo. No fim, o script mostra o endereço. Se ele não abrir por fora, liberar 80 e 443 (TCP) na rede da Oracle.

**2. Guardar o Access Token de produção:** `bash ~/focinhos-teste/servidor-pix/oracle/ligar-pix.sh token`. O script confere a chave com o Mercado Pago, não mostra na tela e guarda só na máquina.

**3. Guardar a assinatura do webhook:** no Mercado Pago, aplicação "Focinhos Amados", Webhooks, endereço `https://ENDEREÇO/api/pix/loja/aviso`, evento **Pagamentos**. Copiar a assinatura secreta e rodar `bash ~/focinhos-teste/servidor-pix/oracle/ligar-pix.sh assinatura`. Com as duas guardadas, o Pix liga, em R$ 1.

**4. Testar com R$ 1:**
- [x] Tela aberta: confirma sozinho (25/12/2026).
- [ ] Tela fechada: ao voltar, está confirmado, e o aviso chegou.
- [ ] Deixar vencer: nada é confirmado.
- [ ] Devolver pelo aplicativo do Mercado Pago: o dinheiro volta.

**Desligar tudo:** `docker compose down`, na pasta `servidor-pix/oracle`.

### Antes da versão 0.5

- Decidir onde o serviço mora de vez. Se for na Oracle, com o site na DigitalOcean, falta liberar um endereço para o outro (CORS e CSP).
- Trocar para a conta Mercado Pago da loja, só trocando as variáveis, sem Pix em aberto.
- Reserva: a DigitalOcean Functions (`.do/app-teste.yaml`, `servidor-pix/project.yml`) roda o mesmo código. Também não foi testada lá.

## Registro dos Pix

Cada Pix pago, devolvido ou a conferir fica em três lugares: no Mercado Pago, num registro próprio na máquina (`pagamentos.jsonl`) e na agenda da loja, se o pedido chegou nela. O registro próprio só cresce: uma devolução vira uma linha nova. Ele fica no volume `registros`, fora do contêiner: atualizar, reiniciar ou `docker compose down` não apagam. **`docker compose down -v` apaga: não use.** Ao ligar e a cada 6 horas, o serviço repassa os últimos 125 dias no Mercado Pago e completa o que faltar. Falta: cópia automática fora da máquina.

## O que a dona controla com as 12 palavras

| Já faz | Onde |
|---|---|
| Marcar, mudar e cancelar qualquer horário, mesmo pago | No horário |
| Fechar e reabrir horário ou dia | "Fechar um horário ou o dia" |
| Dizer se a entrada foi paga ou não (vale mais que o automático) | "Sinal" |
| Ver todos os Pix, pausar a entrada e mudar o valor (R$ 1 a R$ 200) | "Pagamentos e entrada" |
| Mudar limite de cães e de tosas, dias, horários, datas fechadas e a volta da tosa | "Limites e horários" |
| Trazer para a agenda um Pix pago que não está nela | "Pagamentos e entrada" |

**Limites e horários.** O que ela muda vale mais que o `config.json`, que vira o padrão. A mudança vai assinada junto das vagas publicadas: o site lê dali, outro celular com as mesmas palavras recebe, e entra na cópia do Google. O serviço do Pix também recebe, para recusar quem tentar pagar um horário cheio. O que já está marcado não muda.

**Agenda nova (palavras novas).** Os Pix já pagos continuam no registro e aparecem em "Pagamentos e entrada" com o botão "Pôr na agenda". Os outros agendamentos ficam na agenda antiga, que só abre com as palavras antigas. Para o site mandar os pedidos à agenda nova: na versão de teste, trocar `TESTE.chave` em `tools/versao-teste.js`; na oficial, `node tools/agenda-loja.js ligar CODIGO`. O valor da entrada e os limites mudados na agenda antiga voltam ao padrão.

Ainda não faz por ali: devolver dinheiro (só no aplicativo do Mercado Pago; depende do ok do Robert).

O servidor nunca recebe as palavras: a agenda assina o pedido e ele confere com o código público. O valor salvo pela dona vale mais que o `ENTRADA_CENTAVOS`.

**Se perder as palavras:** com o celular e o PIN, dá para ver de novo em "Ajustes e segurança". Sem o celular e sem as palavras, ninguém recupera a agenda: é preciso criar outra e trocar o código no site. Os Pix continuam no Mercado Pago e no registro. Por isso: palavras em dois papéis, em dois lugares.

## Diário

- **25/12/2026:** criada a aplicação "Focinhos Amados" no Mercado Pago, na conta CPF do Robert, só para teste. A conta da LTDA ainda precisa ter o acesso recuperado.
- **25/12/2026:** branch `pix-mercado-pago`, a partir da `proposta-pix-sinal`. Serviço e página prontos, desligados. A primeira ideia de hospedagem era a DigitalOcean Functions.
- **25/12/2026, depois do primeiro teste do Robert:** sem formulário em `/pix`, porque os dados vêm do agendamento; entrada de R$ 35, opcional; teste na Oracle que ele já tem, já que o Bet do Bairro foi só estudo.
- **25/12/2026, 13h42:** primeiro Pix de verdade, de R$ 1, pago pelo Robert no site de teste. A tela confirmou sozinha. O painel do Mercado Pago mostra um aviso entregue ao servidor, com assinatura aceita (HTTP 200). O painel não diz se esse aviso é o da criação ou o do pagamento: falta conferir com a tela fechada.
- **25/12/2026:** segundo Pix de R$ 1, no mesmo celular. O servidor registrou "Entrada paga" pelo aviso do Mercado Pago. Caiu R$ 0,99 de cada um. O registro da máquina recomeça a cada atualização, mas nenhum pagamento se perde: quem guarda é o Mercado Pago.
- **25/12/2026, pedido do Robert:** quem paga tem prioridade, sem ninguém marcar à mão. Como ficou:
  - A agenda pergunta ao serviço pelos códigos que tem e marca pago, vencido ou devolvido. O que a dona marcar com o dedo vale mais.
  - Pagou, o horário fica guardado. O site esconde o horário cheio **mesmo com a agenda da dona fechada**, porque lê os pagos direto do serviço (só dia, hora e tosa, sem dado do cliente).
  - Só pagamento guarda horário; Pix gerado e não pago, não. Antes de gerar o Pix, o site confere de novo se ainda cabe.
  - Dois pagaram juntos o último lugar: vale quem pagou primeiro. O outro aparece em vermelho, para combinar outro horário ou devolver. A devolução é sempre manual.
  - Paga depois, em `/pix`, também marca o horário certo na agenda.
  - A busca do Mercado Pago (`/v1/payments/search`) funcionou na conta real: o `subir.sh` achou os 2 Pix de teste.
  - Limite confirmado pelo Robert: 3 cães por horário, 2 se houver tosa.
- **25/12/2026, pedidos do Robert:** nenhum dado de Pix pode se perder, e a mãe tem controle total pelas 12 palavras.
- **25/12/2026, pedido do Robert:** a mãe muda o limite de cães e os horários pela agenda. Feito e testado só no computador. As 12 palavras de teste ficaram anotadas na loja: vamos criar outras em casa.
- **25/12/2026, 15h15:** depois de atualizar o teste, a agenda parou no PIN com "N.aplicarRegras is not a function". Causa, repetida no computador: os arquivos chamados por outros arquivos não levavam o número da versão, e o celular usou um antigo guardado. Consertado: todos levam. Vale para o site oficial na versão 0.5, inclusive para quem já tem a versão antiga guardada.
- A versão 0.5 só é montada depois que tudo acima estiver testado.
