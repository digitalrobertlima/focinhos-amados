/* Nossa conversa (a dona e o Robert): as respostas vão para o WhatsApp do Robert. Rascunho só nesta aba. */
import { iniciarConversa } from "./conversa.js?v=0.4.14";
import { roteiro, TITULO, NUMERO } from "./roteiro-nossa-conversa.js?v=0.4.14";

iniciarConversa({ roteiro, titulo: TITULO, numero: NUMERO, passosTipicos: 30, rascunho: "fa.passagem.rascunho" });
