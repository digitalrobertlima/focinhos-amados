/* Pesquisa com os clientes (dez/2026).
   Método: perguntar sobre FATOS recentes ("a última vez", "no último mês") e sobre a troca
   (de onde veio, o que fez mudar), nunca "você usaria?" ou "você pagaria?". Começa tocando,
   texto livre só no fim e sempre opcional. Não pede nome. */

export const TITULO = "🐾 *Pesquisa de clientes* — Focinhos Amados";

export const roteiro = {
  inicio: "inicio",
  perguntas: {
    inicio: {
      fala: [
        "Oi! 🐾 Aqui é da Focinhos Amados.",
        "São 2 minutinhos pra gente cuidar ainda melhor do seu pet.",
        "Não precisa dizer seu nome. Pode ser sincero: é assim que a gente melhora.",
      ],
      tipo: "escolha",
      opcoes: [{ id: "bora", t: "Bora!", e: "🐶" }],
      prox: "tempo",
    },
    tempo: {
      fala: ["Faz quanto tempo que você traz seu pet aqui?"],
      tipo: "escolha", campo: "Cliente há",
      opcoes: [
        { id: "primeira", t: "Foi a primeira vez", e: "✨", prox: "conheceu" },
        { id: "menos6", t: "Menos de 6 meses", e: "🌱", prox: "conheceu" },
        { id: "mais6", t: "Mais de 6 meses", e: "🏡", prox: "banhos" },
        { id: "voltou", t: "Já trazia, fiquei um tempo sem vir", e: "🔁", prox: "sumiu" },
      ],
    },
    conheceu: {
      fala: ["Como você conheceu a gente?"],
      tipo: "escolha", campo: "Conheceu por",
      opcoes: [
        { id: "indicacao", t: "Alguém indicou", e: "🗣️" },
        { id: "instagram", t: "Instagram", e: "📸" },
        { id: "porta", t: "Passei na porta", e: "🚶" },
        { id: "google", t: "Google ou mapa", e: "🗺️" },
        { id: "outro", t: "Outro jeito", e: "❓" },
      ],
      prox: "antes",
    },
    antes: {
      fala: ["E antes, seu pet tomava banho onde?"],
      tipo: "escolha", campo: "Antes tomava banho",
      opcoes: [
        { id: "casa", t: "Em casa", e: "🛁", prox: "banhos" },
        { id: "outro", t: "Em outro pet shop", e: "🏪", prox: "trocou" },
        { id: "nunca", t: "Não tomava", e: "🐾", prox: "banhos" },
      ],
    },
    trocou: {
      fala: ["O que aconteceu pra você procurar outro lugar?"],
      tipo: "escolha", campo: "Trocou de pet shop por",
      opcoes: [
        { id: "preco", t: "Preço", e: "💸" },
        { id: "horario", t: "Horário", e: "⏰" },
        { id: "cuidado", t: "Cuidado com o pet", e: "🩹" },
        { id: "mudei", t: "Mudei de bairro", e: "📦" },
        { id: "outro", t: "Outro motivo", e: "❓" },
      ],
      prox: "banhos",
    },
    sumiu: {
      fala: ["O que fez você ficar um tempo sem vir?"],
      tipo: "escolha", campo: "Ficou sem vir por",
      opcoes: [
        { id: "preco", t: "Preço", e: "💸" },
        { id: "horario", t: "Horário", e: "⏰" },
        { id: "casa", t: "Dei banho em casa", e: "🛁" },
        { id: "outro-lugar", t: "Fui em outro lugar", e: "🏪" },
        { id: "vida", t: "Coisas da vida", e: "🌧️" },
      ],
      prox: "banhos",
    },
    banhos: {
      fala: ["No último mês, seu pet tomou quantos banhos, contando qualquer lugar?"],
      tipo: "escolha", campo: "Banhos no último mês",
      opcoes: [
        { id: "0", t: "Nenhum", e: "0️⃣" },
        { id: "1", t: "1", e: "1️⃣" },
        { id: "2", t: "2", e: "2️⃣" },
        { id: "3+", t: "3 ou mais", e: "🔝" },
      ],
      prox: "marcar",
    },
    marcar: {
      fala: ["Na última vez que você quis marcar, como foi?"],
      tipo: "escolha", campo: "Última marcação",
      opcoes: [
        { id: "site", t: "Fácil, pelo site", e: "📱" },
        { id: "zap", t: "Fácil, pelo WhatsApp", e: "💬" },
        { id: "demorou", t: "Demoraram pra responder", e: "⌛" },
        { id: "sem-horario", t: "Não tinha horário", e: "📅" },
        { id: "nao-marquei", t: "Ainda não marquei", e: "🤷" },
      ],
      prox: "faltou",
    },
    faltou: {
      fala: ["Você já marcou e acabou não conseguindo vir?"],
      tipo: "escolha", campo: "Já faltou",
      opcoes: [
        { id: "mes", t: "Sim, esse mês", e: "📅", prox: "faltou_por" },
        { id: "antes", t: "Sim, faz tempo", e: "⏳", prox: "faltou_por" },
        { id: "nunca", t: "Nunca", e: "✅", prox: "leva" },
      ],
    },
    faltou_por: {
      fala: ["O que aconteceu?"],
      tipo: "escolha", campo: "Faltou porque",
      opcoes: [
        { id: "esqueci", t: "Esqueci", e: "🫣" },
        { id: "imprevisto", t: "Imprevisto", e: "🌧️" },
        { id: "horario", t: "O horário não deu", e: "⏰" },
        { id: "outro", t: "Outro motivo", e: "❓" },
      ],
      prox: "leva",
    },
    leva: {
      fala: ["Como seu pet vem e volta daqui?"],
      tipo: "escolha", campo: "Vem e volta",
      opcoes: [
        { id: "pe", t: "A pé", e: "🚶" },
        { id: "carro", t: "De carro", e: "🚗" },
        { id: "taxi", t: "Táxi Dog", e: "🚕" },
        { id: "outra-pessoa", t: "Outra pessoa leva", e: "🤝" },
      ],
      prox: "incomodou",
    },
    incomodou: {
      fala: ["Na última vez que buscou seu pet, teve algo que te incomodou?"],
      tipo: "escolha", campo: "O que incomodou",
      opcoes: [
        { id: "nada", t: "Não, tudo certo", e: "😊", prox: "indicou" },
        { id: "demora", t: "Demorou pra ficar pronto", e: "⌛" },
        { id: "acabamento", t: "Cheiro ou acabamento", e: "✂️" },
        { id: "estresse", t: "Pet voltou estressado", e: "😟" },
        { id: "preco", t: "Preço", e: "💸" },
        { id: "outro", t: "Outra coisa", e: "❓" },
      ],
      prox: "incomodou_conta",
    },
    incomodou_conta: {
      fala: ["Se quiser, conta em uma frase o que foi."],
      tipo: "texto", campo: "Como foi", dica: "Pode pular se preferir",
      prox: "indicou",
    },
    indicou: {
      fala: ["No último mês, você indicou a gente pra alguém?"],
      tipo: "escolha", campo: "Indicou no último mês",
      opcoes: [
        { id: "sim", t: "Sim", e: "🗣️" },
        { id: "nao", t: "Não", e: "🤐" },
      ],
      prox: "faltou_perguntar",
    },
    faltou_perguntar: {
      fala: ["Pra fechar: tem algo que a gente devia saber e não perguntou?"],
      tipo: "texto", campo: "Recado", dica: "Pode pular se não tiver",
      prox: "fim",
    },
    fim: {
      fala: [
        "Obrigado! 🐶💚",
        "Suas respostas ainda estão só no seu celular. Toque abaixo pra mandar pelo WhatsApp da loja.",
        "Como em qualquer mensagem, seu número aparece pra gente. Seu nome não é pedido.",
      ],
      tipo: "fim",
    },
  },
};
