# Pix da entrada pelo Mercado Pago (`/pix`)

**Situação em 25/12/2026:** pronto para teste, **desligado**. Nenhum Pix real foi feito e o serviço ainda não foi publicado em lugar nenhum. Tudo o que está aqui foi testado com um Mercado Pago de mentira.

## O que é

`focinhosamados.com.br/pix` é a página para quem **já combinou o horário** (pelo WhatsApp, por exemplo). O cliente preenche nome, telefone, pet, dia e hora, vê o QR Code e o copia e cola, paga, e a tela muda sozinha para "Pagamento confirmado!".

A loja pode mandar o link com o dia e a hora preenchidos: `focinhosamados.com.br/pix/?dia=2027-01-05&hora=14:00`.

A página não reserva horário nem confere vaga: ela só cobra a entrada.

## Peças

| Peça | Onde fica |
|---|---|
| Página | `pix/index.html`, `assets/js/pix.mjs`, `assets/css/pix.css` |
| Serviço (guarda a chave e fala com o Mercado Pago) | `servidor-pix/`, para a DigitalOcean Functions |
| Pix de mentira, da versão de teste | `assets/js/pix-simulado.mjs` |
| Interruptor da página | `config.json` → `pixSite.api` (vazio = desligada) |
| Interruptor do serviço | variável `PIX_LIGADO` (só `sim` liga) |
| Valor da entrada | variável `ENTRADA_CENTAVOS` do serviço (3000 = R$ 30, provisório) |

## Regras de segurança

1. O valor sai do serviço. O que o site mandar é ignorado.
2. Só a consulta ao Mercado Pago diz se foi pago. O aviso (webhook) precisa de assinatura válida e, mesmo assim, só faz o serviço consultar.
3. Valor e referência têm de bater. A conta também recebe o Bet do Bairro: pagamento sem a etiqueta `focinhos-` é ignorado.
4. Sem o segredo do webhook, o serviço não liga.
5. Nome, telefone, pet e horário vão ao Mercado Pago junto da cobrança; a página avisa. O aviso no celular da loja leva só valor e código.
6. Cada Pix vale 35 minutos.

Não há banco de dados: a cobrança fica guardada no próprio Mercado Pago, e o Pix em aberto fica no celular do cliente, para ele voltar do banco e continuar.

## O que ainda não faz

- **Não marca "Sinal: Pagou" na agenda da dona.** O aviso traz o código, e ela marca à mão. É a próxima etapa.
- Não está ligado ao fim do agendamento (`agendar.html`), que hoje usa o Pix direto na chave da loja (`agendaLoja`, R$ 35). Os dois valores precisam ficar iguais antes da 0.5.
- Devolução é feita pela loja no aplicativo do Mercado Pago.
- Não limita quantos Pix uma pessoa pode gerar. Pix não pago só vence.

## Como testar

- `npm run test:pix`: serviço e página, sem dinheiro.
- Versão de teste (`tools/versao-teste.js`): a página usa Pix de mentira, com botões para simular pagamento, vencimento e valor diferente.

### Com Pix real (falta fazer, com o Robert)

1. Na DigitalOcean, criar um aplicativo **separado** a partir de `.do/app-teste.yaml`. O site oficial não muda.
2. Preencher, criptografadas, `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` da aplicação "Focinhos Amados". Elas nunca passam pelo chat nem pelo GitHub.
3. Preencher `PUBLIC_URL` com o endereço do aplicativo de teste, `ENTRADA_CENTAVOS` com `100` e `PIX_LIGADO` com `sim`.
4. No Mercado Pago, cadastrar o webhook `ENDEREÇO/api/pix/loja/aviso`, evento **Pagamentos**.
5. Testar:
   - [ ] R$ 1 com a tela aberta: confirma sozinho.
   - [ ] R$ 1 com a tela fechada: ao voltar, está confirmado, e o aviso chegou.
   - [ ] Deixar vencer: nada é confirmado.
   - [ ] Devolver pelo aplicativo do Mercado Pago: o dinheiro volta.

**A conferir nesse teste, porque só a DigitalOcean responde:** se a rota `/api/pix/loja` e o caminho `/aviso` chegam ao serviço como esperado, e o custo mostrado antes de criar. A documentação dá 90.000 GiB-segundos grátis por mês para funções.

**Antes de cliente de verdade:** trocar para a conta Mercado Pago da loja, só trocando as variáveis, sem Pix em aberto.

## Diário

- **25/12/2026:** criada a aplicação "Focinhos Amados" no Mercado Pago, na conta CPF do Robert, só para teste. A conta da LTDA ainda precisa ter o acesso recuperado.
- **25/12/2026:** branch `pix-mercado-pago`, a partir da `proposta-pix-sinal`. Serviço e página prontos, desligados. Escolhida a função na DigitalOcean, onde o site já está, em vez da VPS da Oracle.
- A versão 0.5 só é montada depois que tudo acima estiver testado.
