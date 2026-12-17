/* Pesquisa de clientes: as respostas vão para o WhatsApp da loja (o mesmo do config). */
import { iniciarConversa } from "./conversa.js";
import { roteiro, TITULO } from "./roteiro-clientes.js";
import { linkAvaliacao } from "./avaliacao-google.js";

const numero = (window.CONFIG && window.CONFIG.business && window.CONFIG.business.phones && window.CONFIG.business.phones.whatsappE164) || "5531982339672";
iniciarConversa({ roteiro, titulo: TITULO, numero, passosTipicos: 11, avaliar: linkAvaliacao((window.CONFIG && window.CONFIG.business) || {}) });
