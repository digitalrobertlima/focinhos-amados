/* Link para a pessoa avaliar a loja no Google.
   Melhor: o link curto de "Pedir avaliações" do Perfil da Empresa (config.js → business.googleReviewUrl).
   Enquanto ele não está preenchido, abre a ficha da loja no Google Maps (lá tem o botão "Escrever avaliação").
   Sem pedido de rede: é só um link que a pessoa toca. */

const HOSTS_GOOGLE = /^(g\.page|maps\.app\.goo\.gl|search\.google\.com|www\.google\.com|google\.com|goo\.gl|g\.co)$/i;

export function linkAvaliacao(business = {}) {
  const dado = String(business.googleReviewUrl || "").trim();
  if (dado) {
    try {
      const u = new URL(dado);
      if (u.protocol === "https:" && HOSTS_GOOGLE.test(u.hostname)) return u.href;
    } catch (_) { /* cai no link de busca */ }
  }
  const consulta = [business.name || "Focinhos Amados", business.addressLine, business.city].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta)}`;
}
