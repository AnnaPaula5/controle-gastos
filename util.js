// Funções de data, dinheiro e regras do cartão.

export const pad = n => String(n).padStart(2, '0');
export const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const mesDe = iso => iso.slice(0, 7) + '-01';
export const mesAtual = () => mesDe(hojeISO());

export function addMeses(mesISO, n) {
  const [y, m] = mesISO.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}
export const diasNoMes = mesISO => { const [y, m] = mesISO.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const diaNoMes = (mesISO, dia) => mesISO.slice(0, 8) + pad(Math.min(dia, diasNoMes(mesISO)));

const fmtMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const fmtMesCurto = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' });
const fmtDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const dt = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d || 1); };
export const nomeMes = iso => fmtMes.format(dt(iso)).replace(' de ', ' ');
export const nomeMesCurto = iso => fmtMesCurto.format(dt(iso)).replace('. de ', '/').replace(' de ', '/').replace('.', '');
export const nomeDia = iso => { const t = fmtDia.format(dt(iso)); return t.charAt(0).toUpperCase() + t.slice(1); };
export const ddmm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const dinheiro = v => brl.format(v || 0);

// Aceita "1.234,56", "1234,56", "1234.56", "R$ 50"
export function lerValor(txt) {
  let s = String(txt || '').replace(/[R$\s]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  return Math.round(parseFloat(s) * 100) / 100;
}
export const valorParaCampo = v => (v == null || isNaN(v)) ? '' : v.toFixed(2).replace('.', ',');

/**
 * Mês (1º dia) em que vence a fatura onde cai uma compra feita em `dataISO`.
 * Compra no dia do fechamento ou depois vai para a fatura seguinte.
 * Se o vencimento é num dia menor ou igual ao fechamento, ele cai no mês seguinte ao fechamento.
 */
export function mesFatura(dataISO, cartao) {
  const dia = Number(dataISO.slice(8, 10));
  let fechamento = mesDe(dataISO);
  if (dia >= Math.min(cartao.dia_fechamento, diasNoMes(fechamento))) fechamento = addMeses(fechamento, 1);
  return cartao.dia_vencimento > cartao.dia_fechamento ? fechamento : addMeses(fechamento, 1);
}
/** Mês em que fecha a fatura que vence em `mesVenc`. */
export const mesFechamento = (mesVenc, cartao) => cartao.dia_vencimento > cartao.dia_fechamento ? mesVenc : addMeses(mesVenc, -1);

/** Divide o total em n parcelas (centavos que sobram vão na 1ª). */
export function dividir(total, n) {
  const cent = Math.round(total * 100);
  const base = Math.floor(cent / n);
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? cent - base * n : 0)) / 100);
}

export const soma = (arr, f = x => x.valor) => Math.round(arr.reduce((s, x) => s + (f(x) || 0), 0) * 100) / 100;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
