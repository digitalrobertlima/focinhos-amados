/* Passagem de bastão: a dona conta como a loja funciona hoje, pergunta por pergunta,
   para o filho assumir a parte administrativa (dez/2026).
   Base: o que se perde numa sucessão de pequena empresa familiar é o conhecimento "da cabeça"
   de quem toca o negócio. Este roteiro registra a parte que dá para dizer em palavras, sempre
   pelo que aconteceu de verdade ("a última semana", "o último sábado"); o resto se aprende
   trabalhando junto. Também pergunta o que ela quer continuar decidindo: confiança e combinados
   claros ajudam a passagem. Senha NUNCA é digitada aqui. */

export const TITULO = "🐾 *Passagem de bastão* — Focinhos Amados";
export const NUMERO = "5531982313684"; // WhatsApp do Robert, quem recebe a passagem

const DIAS = [
  { id: "seg", t: "Segunda" }, { id: "ter", t: "Terça" }, { id: "qua", t: "Quarta" },
  { id: "qui", t: "Quinta" }, { id: "sex", t: "Sexta" }, { id: "sab", t: "Sábado" }, { id: "varia", t: "Varia muito" },
];

const S1 = "O dia a dia", S2 = "Agenda e clientes", S3 = "Preço e dinheiro", S4 = "Produtos e pessoas",
  S5 = "WhatsApp e Instagram", S6 = "A passagem";

export const roteiro = {
  inicio: "inicio",
  perguntas: {
    inicio: {
      fala: [
        "Mãe, esta é a nossa passagem de bastão. 🐾",
        "Vou perguntar como a loja funciona hoje, uma coisa de cada vez. Responde do jeito que acontece de verdade, não do jeito que devia ser.",
        "Leva uns 20 minutos. Qualquer pergunta dá pra pular, e dá pra voltar.",
        "Nada fica salvo na internet. No fim, as respostas vão pro meu WhatsApp.",
      ],
      tipo: "escolha",
      opcoes: [{ id: "bora", t: "Vamos lá", e: "💚" }],
      prox: "caes_dia",
    },

    // 1. O dia a dia
    rotina: {
      fala: ["Me conta como foi o último sábado, do abrir ao fechar."],
      tipo: "texto", secao: S1, campo: "Último sábado", dica: "Ex.: abri 13h30, primeiro cachorro…",
      prox: "cansou",
    },
    caes_dia: {
      fala: ["Num dia normal, quantos cachorros você atende?"],
      tipo: "escolha", secao: S1, campo: "Cachorros por dia",
      opcoes: [{ id: "ate3", t: "Até 3" }, { id: "4a6", t: "4 a 6" }, { id: "7a9", t: "7 a 9" }, { id: "10+", t: "10 ou mais" }],
      prox: "dia_cheio",
    },
    dia_cheio: {
      fala: ["Qual dia da semana é o mais cheio?"],
      tipo: "escolha", secao: S1, campo: "Dia mais cheio", opcoes: DIAS, prox: "dia_vazio",
    },
    dia_vazio: {
      fala: ["E o mais vazio?"],
      tipo: "escolha", secao: S1, campo: "Dia mais vazio", opcoes: DIAS, prox: "rotina",
    },
    cansou: {
      fala: ["O que mais te cansou na última semana?"],
      tipo: "texto", secao: S1, campo: "O que mais cansou", prox: "onde_marca",
    },

    // 2. Agenda e clientes
    onde_marca: {
      fala: ["Onde ficam marcados os horários hoje? Pode marcar mais de um."],
      tipo: "varias", secao: S2, campo: "Horários ficam",
      opcoes: [
        { id: "bem-pratico", t: "Bem Prático", e: "🗓️" }, { id: "zap", t: "WhatsApp", e: "💬" },
        { id: "caderno", t: "Caderno", e: "📒" }, { id: "site", t: "Site", e: "📱" }, { id: "cabeca", t: "Na cabeça", e: "🧠" },
      ],
      prox: "faltas",
    },
    faltas: {
      fala: ["Na última semana, quantos clientes marcaram e não vieram?"],
      tipo: "escolha", secao: S2, campo: "Faltas na última semana",
      opcoes: [
        { id: "0", t: "Nenhum", prox: "devendo" }, { id: "1", t: "1" }, { id: "2a3", t: "2 ou 3" }, { id: "4+", t: "4 ou mais" },
      ],
      prox: "faltas_acao",
    },
    faltas_acao: {
      fala: ["E o que você fez?"],
      tipo: "escolha", secao: S2, campo: "O que fez com as faltas",
      opcoes: [{ id: "nada", t: "Nada" }, { id: "msg", t: "Mandei mensagem" }, { id: "remarquei", t: "Remarquei" }, { id: "cobrei", t: "Cobrei" }],
      prox: "devendo",
    },
    devendo: {
      fala: ["Tem cliente te devendo agora?"],
      tipo: "escolha", secao: S2, campo: "Clientes devendo",
      opcoes: [
        { id: "nao", t: "Não" }, { id: "ate100", t: "Sim, até R$ 100" },
        { id: "100a500", t: "Sim, de R$ 100 a R$ 500" }, { id: "500+", t: "Sim, mais de R$ 500" },
      ],
      prox: "fieis",
    },
    fieis: {
      fala: ["Quantos clientes vêm todo mês, mais ou menos?"],
      tipo: "escolha", secao: S2, campo: "Clientes de todo mês",
      opcoes: [{ id: "ate10", t: "Até 10" }, { id: "11a30", t: "11 a 30" }, { id: "31a60", t: "31 a 60" }, { id: "60+", t: "Mais de 60" }, { id: "nao-sei", t: "Não sei" }],
      prox: "sumiu",
    },
    sumiu: {
      fala: ["Lembra de um cliente bom que parou de vir? O que você acha que aconteceu?"],
      tipo: "texto", secao: S2, campo: "Cliente que sumiu", prox: "preco_como",
    },

    // 3. Preço e dinheiro
    preco_como: {
      fala: ["Como você decide o preço de um banho?"],
      tipo: "texto", secao: S3, campo: "Como decide o preço", dica: "Ex.: pelo porte, pelo pelo, pelo vídeo…", prox: "preco_ultimo",
    },
    preco_ultimo: {
      fala: ["Quando foi a última vez que você mudou os preços?"],
      tipo: "escolha", secao: S3, campo: "Última mudança de preço",
      opcoes: [{ id: "ano", t: "Esse ano" }, { id: "passado", t: "Ano passado" }, { id: "antes", t: "Faz mais tempo" }, { id: "nunca", t: "Nunca mudei" }],
      prox: "recebe",
    },
    recebe: {
      fala: ["Como os clientes pagam? Pode marcar mais de um."],
      tipo: "varias", secao: S3, campo: "Clientes pagam com",
      opcoes: [{ id: "pix", t: "Pix", e: "⚡" }, { id: "dinheiro", t: "Dinheiro", e: "💵" }, { id: "cartao", t: "Cartão", e: "💳" }, { id: "fiado", t: "Fiado", e: "📒" }],
      prox: "anota",
    },
    anota: {
      fala: ["Onde você anota o que entra e o que sai?"],
      tipo: "escolha", secao: S3, campo: "Anota entradas e saídas em",
      opcoes: [{ id: "caderno", t: "Caderno" }, { id: "planilha", t: "Planilha" }, { id: "banco", t: "App do banco" }, { id: "cabeca", t: "Na cabeça" }, { id: "nao", t: "Não anoto" }],
      prox: "separado",
    },
    separado: {
      fala: ["O dinheiro da loja fica separado do seu?"],
      tipo: "escolha", secao: S3, campo: "Dinheiro da loja separado",
      opcoes: [{ id: "sim", t: "Sim" }, { id: "mais-ou-menos", t: "Mais ou menos" }, { id: "nao", t: "Não" }],
      prox: "sobrou",
    },
    sobrou: {
      fala: ["Você sabe quanto sobrou no mês passado, depois de pagar tudo?"],
      tipo: "escolha", secao: S3, campo: "Sabe quanto sobrou no mês",
      opcoes: [{ id: "sim", t: "Sei certinho" }, { id: "mais-ou-menos", t: "Mais ou menos" }, { id: "nao", t: "Não sei" }],
      prox: "contas",
    },
    contas: {
      fala: ["Quais contas a loja paga todo mês? Pode marcar várias."],
      tipo: "varias", secao: S3, campo: "Contas do mês",
      opcoes: [
        { id: "aluguel", t: "Aluguel" }, { id: "luz", t: "Luz" }, { id: "agua", t: "Água" }, { id: "internet", t: "Internet" },
        { id: "produtos", t: "Produtos" }, { id: "freela", t: "Freelancer" }, { id: "maquininha", t: "Maquininha" },
        { id: "sistema", t: "Sistema (Bem Prático)" }, { id: "outras", t: "Outras" },
      ],
      prox: "fornecedor",
    },

    // 4. Produtos e pessoas
    fornecedor: {
      fala: ["De quem você compra shampoo, perfume e o resto? De quanto em quanto tempo?"],
      tipo: "texto", secao: S4, campo: "Compras de produto", prox: "faltou_prod",
    },
    faltou_prod: {
      fala: ["No último mês, faltou algum produto no meio do trabalho?"],
      tipo: "escolha", secao: S4, campo: "Faltou produto no mês",
      opcoes: [{ id: "nao", t: "Não" }, { id: "uma", t: "Sim, uma vez" }, { id: "varias", t: "Sim, mais de uma vez" }],
      prox: "freela",
    },
    freela: {
      fala: ["Você chama freelancer?"],
      tipo: "escolha", secao: S4, campo: "Freelancer",
      opcoes: [
        { id: "nao", t: "Não chamo", prox: "whats_quem" }, { id: "cheio", t: "Só nos dias cheios" }, { id: "semana", t: "Toda semana" },
      ],
      prox: "freela_como",
    },
    freela_como: {
      fala: ["Como funciona: quem chama, quanto paga e como combina?"],
      tipo: "texto", secao: S4, campo: "Como funciona o freelancer", prox: "whats_quem",
    },

    // 5. WhatsApp e Instagram
    whats_quem: {
      fala: ["Quem responde o WhatsApp da loja?"],
      tipo: "escolha", secao: S5, campo: "Quem responde o WhatsApp",
      opcoes: [{ id: "eu", t: "Só eu" }, { id: "dupla", t: "Eu e outra pessoa" }, { id: "ninguem", t: "Ninguém fixo" }],
      prox: "whats_tempo",
    },
    whats_tempo: {
      fala: ["Quanto tempo um cliente espera pela resposta, normalmente?"],
      tipo: "escolha", secao: S5, campo: "Tempo de resposta",
      opcoes: [{ id: "minutos", t: "Minutos" }, { id: "horas", t: "Algumas horas" }, { id: "dia", t: "Só no outro dia" }, { id: "fica", t: "Às vezes fica sem resposta" }],
      prox: "insta",
    },
    insta: {
      fala: ["Quando foi o último post no Instagram?"],
      tipo: "escolha", secao: S5, campo: "Último post no Instagram",
      opcoes: [{ id: "semana", t: "Essa semana" }, { id: "mes", t: "Esse mês" }, { id: "meses", t: "Faz meses" }, { id: "nao-lembro", t: "Não lembro" }],
      prox: "acessos",
    },

    // 6. A passagem
    acessos: {
      fala: [
        "Agora a passagem. Senha nunca se digita aqui: me passa pessoalmente.",
        "Quais acessos você vai me passar? Pode marcar vários.",
      ],
      tipo: "varias", secao: S6, campo: "Acessos que vai passar",
      opcoes: [
        { id: "bem-pratico", t: "Bem Prático", e: "🗓️" }, { id: "instagram", t: "Instagram", e: "📸" },
        { id: "zap", t: "WhatsApp Business", e: "💬" }, { id: "maquininha", t: "Maquininha ou banco", e: "💳" },
        { id: "fornecedores", t: "Contato dos fornecedores", e: "📦" }, { id: "nenhum", t: "Nenhum por enquanto", e: "⏸️" },
      ],
      prox: "primeiro",
    },
    primeiro: {
      fala: ["Se eu cuidar de uma coisa só a partir de amanhã, qual tira mais peso de você?"],
      tipo: "escolha", secao: S6, campo: "Primeira coisa que eu assumo",
      opcoes: [
        { id: "agenda", t: "Agenda e WhatsApp", e: "💬" }, { id: "cobranca", t: "Cobrança e faltas", e: "🧾" },
        { id: "compras", t: "Compra de produtos", e: "📦" }, { id: "instagram", t: "Instagram", e: "📸" },
        { id: "dinheiro", t: "Contas e dinheiro", e: "💰" }, { id: "outra", t: "Outra coisa", e: "❓" },
      ],
      prox: "decidir",
    },
    decidir: {
      fala: ["O que você quer continuar decidindo sozinha? Pode marcar vários."],
      tipo: "varias", secao: S6, campo: "Continua decidindo sozinha",
      opcoes: [
        { id: "precos", t: "Preços" }, { id: "horarios", t: "Horários" }, { id: "pessoas", t: "Quem trabalha" },
        { id: "compras", t: "Compras" }, { id: "clientes", t: "Tudo de cliente" }, { id: "nada", t: "Nada, pode assumir" },
      ],
      prox: "nao_mudar",
    },
    nao_mudar: {
      fala: ["O que os clientes mais elogiam, que eu não posso estragar?"],
      tipo: "texto", secao: S6, campo: "Não pode estragar", prox: "preocupa",
    },
    preocupa: {
      fala: ["Tem alguma coisa que te preocupa nessa passagem?"],
      tipo: "texto", secao: S6, campo: "O que preocupa", prox: "fim",
    },
    fim: {
      fala: [
        "Obrigado, mãe. 💚",
        "Toque abaixo pra mandar tudo pro meu WhatsApp. Se preferir, dá pra copiar.",
      ],
      tipo: "fim",
    },
  },
};
