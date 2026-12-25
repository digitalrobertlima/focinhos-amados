# Roadmap do Focinhos Amados

Anotado em 24/12/2026, com o Robert. Regra: só se passa para a etapa seguinte quando a anterior estiver funcionando bem no dia a dia da dona.

**Onde queremos chegar:** um aplicativo só, exclusivo do pet shop, para o **cliente** e para **quem trabalha na loja**, sem depender de uma única empresa para receber pedidos.

## De onde saímos

O site oficial (v0.4.10) monta a ficha e o cliente envia pelo WhatsApp. Se ele não envia, ou se o WhatsApp cai, o pedido se perde.

**Foco do desenvolvimento agora: a integração com o Mercado Pago (etapa 3).** As etapas 1 e 2 já estão feitas em versão de teste e só dependem do uso no celular da dona, o que pode correr em paralelo.

## Etapas

| # | Etapa | Situação | Pronta quando |
|---|---|---|---|
| 1 | **Pedido chega sozinho na agenda da dona** (site → rede Nostr → aplicativo) | Feito, na versão de teste | Um pedido feito no celular de um cliente aparece no dela, e ela usa por alguns dias |
| 2 | **Aplicativo Android da agenda**, com aviso próprio e atualização sozinha | Feito, versão de teste | Instalado no celular dela, avisando com a tela apagada |
| 3 | **Mercado Pago** como caminho principal do sinal | **Em teste, sem Pix real ainda:** `docs/pix-mercado-pago.md` | Um Pix real de valor baixo marca "Sinal: Pagou" sozinho, com a tela do cliente aberta e fechada |
| 4 | **Versão 0.5 no site oficial** (branch `v0.5.x`; a `v0.4.x` fica de reserva) | Depende de 1 e das pendências abaixo | Trocada na DigitalOcean e testada |
| 5 | **Aplicativo único do pet shop:** cliente e loja | A fazer | Ver abaixo |
| 6 | **Menos pontos únicos de falha:** servidor Nostr próprio, plano para a hospedagem | A fazer | Desligar uma peça e a loja continuar |
| 7 | **Criptomoeda** | Ideia, por último | A definir |

## 3. Mercado Pago

**Hoje já funciona sem ele:** todo agendamento tem o botão "Sinal: Não pagou / Pagou", com o valor.

**Como vai ser:** igual ao que o Robert já usou com Pix real em outro projeto dele: o servidor pede a cobrança, o cliente paga, o servidor confere com o Mercado Pago e a tela muda sozinha. A diferença é que, no fim, ele manda "sinal pago" criptografado para a agenda da dona. O valor vem do servidor, nunca do site.

**Por que precisa de um servidor:** a chave secreta (Access Token) dá acesso à conta e não pode ficar no site nem na rede Nostr.

**Se o servidor cair:** o site oferece o Pix direto na chave da loja, e a dona marca o sinal à mão. O pedido nunca depende do servidor.

**O que falta:**
1. Decidir a conta: o dinheiro cai na conta Mercado Pago dona da chave.
2. Criar a aplicação em "Suas integrações" e pegar o Access Token e a assinatura do webhook. Vão direto para o servidor, nunca para o GitHub nem para o chat.
3. Decidir onde roda. A VPS da Oracle já tem isso funcionando; conferir antes as regras novas do plano grátis e trocar as senhas expostas.
4. Escrever o serviço e testar com um Pix real de valor baixo, inclusive a devolução.

**Ordem do trabalho:**
1. Robert e a mãe: escolher a conta que recebe, confirmar o valor (hoje R$ 35) e a regra para falta e cancelamento.
2. Robert: ver a situação da VPS na Oracle, trocar as senhas expostas e criar a aplicação no Mercado Pago.
3. Claude: escrever o serviço a partir do guia de Pix do outro projeto (cobrar, conferir, receber o aviso, devolver) e testar com um Mercado Pago simulado. Não depende dos itens 1 e 2.
4. Claude: ligar na versão de teste, com o Pix direto como reserva.
5. Juntos: Pix real de valor baixo com a tela aberta, com a tela fechada, vencido e devolvido.
6. Levar para a versão 0.5.

## 5. Um aplicativo, duas portas

- **Cliente:** agendar, pagar o sinal, ver se o horário foi confirmado, fidelidade.
- **Loja:** a agenda, com 12 palavras e PIN.

**Cuidados:**
- A parte da loja só abre com as palavras. No celular do cliente não fica nada dela.
- Pedir ao cliente só as permissões que ele precisa. Vigiar pedidos o tempo todo é só para a loja.
- Desde 30/09/2026, no Brasil, aplicativo de loja participante (como a Play Store) exige desenvolvedor verificado. APK baixado direto ainda não, mas a exigência chega em 2027. Para clientes, isso pesa: a decisão entre Play Store e APK direto é desta etapa.
- Muito cliente não instala aplicativo para agendar um banho. O site continua sendo a porta principal.

## 6. Pontos únicos de falha

- O computador de casa e o da loja podem guardar cópias da agenda. O da loja só fica ligado no expediente: serve de cópia, não de peça da qual algo dependa.
- A cópia do site no GitHub Pages já existe; falta ensaiar a troca do domínio.

## 7. Criptomoeda

Só depois de tudo estável. O repositório não tem vínculo com outros projetos de moeda do Robert (decisão dele). Receber por Lightning exige um nó sempre ligado ou uma carteira de terceiros, então entra na mesma conta da etapa 6.

## Pendências antes da versão 0.5

- Tirar os rastreadores da página do agendamento, ou decidir ficar com eles.
- Atualizar o texto de privacidade em `sobre.html`.
- Aplicativo oficial: outra chave de assinatura, guardada fora do repositório, e nome sem "TESTE".
- Página para baixar o aplicativo, sem link no menu.
- Resposta ao cliente no próprio site ("confirmado", "mudou para 15h").
