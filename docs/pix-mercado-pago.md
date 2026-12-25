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

O servidor da Oracle roda o **site de teste e o serviço juntos**, num endereço próprio. O site oficial continua na DigitalOcean e não muda. O Bet do Bairro continua lá, no endereço dele.

A máquina é uma VM.Standard.E2.1.Micro, com 1 GB de memória. O serviço não instala nada e tem teto de 128 MB. Nada disto foi executado na máquina ainda.

**1. Entrar por SSH e olhar o estado, sem mudar nada:**

```bash
free -h; df -h /; docker ps
docker inspect portal-bet --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}'
docker inspect portal-bet --format '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}'
```

O segundo comando mostra a rede do Caddy; o terceiro, onde fica o `Caddyfile`.

**2. Baixar a branch de teste:**

```bash
git clone --depth 1 -b pix-mercado-pago https://github.com/digitalrobertlima/focinhos-amados ~/focinhos-teste
cd ~/focinhos-teste/servidor-pix/oracle && cp .env.example .env && chmod 600 .env && nano .env
```

Preencher `REDE_CADDY` e `PUBLIC_URL`, com o IP da máquina. As chaves ficam para o passo 5.

**3. Subir:** `docker compose up -d --build`

**4. Dar o endereço.** Guardar uma cópia do `Caddyfile` e acrescentar no fim:

```
focinhos.SEU-IP.nip.io {
    reverse_proxy focinhos-pix:8000
}
```

Conferir e recarregar, sem derrubar o que já está no ar:

```bash
docker exec portal-bet caddy validate --config /etc/caddy/Caddyfile
docker exec portal-bet caddy reload --config /etc/caddy/Caddyfile
```

Se o Caddy não enxergar a mudança (alguns editores trocam o arquivo), use `docker restart portal-bet`.

**5. Ligar o Pix.** No `.env`, direto no servidor: `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` da aplicação "Focinhos Amados", e `PIX_LIGADO=sim`. No Mercado Pago, cadastrar o webhook `https://focinhos.SEU-IP.nip.io/api/pix/loja/aviso`, evento **Pagamentos**. Depois: `docker compose up -d`. As chaves nunca passam pelo chat nem pelo GitHub.

**6. Testar com R$ 1:**
- [ ] Tela aberta: confirma sozinho.
- [ ] Tela fechada: ao voltar, está confirmado, e o aviso chegou.
- [ ] Deixar vencer: nada é confirmado.
- [ ] Devolver pelo aplicativo do Mercado Pago: o dinheiro volta.

**Desligar tudo:** `docker compose down` nesta pasta e tirar o bloco do `Caddyfile`.

### Antes da versão 0.5

- Decidir onde o serviço mora de vez. Se for na Oracle, com o site na DigitalOcean, falta liberar um endereço para o outro (CORS e CSP).
- Trocar para a conta Mercado Pago da loja, só trocando as variáveis, sem Pix em aberto.
- Reserva: a DigitalOcean Functions (`.do/app-teste.yaml`, `servidor-pix/project.yml`) roda o mesmo código. Também não foi testada lá.

## Diário

- **25/12/2026:** criada a aplicação "Focinhos Amados" no Mercado Pago, na conta CPF do Robert, só para teste. A conta da LTDA ainda precisa ter o acesso recuperado.
- **25/12/2026:** branch `pix-mercado-pago`, a partir da `proposta-pix-sinal`. Serviço e página prontos, desligados. A primeira ideia de hospedagem era a DigitalOcean Functions.
- **25/12/2026, depois do primeiro teste do Robert:** sem formulário em `/pix`, porque os dados vêm do agendamento; entrada de R$ 35, opcional; teste na Oracle que ele já tem, já que o Bet do Bairro foi só estudo.
- A versão 0.5 só é montada depois que tudo acima estiver testado.
