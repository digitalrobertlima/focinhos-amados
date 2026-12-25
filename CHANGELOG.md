## Em teste (branch `pix-mercado-pago`)
- Entrada pelo Mercado Pago no fim do agendamento, **desligada** e sempre opcional: o cliente não digita nada de novo e a tela confirma sozinha. O valor (R$ 35) fica no serviço, nunca no site. Guia em `docs/pix-mercado-pago.md`.
- Página `/pix`: paga depois a entrada do horário já pedido, sem formulário.
- "Apagar meus dados" também apaga o Pix em aberto.
- Quem paga a entrada fica com o horário guardado, sem ninguém marcar à mão. A agenda mostra pago, vencido ou devolvido e avisa se dois pagarem o mesmo lugar.
- Agenda da loja: "Pagamentos e entrada" mostra todos os Pix, pausa a entrada e muda o valor. Só abre com as 12 palavras. O servidor guarda um registro próprio que não se apaga ao atualizar.
- Agenda da loja: "Limites e horários" muda o limite de cães e de tosas, os dias e horários de atendimento, as datas fechadas e a volta da tosa. O site obedece em instantes, sem publicar nada.
- Agenda da loja: Pix pago que não está na agenda ganha o botão "Pôr na agenda". Agenda nova, ainda sem ligação com o site, avisa e mostra o botão do código.
- Agenda da loja: as 12 palavras podem ser guardadas no Google num arquivo trancado por senha (AES-256, senha só no celular), e abertas de volta em outro celular.
- Servidores da agenda: `relay.snort.social` não entregou o pedido no teste em celular e virou reserva; `offchain.pub` entrou no lugar.
- Atualização do site: o celular não mistura mais arquivo novo com antigo guardado. Todo `import` leva `?v=` (o `set-version` troca sozinho) e o teste reprova se faltar.
- Testes: `npm run test:pix`.

## 0.4.14
- Aplicativo Android da agenda (teste): avisa pedido novo sem Google nem ntfy e se atualiza sozinho. Guia em `docs/aplicativo-android.md`.
- Botão "Sinal: não pagou / pagou" em todo agendamento, com o valor.
- Teste dos servidores corrigido: a mensagem de teste nascia vencida e servidores bons a recusavam. Agora mostra o motivo de cada falha e testa também reservas.
- Cópia da agenda no Google Drive: arquivo trancado, lembrete semanal e botão para trazer de volta.
- Agenda própria da loja, **desligada**: `config.json` → `agendaLoja.ativo`. Desligada, o agendamento não muda e o site não faz nenhum pedido a mais. Guia em `docs/agenda-loja.md`.
- Sem conta em lugar nenhum: os pedidos vão criptografados para vários servidores Nostr. Só a loja abre.
- Nova página `agenda.html`, o aplicativo da dona: 12 palavras em português e PIN, WhatsApp do cliente com a mensagem começada, mudar horário, copiar a ficha para o Bem Prático, marcar e fechar. Funciona sem internet.
- Entrada por Pix direto na chave da loja, com aviso de que não é o preço do serviço. A dona confere no banco.
- Telefone fixo retirado do site e da ficha do Google na página inicial, que passa a mostrar o celular da loja.
- Vagas: até 3 cães por horário, ou 2 se houver tosa (`booking.petsAtSameTime` e `booking.petsComTosa`). **Esta regra vale já ao publicar**, para quem agenda vários pets juntos.

## 0.4.11
- Fim do agendamento: o botão da agenda agora abre o Google Agenda com o compromisso preenchido, em vez de baixar um arquivo. Quem usa outra agenda (iPhone, Outlook) toca em "Uso outra agenda" e recebe o arquivo de antes. Pelo Google, o aviso é o padrão da agenda da pessoa: o link não aceita o de 3 horas antes.

## 0.4.10
- Tosa pausada até 04/01/2027: quem escolhe "Banho e tosa" só vê dias a partir de 4 de janeiro, com o aviso na tela. Banho e corte de unha continuam normais. Regra nova em `config.json` → `booking.tosaVolta`; ela se desliga sozinha na data.
- Sem atendimento em 31/12, 01/01, 02/01 e 03/01 (`booking.closedDates`).

## 0.4.9
- O questionário interno passa a se chamar "Nossa conversa": título, textos, mensagem do WhatsApp e endereço (`nossa-conversa.html`). O endereço antigo `passagem.html` leva para o novo. As perguntas e as opções de resposta são as mesmas.

## 0.4.8
- iPhone: os botões do WhatsApp abrem na mesma aba, porque abrir outra aba pode não funcionar dentro do Instagram/Facebook ou no app instalado. No fim do agendamento, depois do toque, aparece "O WhatsApp não abriu? Toque aqui", que chama o aplicativo direto. Android e computador não mudam.
- O número do WhatsApp (início e sobre) já funciona antes de a página terminar de carregar.

## 0.4.7
- Medição para o Google Ads: tocar em "Enviar no WhatsApp" no fim do agendamento avisa `agendar_whatsapp`; tocar no número do WhatsApp (início e sobre) avisa `contato_whatsapp`. Vai só o nome do evento, sem dado do cliente ou do pet. Os nomes são usados no Tag Manager: não renomear.

## 0.4.6
- Tag do Google (Google Ads, `GTM-KLCQPZQS`) nas páginas públicas: início, agendar, sobre, fidelidade e 404. Fica fora do painel, da passagem de bastão e das pesquisas.
- A política de segurança (CSP) dessas páginas agora libera os endereços do Google Ads, sem `'unsafe-inline'`.
- Texto de privacidade em `sobre.html` cita a tag do Google.

## 0.4.5
- Passagem de bastão, versão 2: saem as perguntas que os números do Bem Prático já respondem (cachorros por dia, dia mais cheio, formas de pagamento, contas do mês, quem deve). Entram perguntas que só a dona sabe responder: que parte do trabalho cansa e qual ela gosta, quantas tosas por dia ela faz sem se esgotar, quais freelancers ela confia e o que faz um banho ser aprovado por ela, como chegam os clientes novos, quem paga no fim do mês, preços que mudaram, quem dirige o táxi dog, como prefere receber o salário fixo e quanto precisa, quando listar as dívidas juntos, o CNPJ com o ex-sócio, o contador, o teste de 90 dias e o dia da conversa semanal.
- "O que você quer continuar decidindo" agora inclui "Tudo da tosa" e "Se o freelancer serve".

## 0.4.4
- Fim da pesquisa e cartaz: botão "⭐ Avaliar no Google" (aparece para todo mundo, qualquer que tenha sido a resposta, sem prêmio) e segundo QR no cartaz. O link vem de `business.googleReviewUrl` (`assets/js/config.js`); vazio = abre a ficha da loja no Google Maps.
- Nova página `pesquisa.html`: pesquisa com os clientes em forma de conversa, uma pergunta por vez, com botões grandes. Pergunta sobre fatos recentes (a última vez, o último mês), nunca "você usaria?". Não pede nome. As respostas só saem se o cliente tocar em "Mandar no WhatsApp" (vai para o WhatsApp da loja).
- Nova página `pesquisa-cartaz.html`: cartaz para imprimir com o QR da pesquisa (QR gerado no aparelho).
- Nova página `passagem.html` (uso interno, fora do Google): passagem de bastão da parte administrativa, pergunta por pergunta. Rascunho só na aba aberta; as respostas vão para o WhatsApp do Robert, divididas em partes se forem longas. Senha nunca é digitada ali.
- As três páginas não carregam o Pixel, não guardam nada no aparelho (exceto o rascunho da passagem, que some ao fechar a aba) e não fazem nenhum pedido para fora.
- Testes sem navegador: `npm run test:conversas`.

## 0.4.3
- Tirar um pet do app agora também apaga o rascunho em andamento com esse pet (antes ele voltava ao tocar em "Agendar").
- Rascunho retomado mostra "Continuando de onde você parou · Começar do zero". Abrir com `?novo=1` ou `?pet=` descarta rascunho velho.
- Rascunho com pet que não existe mais é descartado ao abrir.
- "Apagar meus dados" apaga tudo do cliente (perfil, agenda, rascunho, selos, preferência de instalação) e nunca a chave da loja do painel.
- "Seu próximo horário" só aparece depois de enviar no WhatsApp (antes aparecia mesmo sem enviar).

## 0.4.2
- Novo serviço "Só cortar a unha": pula extras, perfume e laço; não ocupa vaga de banho no horário; não pede vídeo.
- "Seus pets" no início: tirar um pet do app com confirmação delicada, sem perguntar motivo. Some das sugestões e dos próximos horários.
- Primeira pergunta agora é "Pra quem é o agendamento?" (vale para unha também).

## 0.4.1
- Tela de data: botão "Escolher outra data" (calendário do celular, até 90 dias), recusando domingos, dias fechados e datas passadas.
- Botões sazonais configuráveis (`booking.seasonal` no config.json). Primeiro: "🎄 Banho de Natal" com os dias de dezembro até a véspera. Some sozinho depois da data ou com `"ativo": false`.
- Dias fechados (`booking.closedDates`): 25/12 e 01/01.
- A mensagem do WhatsApp marca quando o banho é da campanha de Natal.

## 0.4.0
- Fidelidade sem servidor: selos assinados digitalmente (ECDSA P-256, WebCrypto).
  - `painel.html` (só para a loja): cria a chave da loja no celular da dona, dá selo de banho, entrega a hidratação e manda o selo pelo WhatsApp. Cópia de segurança da chave em arquivo.
  - O cliente se identifica só pelo celular (sem login, sem CPF, sem senha). O selo é cumulativo e só vale para o número dele.
  - O app confere a assinatura com `config.json → loyalty.publicKey`. Selos adulterados ou de outro número são recusados.
  - Agendar não dá mais selo: o selo só vem depois do banho feito.
- Vibração só depois de um toque (evita aviso do navegador).
- Imagens otimizadas: de ~10 MB para ~380 KB (home carrega com ~310 KB).
- `delivery.html` antigo agora leva ao início (links antigos não quebram).
- Ajustes para celulares de 320px (cabeçalho e depoimentos).
- Fotos de pets de banco de imagem removidas; a home fica só com os depoimentos reais.
- `package.json` com as mesmas devDependencies do `package-lock.json` (o `npm ci` da DigitalOcean exige).

## 0.3.1
- Vídeo: pedimos pelo menos 1 minuto.
- Horários de chegada agora vão até 18:00 (novos: 17:30 e 18:00).
- Capacidade: no máximo 2 cães e 1 tosa por horário; duas tosas no mesmo agendamento chegam em horários seguidos. A estrutura `booking.busy` está pronta para receber a ocupação da Agenda Google.
- Táxi Dog: novas opções "só busca" e "só entrega" além de "busca e devolve".
- Fidelidade: trilha por níveis (3 banhos = hidratação de brinde) + níveis misteriosos.

# Changelog
#
## [0.3.0] - 2026-11-19 (branch redesign/agendamento-v2, em teste)
### Changed: redesign completo baseado em pesquisa (docs/ux-pesquisa.md)
- **Agendamento em uma pergunta por tela:** nome → cachorro/gato → tamanho → pelo → manso/bravo → serviço → tipo de tosa → mimos → perfume → laço/gravata → saúde → outro pet → dia → hora → como vem → CEP/número (só Táxi Dog) → nome → WhatsApp → revisão → final.
- Escolhas de um toque avançam sozinhas. O botão "Continuar" só aparece quando precisa digitar.
- O progresso é por etapas (Seu pet · Horário · Você) e começa andado.
- A revisão tem compromisso ativo ("Eu confirmo: Thor chega sábado às 14:00").
- Tela final com 3D, WhatsApp, vídeo, sinal Pix (quando houver chave) e "Salvar na minha agenda" (.ics com aviso 3h antes).
- Cliente que volta: "Agendar Thor de novo" e escolha entre os pets salvos.
- O rascunho é salvo a cada passo (6h). Os botões voltar do app e do celular funcionam.
- Nova home com um único botão principal, Táxi Dog, galeria, depoimentos, onde estamos e abas embaixo.
- Ilustrações 3D originais em SVG (banheira, bolhas, osso, pata, shampoo, tesoura, cachorro, gato, carro, cofre, moedas).
### Added
- Aba **Fidelidade (em breve)** com cofre 3D que abre e cartão de carimbos (1º carimbo de boas-vindas).
- **Convite para instalar o app** depois de enviar o agendamento (Android: instalação nativa; iPhone: instruções).
- Manifest com atalhos "Agendar banho" e "Táxi Dog".
- **Segurança:** Content-Security-Policy, Meta Pixel em arquivo próprio, escape de todo texto digitado, sem GPS silencioso, botão "Apagar meus dados deste celular".
- Teste de ponta a ponta `tools/test-app.js` (`npm test`).
### Removed
- Formulários longos, `main.js` e `style.css` antigos, testes antigos, captura automática de localização.
- `taxi.html` agora redireciona para o agendamento com Táxi Dog.
### Fixed
- O `dist/` não incluía os ícones do app (pwa-192/512).
- Sitemap e robots apontavam para o GitHub Pages.

## [0.2.0] - 2026-11-19 (branch redesign/agendamento-v2, em teste)
### Removed
- Delivery saiu do site (página, menu, home, mensagens e testes). Delivery é da loja do 1º piso.
### Changed
- Horário: seg–sáb 13:30–20:00, domingo fechado. Sem horários de manhã.
- Agendamento: "Janela" virou "Horário de chegada" (13:30 a 17:00, de 30 em 30 min). Domingo bloqueado; hoje só mostra horários com 30 min de antecedência.
- Temperamento: só Manso ou Bravo, com explicação curta.
- Status aberto/fechado da home considera domingo fechado e mostra quando abre.
- Botões "Ver rota" funcionam mesmo antes do JavaScript carregar.
### Added
- Card "Como confirmar seu horário": pede vídeo do pet e mostra a chave Pix do sinal com botão copiar.
- `config.json`: blocos `booking` (regras de horário) e `payments` (chave Pix; vazio = escondido).
- Mensagem do WhatsApp avisa que o tutor vai mandar um vídeo do pet.
- Testes de domingo, horários, Manso/Bravo e pedido de vídeo.

## [0.1.11] - 2025-09-01
### Changed
- Atualização forçada de versão para 0.1.10 em todos os arquivos críticos do app (package.json, dist/package.json, config.json, manifest, service worker, .do/app.yaml).
- Garantida consistência de versão entre build, deploy e arquivos finais.
- Correção de estrutura JSON e automação do fluxo de release.
- Todos os fluxos de endereço (Delivery, Táxi Dog, Agendar) agora incluem campo de complemento (apartamento, bloco, etc.) na interface e nas mensagens do WhatsApp.
## [0.1.12-pre] - 2025-09-01
### Pre-release
- Versão de pré-release para validação final antes do lançamento estável.
- Atualização de versionamento e documentação.
- Testes automatizados recomendados antes do release final.

### Changed
- Validação e coleta do complemento de endereço garantidas em todos os fluxos, inclusive Taxi Dog no Agendar.
- Correção final: campo complemento presente em todos os formulários e lógicas de endereço, conforme revisão de QA.
All notable changes to this project will be documented in this file.
## [0.1.6] - 2025-08-23
### Fixed
- Agendar (opção loja): mensagem do WhatsApp agora inclui apenas “Localização do solicitante: lat,lng” (removidos blocos Origem/Destino nessa modalidade).
- Delivery: corrigido incremento duplo nos botões de quantidade (+/–) removendo handler duplicado.

### Docs
- Documentação profissional adicionada em `docs/` (arquitetura, desenvolvimento, testes, release, templates de WhatsApp, geolocalização e acessibilidade). Links no README principal.

## [0.1.2] - 2025-08-19
### Added
- Home: Indicador de status com ponto colorido (verde/brilho para “Aberto agora”; vermelho para “Fechado” com mensagem “Abre às HH:MM”). Atualiza automaticamente a cada minuto.

### Changed
- Página inicial: ícones dos serviços trocados por emojis para confiabilidade em todas as plataformas.
- Versão do app atualizada para `v0.1.2` (ajuda o Service Worker a atualizar dispositivos mais rápido).

## [0.1.0] - 2025-08-18
### Added
- First public release: lightweight PWA with Agendamento, Delivery and Táxi Dog flows.
- Service Worker with offline fallback and cache-first strategy for static assets.
- End-to-end automation: full flows, accessibility checks and a scenario matrix.

### Changed
- Bumped package version to `0.1.0`.
- SW version set to `fa-0.1.1` (forces cache refresh on deploy).
- Robust “Adicionar outro pet” handler for real-world click edge cases.
- Delivery quantity/cart handlers stabilized.
- SEO: `robots.txt` and `sitemap.xml` updated to GitHub Pages URL.

### Notes
- Hosted under GitHub Pages; `config.json` is fetched relatively to support subpaths.
- If you see stale assets after deploy, refresh once to update the SW.
