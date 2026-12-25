/* Pix de mentira, só para a versão de teste (config.json → pixSite.api = "simulado"). Não fala com ninguém e não cobra nada. */
let cenario = 'esperando';
export const simular = (c) => { cenario = c; };
export async function chamar(acao) {
  await new Promise((ok) => { setTimeout(ok, 400); });
  if (acao === 'valor') return { centavos: 3000 };
  if (cenario === 'fora') { cenario = 'esperando'; throw new Error('Não consegui gerar o Pix agora.'); }
  if (acao === 'cobrar') { cenario = 'esperando'; return { id: '1', senha: 'teste', codigo: 'FATESTE2', centavos: 3000, copia: 'PIX DE TESTE DO FOCINHOS AMADOS. NAO E UM PIX DE VERDADE.', vence: Date.now() + 35 * 60000 }; }
  return { estado: cenario };
}
