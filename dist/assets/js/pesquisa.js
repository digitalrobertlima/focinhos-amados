/* Pesquisa de clientes: as respostas vão para o WhatsApp da loja (o mesmo do config). */
import { iniciarConversa } from "./conversa.js?v=0.4.14";
import { roteiro, TITULO } from "./roteiro-clientes.js?v=0.4.14";
import { linkAvaliacao } from "./avaliacao-google.js?v=0.4.14";

const numero = (window.CONFIG && window.CONFIG.business && window.CONFIG.business.phones && window.CONFIG.business.phones.whatsappE164) || "5531982339672";
iniciarConversa({ roteiro, titulo: TITULO, numero, passosTipicos: 11, avaliar: linkAvaliacao((window.CONFIG && window.CONFIG.business) || {}) });
