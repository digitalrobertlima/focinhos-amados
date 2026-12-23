# Pesquisas em forma de conversa

Duas páginas usam o mesmo motor (`assets/js/conversa.js` + `assets/js/conversa-nucleo.js`): uma pergunta por vez, em balões, com botões grandes.

| Página | Para quem | Respostas vão para | Roteiro |
|---|---|---|---|
| `pesquisa.html` (cartaz: `pesquisa-cartaz.html`) | Clientes | WhatsApp da loja (`business.phones.whatsappE164`) | `assets/js/roteiro-clientes.js` |
| `nossa-conversa.html` (fora do Google) | A dona, junto com o Robert | WhatsApp do Robert | `assets/js/roteiro-nossa-conversa.js` |

## Regras do método
- **Fatos, não opinião.** Perguntar sobre o que já aconteceu ("a última vez", "no último mês", "de onde veio"), nunca "você usaria?" ou "você pagaria?". Com alguém olhando, a pessoa tende a responder o que é educado; por isso as críticas ficam na pesquisa que o cliente responde sozinho.
- **Começa tocando.** A primeira pergunta é de escolha; texto livre só depois e sempre com "Pular".
- **Curta.** Clientes: no máximo 14 respostas no caminho mais longo.
- **Sem dado sensível.** Não pede nome, CPF nem senha. Na conversa com a dona, acessos são combinados pessoalmente.
- **Nada fica salvo no site.** Só sai o que a pessoa mandar pelo WhatsApp. O número de quem manda aparece, como em qualquer mensagem.

## Nossa conversa (com a dona)
O que se perde numa sucessão de pequena empresa familiar é o conhecimento que está na cabeça de quem toca o negócio. A página registra a parte que dá para dizer em palavras (rotina, agenda, dinheiro, produtos, pessoas, canais) e o que a dona quer continuar decidindo. O resto se aprende trabalhando junto.

## Mudar perguntas
Edite o roteiro (`fala`, `tipo`, `campo`, `opcoes`, `prox`) e rode `npm run test:conversas`: ele confere que todo caminho termina, que nada fala de "usaria/pagaria", que nenhuma pergunta de escrever pede senha e que o link do WhatsApp sai certo.


## Avaliação no Google
- Aparece no fim da pesquisa e no cartaz (segundo QR). Regras do Google: pedir a **todos** os clientes (nunca só aos satisfeitos) e **sem prêmio** em troca. O código não olha as respostas para decidir mostrar o botão, e um teste confere isso.
- Link: `business.googleReviewUrl` em `assets/js/config.js`. Pegue no Perfil da Empresa no Google: "Pedir avaliações" → copiar link (`https://g.page/r/…/review`). Vazio = abre a ficha da loja no Maps (a pessoa toca em "Escrever avaliação").
