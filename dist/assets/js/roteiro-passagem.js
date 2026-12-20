/* Passagem de bastão: a dona conta como a loja funciona hoje, pergunta por pergunta,
   para o filho assumir a parte administrativa (dez/2026).
   v2: tira o que os números do Bem Prático já respondem (volume, dia cheio, pagamentos) e
   pergunta o que só ela sabe: o que cansa, o padrão de qualidade dos freelancers, o táxi dog,
   como quer receber o salário, quando listar as dívidas, o CNPJ e o combinado de 90 dias.
   Base: o que se perde numa sucessão de pequena empresa familiar é o conhecimento "da cabeça"
   de quem toca o negócio. Este roteiro registra a parte que dá para dizer em palavras, sempre
   pelo que aconteceu de verdade ("a última semana", "o último sábado"); o resto se aprende
   trabalhando junto. Também pergunta o que ela quer continuar decidindo: confiança e combinados
   claros ajudam a passagem. Senha NUNCA é digitada aqui. */

export const TITULO = "🐾 *Passagem de bastão* — Focinhos Amados";
export const NUMERO = "5531982313684"; // WhatsApp do Robert, quem recebe a passagem


const S1 = "O dia a dia", S2 = "Freelancers", S3 = "Clientes e agenda", S4 = "Preço e táxi dog",
  S5 = "Dinheiro", S6 = "WhatsApp e Instagram", S7 = "A passagem";

const PARTES = [
  { id: "banho", t: "Dar banho", e: "🛁" }, { id: "secar", t: "Escovar e secar", e: "💨" },
  { id: "tosar", t: "Tosar", e: "✂️" }, { id: "finalizar", t: "Finalizar", e: "🎀" },
  { id: "taxi", t: "Táxi dog", e: "🚗" }, { id: "zap", t: "Responder WhatsApp", e: "💬" },
];

export const roteiro = {
  inicio: "inicio",
  perguntas: {
    inicio: {
      fala: [
        "Mãe, esta é a nossa passagem de bastão. 🐾",
        "A ideia é eu tirar peso de você, pra você ficar com a tosa e com o que gosta de fazer.",
        "Os números eu já tirei do Bem Prático. Aqui eu quero saber o que só você sabe.",
        "Leva uns 20 minutos. Qualquer pergunta dá pra pular, e dá pra voltar.",
        "Nada fica salvo na internet. No fim, as respostas vão pro meu WhatsApp.",
      ],
      tipo: "escolha",
      opcoes: [{ id: "bora", t: "Vamos lá", e: "💚" }],
      prox: "parte_cansa",
    },

    // 1. O dia a dia
    parte_cansa: {
      fala: ["Qual parte do trabalho mais te cansa hoje?"],
      tipo: "escolha", secao: S1, campo: "Parte que mais cansa", opcoes: PARTES, prox: "parte_gosta",
    },
    parte_gosta: {
      fala: ["E qual parte você mais gosta de fazer?"],
      tipo: "escolha", secao: S1, campo: "Parte que mais gosta", opcoes: PARTES, prox: "tosas_dia",
    },
    tosas_dia: {
      fala: ["Ficando só na tosa, quantas por dia você faz sem se esgotar?"],
      tipo: "escolha", secao: S1, campo: "Tosas por dia sem se esgotar",
      opcoes: [{ id: "3", t: "3" }, { id: "4", t: "4" }, { id: "5", t: "5" }, { id: "6", t: "6" }, { id: "porte", t: "Depende do porte" }],
      prox: "rotina",
    },
    rotina: {
      fala: ["Me conta como foi o último sábado, do abrir ao fechar."],
      tipo: "texto", secao: S1, campo: "Último sábado", dica: "Ex.: abri 13h30, primeiro cachorro…",
      prox: "cansou",
    },
    cansou: {
      fala: ["O que mais te cansou na última semana?"],
      tipo: "texto", secao: S1, campo: "O que mais cansou", prox: "freela_quem",
    },

    // 2. Freelancers
    freela_quem: {
      fala: ["Quais freelancers você confia pra trabalhar aqui? Me passa o nome de cada um."],
      tipo: "texto", secao: S2, campo: "Freelancers de confiança", prox: "freela_dias",
    },
    freela_dias: {
      fala: ["Em quais dias você quer ajuda de freelancer? Pode marcar vários."],
      tipo: "varias", secao: S2, campo: "Dias com freelancer",
      opcoes: [
        { id: "qua", t: "Quarta" }, { id: "qui", t: "Quinta" }, { id: "sex", t: "Sexta" },
        { id: "sab", t: "Sábado" }, { id: "cheio", t: "Só quando lotar" },
      ],
      prox: "banho_bom",
    },
    banho_bom: {
      fala: ["Você é quem aprova o trabalho do freelancer.", "O que um banho precisa ter pra você aprovar?"],
      tipo: "texto", secao: S2, campo: "Banho aprovado precisa ter", dica: "Ex.: bem seco, ouvido limpo, sem nó…",
      prox: "freela_nao",
    },
    freela_nao: {
      fala: ["E o que faz você nunca mais chamar um freelancer?"],
      tipo: "texto", secao: S2, campo: "O que reprova um freelancer", prox: "novos_como",
    },

    // 3. Clientes e agenda
    novos_como: {
      fala: ["Como os clientes novos chegam até a gente? Pode marcar vários."],
      tipo: "varias", secao: S3, campo: "Clientes novos chegam por",
      opcoes: [
        { id: "indicacao", t: "Indicação", e: "🗣️" }, { id: "porta", t: "Passando na porta", e: "🚪" },
        { id: "loja", t: "Pela loja de baixo", e: "🏬" }, { id: "instagram", t: "Instagram", e: "📸" },
        { id: "google", t: "Google", e: "🔎" }, { id: "site", t: "Site", e: "📱" }, { id: "nao-sei", t: "Não sei", e: "❓" },
      ],
      prox: "sumiu",
    },
    sumiu: {
      fala: ["Lembra de um cliente bom que parou de vir? O que você acha que aconteceu?"],
      tipo: "texto", secao: S3, campo: "Cliente que sumiu", prox: "faltas",
    },
    faltas: {
      fala: ["Na última semana, quantos clientes marcaram e não vieram?"],
      tipo: "escolha", secao: S3, campo: "Faltas na última semana",
      opcoes: [
        { id: "0", t: "Nenhum", prox: "mensalistas" }, { id: "1", t: "1" }, { id: "2a3", t: "2 ou 3" }, { id: "4+", t: "4 ou mais" },
      ],
      prox: "faltas_acao",
    },
    faltas_acao: {
      fala: ["E o que você fez?"],
      tipo: "escolha", secao: S3, campo: "O que fez com as faltas",
      opcoes: [{ id: "nada", t: "Nada" }, { id: "msg", t: "Mandei mensagem" }, { id: "remarquei", t: "Remarquei" }, { id: "cobrei", t: "Cobrei" }],
      prox: "mensalistas",
    },
    mensalistas: {
      fala: ["Quais clientes pagam no fim do mês, que nem a Aline?"],
      tipo: "texto", secao: S3, campo: "Clientes que pagam por mês", prox: "preco_mudou",
    },

    // 4. Preço e táxi dog
    preco_mudou: {
      fala: ["Quais preços você mudou agora no fim do ano?"],
      tipo: "texto", secao: S4, campo: "Preços que mudaram", dica: "Ex.: banho P de 60 pra 65…", prox: "preco_como",
    },
    preco_como: {
      fala: ["Como você decide o preço de um banho?"],
      tipo: "texto", secao: S4, campo: "Como decide o preço", dica: "Ex.: pelo porte, pelo pelo, pelo vídeo…", prox: "taxi_quem",
    },
    taxi_quem: {
      fala: ["A partir de janeiro, quem dirige o táxi dog?"],
      tipo: "escolha", secao: S4, campo: "Quem dirige o táxi dog",
      opcoes: [{ id: "mae", t: "Eu continuo" }, { id: "robert", t: "O Robert" }, { id: "reveza", t: "A gente reveza" }, { id: "nao-sei", t: "Ainda não sei" }],
      prox: "separado",
    },

    // 5. Dinheiro
    separado: {
      fala: ["O dinheiro da loja fica separado do seu hoje?"],
      tipo: "escolha", secao: S5, campo: "Dinheiro da loja separado",
      opcoes: [{ id: "sim", t: "Sim" }, { id: "mais-ou-menos", t: "Mais ou menos" }, { id: "nao", t: "Não" }],
      prox: "salario_forma",
    },
    salario_forma: {
      fala: [
        "A ideia é a loja te pagar um salário fixo, que é só seu, pra gastar como quiser.",
        "Como você prefere receber?",
      ],
      tipo: "escolha", secao: S5, campo: "Salário: como prefere receber",
      opcoes: [{ id: "semana", t: "Toda semana" }, { id: "quinzena", t: "A cada 15 dias" }, { id: "mes", t: "Uma vez por mês" }],
      prox: "salario_valor",
    },
    salario_valor: {
      fala: ["Quanto precisa cair na sua conta por mês, só pra você?"],
      tipo: "texto", secao: S5, campo: "Salário que ela precisa", dica: "Sem contar o carro e o plano de saúde, que a loja paga.",
      prox: "dividas_quando",
    },
    dividas_quando: {
      fala: ["Quando a gente senta junto pra listar as dívidas, sem pressa?"],
      tipo: "escolha", secao: S5, campo: "Listar as dívidas juntos",
      opcoes: [
        { id: "semana", t: "Essa semana" }, { id: "proxima", t: "Semana que vem" },
        { id: "janeiro", t: "Depois das festas" }, { id: "conversar", t: "Quero conversar antes" },
      ],
      prox: "cnpj",
    },
    cnpj: {
      fala: ["Sobre o CNPJ com o Edson, o que você prefere?"],
      tipo: "escolha", secao: S5, campo: "CNPJ com o Edson",
      opcoes: [
        { id: "igual", t: "Deixar como está" }, { id: "contador", t: "Ver com o contador" },
        { id: "novo", t: "Abrir um novo" }, { id: "conversar", t: "Quero conversar antes" },
      ],
      prox: "contador",
    },
    contador: {
      fala: ["Quem é o contador da loja, e como eu falo com ele?"],
      tipo: "texto", secao: S5, campo: "Contador", prox: "whats_tempo",
    },

    // 6. WhatsApp e Instagram
    whats_tempo: {
      fala: ["Quanto tempo um cliente espera pela resposta no WhatsApp, normalmente?"],
      tipo: "escolha", secao: S6, campo: "Tempo de resposta",
      opcoes: [{ id: "minutos", t: "Minutos" }, { id: "horas", t: "Algumas horas" }, { id: "dia", t: "Só no outro dia" }, { id: "fica", t: "Às vezes fica sem resposta" }],
      prox: "insta",
    },
    insta: {
      fala: ["Quando foi o último post no Instagram?"],
      tipo: "escolha", secao: S6, campo: "Último post no Instagram",
      opcoes: [{ id: "semana", t: "Essa semana" }, { id: "mes", t: "Esse mês" }, { id: "meses", t: "Faz meses" }, { id: "nao-lembro", t: "Não lembro" }],
      prox: "acessos",
    },

    // 7. A passagem
    acessos: {
      fala: [
        "Agora a passagem. Senha nunca se digita aqui: me passa pessoalmente.",
        "Quais acessos você vai me passar? Pode marcar vários.",
      ],
      tipo: "varias", secao: S7, campo: "Acessos que vai passar",
      opcoes: [
        { id: "bem-pratico", t: "Bem Prático", e: "🗓️" }, { id: "instagram", t: "Instagram", e: "📸" },
        { id: "zap", t: "WhatsApp Business", e: "💬" }, { id: "maquininha", t: "Maquininha ou banco", e: "💳" },
        { id: "fornecedores", t: "Contato dos fornecedores", e: "📦" }, { id: "nenhum", t: "Nenhum por enquanto", e: "⏸️" },
      ],
      prox: "primeiro",
    },
    primeiro: {
      fala: ["Se eu cuidar de uma coisa só a partir de amanhã, qual tira mais peso de você?"],
      tipo: "escolha", secao: S7, campo: "Primeira coisa que eu assumo",
      opcoes: [
        { id: "agenda", t: "Agenda e WhatsApp", e: "💬" }, { id: "freela", t: "Chamar e pagar freelancer", e: "🧑‍🤝‍🧑" },
        { id: "cobranca", t: "Cobrança e faltas", e: "🧾" }, { id: "instagram", t: "Instagram", e: "📸" },
        { id: "dinheiro", t: "Contas e dinheiro", e: "💰" }, { id: "outra", t: "Outra coisa", e: "❓" },
      ],
      prox: "decidir",
    },
    decidir: {
      fala: ["O que você quer continuar decidindo sozinha? Pode marcar vários."],
      tipo: "varias", secao: S7, campo: "Continua decidindo sozinha",
      opcoes: [
        { id: "tosa", t: "Tudo da tosa" }, { id: "qualidade", t: "Se o freelancer serve" }, { id: "precos", t: "Preços" },
        { id: "horarios", t: "Meus horários" }, { id: "compras", t: "Compras" }, { id: "nada", t: "Nada, pode assumir" },
      ],
      prox: "teste",
    },
    teste: {
      fala: ["Combinamos testar assim por 90 dias e depois rever juntos?"],
      tipo: "escolha", secao: S7, campo: "Teste de 90 dias",
      opcoes: [{ id: "sim", t: "Combinado", e: "🤝" }, { id: "conversar", t: "Quero conversar antes", e: "💬" }],
      prox: "reuniao",
    },
    reuniao: {
      fala: ["Toda semana a gente conversa meia hora sobre os números. Qual dia é melhor?"],
      tipo: "escolha", secao: S7, campo: "Conversa da semana",
      opcoes: [
        { id: "seg", t: "Segunda" }, { id: "ter", t: "Terça" }, { id: "qua", t: "Quarta" },
        { id: "qui", t: "Quinta" }, { id: "dom", t: "Domingo" }, { id: "varia", t: "A gente combina" },
      ],
      prox: "nao_mudar",
    },
    nao_mudar: {
      fala: ["O que os clientes mais elogiam, que eu não posso estragar?"],
      tipo: "texto", secao: S7, campo: "Não pode estragar", prox: "preocupa",
    },
    preocupa: {
      fala: ["Tem alguma coisa que te preocupa nessa passagem?"],
      tipo: "texto", secao: S7, campo: "O que preocupa", prox: "fim",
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
