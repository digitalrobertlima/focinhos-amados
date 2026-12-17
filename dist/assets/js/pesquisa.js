/* Pesquisa de clientes: as respostas vão para o WhatsApp da loja (o mesmo do config). */
import { iniciarConversa } from "./conversa.js";
import { roteiro, TITULO } from "./roteiro-clientes.js";

const numero = (window.CONFIG && window.CONFIG.business && window.CONFIG.business.phones && window.CONFIG.business.phones.whatsappE164) || "5531982339672";
iniciarConversa({ roteiro, titulo: TITULO, numero, passosTipicos: 11 });
