/* Passagem de bastão: as respostas vão para o WhatsApp do Robert. Rascunho só nesta aba. */
import { iniciarConversa } from "./conversa.js";
import { roteiro, TITULO, NUMERO } from "./roteiro-passagem.js";

iniciarConversa({ roteiro, titulo: TITULO, numero: NUMERO, passosTipicos: 30, rascunho: "fa.passagem.rascunho" });
