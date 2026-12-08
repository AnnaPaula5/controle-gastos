import { db, MODO_TESTE, uuid } from './db.js';
import * as u from './util.js';
const { esc, dinheiro } = u;

// ------------------------------------------------------------------ estado
const st = {
  user: null,
  tela: 'resumo',
  mes: u.mesAtual(),
  cats: [], cartoes: [], recorrentes: [],
  filtro: 'todos',
  form: null,
  potes: []
};
const app = document.getElementById('app');
const ls = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

const IC = {
  resumo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
  lista: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  mais: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  cartao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  esq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>',
  dir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M9 18l6-6-6-6"/></svg>'
};
const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Débito', cartao: 'Cartão' };

// ------------------------------------------------------------------ utilidades de tela
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
const cat = id => st.cats.find(c => c.id === id);
const cartao = id => st.cartoes.find(c => c.id === id);
const corCat = id => (cat(id) || {}).cor || '#94a3b8';
const nomeCat = id => (cat(id) || {}).nome || 'Sem categoria';
const formaRot = l => l.forma === 'cartao' ? ((cartao(l.cartao_id) || {}).nome || 'Cartão') : FORMAS[l.forma];
const cartoesAtivos = () => st.cartoes.filter(c => c.ativo);

function abrirModal(titulo, html, aoMontar) {
  const fundo = document.createElement('div');
  fundo.className = 'modal-fundo';
  fundo.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(titulo)}</h3>${html}</div>`;
  const fechar = () => fundo.remove();
  fundo.addEventListener('click', e => { if (e.target === fundo) fechar(); });
  document.body.appendChild(fundo);
  aoMontar && aoMontar($('.modal', fundo), fechar);
  return fechar;
}
function confirmar(msg, rotulo = 'Excluir') {
  return new Promise(res => {
    abrirModal(msg, `<div class="acoes"><button class="botao sec" data-n>Cancelar</button><button class="botao" style="background:var(--perigo)" data-s>${esc(rotulo)}</button></div>`,
      (m, fechar) => {
        $('[data-n]', m).onclick = () => { fechar(); res(false); };
        $('[data-s]', m).onclick = () => { fechar(); res(true); };
      });
  });
}
async function tentar(fn, msgErro = 'Não foi possível salvar') {
  try { return await fn(); } catch (e) { console.error(e); toast(`${msgErro}: ${e.message || e}`); throw e; }
}

// ------------------------------------------------------------------ início / login
async function iniciar() {
  try { st.user = await db.getUser(); } catch { st.user = null; }
  if (!st.user) return telaLogin();
  await carregarBase();
  render();
}

function telaLogin() {
  app.innerHTML = `
    <div class="login">
      <div class="marca"><img src="icon-192.png" alt=""><h1>Gastos de Casa</h1><p>Entre com seu e-mail e senha</p></div>
      <form class="card" id="f-login">
        <label class="campo"><span>E-mail</span><input type="email" name="email" autocomplete="username" required></label>
        <label class="campo"><span>Senha</span><input type="password" name="senha" autocomplete="current-password" required></label>
        <div class="erro" id="login-erro" hidden></div>
        <button class="botao bloco">Entrar</button>
      </form>
    </div>`;
  $('#f-login').onsubmit = async e => {
    e.preventDefault();
    const b = $('button', e.target); b.disabled = true;
    const fd = new FormData(e.target);
    try {
      st.user = await db.signIn(fd.get('email').trim(), fd.get('senha'));
      await carregarBase(); render();
    } catch (err) {
      const el = $('#login-erro'); el.hidden = false; el.textContent = err.message; b.disabled = false;
    }
  };
}

async function carregarBase() {
  const [cats, cartoes, recs] = await Promise.all([db.list('categorias'), db.list('cartoes'), db.list('recorrentes')]);
  st.cats = cats.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  st.cartoes = cartoes.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  st.recorrentes = recs.sort((a, b) => a.dia - b.dia);
  try { st.potes = await garantirPotes(); }
  catch { st.potes = []; }
}

const POTES_PADRAO = [
  { nome: 'Essenciais', pct: 60, cor: '#0f766e', ordem: 1, divida: false, cats: ['Mercado', 'Casa', 'Contas fixas', 'Transporte', 'Saúde'] },
  { nome: 'Parcelas e dívidas', pct: 10, cor: '#b45309', ordem: 2, divida: true, cats: [] },
  { nome: 'Viver o depois', pct: 10, cor: '#1d4ed8', ordem: 3, divida: false, cats: [] },
  { nome: 'Viver o agora', pct: 20, cor: '#db2777', ordem: 4, divida: false, cats: ['Lazer', 'Compras'] }
];
async function garantirPotes() {
  let potes = await db.list('potes');
  if (!potes.length) {
    potes = await db.insert('potes', POTES_PADRAO.map(({ nome, pct, cor, ordem, divida }) => ({ nome, pct, cor, ordem, divida })));
    const porNome = new Map(potes.map(p => [p.nome, p.id]));
    for (const def of POTES_PADRAO) {
      for (const nome of def.cats) {
        const c = st.cats.find(x => x.tipo === 'saida' && x.nome === nome && !x.pote_id);
        if (c) await db.update('categorias', c.id, { pote_id: porNome.get(def.nome) });
      }
    }
    st.cats = (await db.list('categorias')).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  } else {
    const agora = potes.find(p => p.nome === 'Viver o agora');
    const livre = potes.find(p => p.nome === 'Livre');
    const essencial = potes.find(p => p.nome === 'Essenciais' && Number(p.pct) === 60);
    const depois = potes.find(p => p.nome === 'Viver o depois' && Number(p.pct) === 10);
    if (agora && Number(agora.pct) === 10 && livre && Number(livre.pct) === 10 && essencial && depois && potes.length === 5) {
      await db.update('potes', agora.id, { pct: 20 });
      await db.remove('potes', { eq: { id: livre.id } });
      potes = await db.list('potes');
    }
  }
  return potes.sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
}
function usoPotes(vista, cartaoMes, neste, pagouAntes) {
  const usado = Object.fromEntries(st.potes.map(p => [p.id, 0]));
  let sem = 0;
  const porItem = (l, sinal) => {
    if (l.antecipado) return;
    const valor = sinal * Number(l.valor);
    const c = cat(l.categoria_id);
    if (c && c.pote_id && usado[c.pote_id] != null) usado[c.pote_id] += valor;
    else sem += valor;
  };
  for (const l of vista) porItem(l, 1);
  for (const l of cartaoMes) porItem(l, l.estorno ? -1 : 1);
  const divida = st.potes.find(p => p.divida);
  const extraDivida = u.soma(neste, p => p.valor) + u.soma(pagouAntes);
  if (divida) usado[divida.id] += extraDivida;
  else sem += extraDivida;
  for (const id of Object.keys(usado)) usado[id] = Math.round(usado[id] * 100) / 100;
  return { usado, sem: Math.round(sem * 100) / 100 };
}

// ------------------------------------------------------------------ casca
const TELAS = [
  ['resumo', 'Resumo', IC.resumo], ['lista', 'Lançamentos', IC.lista], ['lancar', 'Lançar', IC.mais],
  ['faturas', 'Faturas', IC.cartao], ['ajustes', 'Ajustes', IC.ajustes]
];
function casca(titulo, corpo, comMes = true) {
  app.innerHTML = `
    <div class="layout">
      <nav class="nav">${TELAS.map(([id, rot, ic]) => `
        <button data-tela="${id}" class="${id === 'lancar' ? 'lancar ' : ''}${st.tela === id ? 'ativo' : ''}">
          ${id === 'lancar' ? `<span class="bolha">${ic}</span>` : ic}<span>${rot}</span></button>`).join('')}
      </nav>
      <header class="topo"><h1>${esc(titulo)}</h1>${comMes ? `
        <div class="mes-sel">
          <button class="icone-btn" data-mes="-1" aria-label="Mês anterior">${IC.esq}</button>
          <span>${u.nomeMes(st.mes)}</span>
          <button class="icone-btn" data-mes="1" aria-label="Próximo mês">${IC.dir}</button>
        </div>` : ''}</header>
      <main class="conteudo">${MODO_TESTE ? '<div class="aviso"><b>Modo teste:</b> os dados ficam só neste aparelho. Depois de ligar à Supabase, eles ficam na nuvem e sincronizam entre celular e computador.</div>' : ''}${corpo}</main>
    </div>`;
  $$('[data-tela]').forEach(b => b.onclick = () => {
    if (b.dataset.tela === 'lancar') st.form = null;
    irPara(b.dataset.tela);
  });
  $$('[data-mes]').forEach(b => b.onclick = () => { st.mes = u.addMeses(st.mes, Number(b.dataset.mes)); render(); });
}
function irPara(tela) { st.tela = tela; window.scrollTo(0, 0); render(); }

async function render() {
  try {
    if (st.tela === 'resumo') await telaResumo();
    else if (st.tela === 'lista') await telaLista();
    else if (st.tela === 'lancar') telaLancar();
    else if (st.tela === 'faturas') await telaFaturas();
    else if (st.tela === 'ajustes') telaAjustes();
  } catch (e) {
    console.error(e);
    casca('Ops', `<div class="card"><p>Não foi possível carregar os dados.</p><p class="erro">${esc(e.message)}</p>
      <button class="botao" onclick="location.reload()">Tentar de novo</button></div>`, false);
  }
}

// ------------------------------------------------------------------ dados
async function dadosMes(mes) {
  const prox = u.addMeses(mes, 1);
  const [doMes, cartaoMes, faturas] = await Promise.all([
    db.list('lancamentos', { gte: { data: mes }, lt: { data: prox } }),
    db.list('lancamentos', { eq: { forma: 'cartao', fatura_mes: mes } }),
    db.list('faturas', { eq: { mes } })
  ]);
  return { doMes, cartaoMes, faturas };
}
function resumoFaturas(cartaoMes, faturas, mes) {
  return st.cartoes
    .filter(c => c.ativo || cartaoMes.some(l => l.cartao_id === c.id))
    .map(c => {
      const itens = cartaoMes.filter(l => l.cartao_id === c.id).sort((a, b) => a.data.localeCompare(b.data));
      const reg = faturas.find(f => f.cartao_id === c.id) || null;
      const calculado = u.soma(itens, l => (l.estorno || l.antecipado) ? -Number(l.valor) : Number(l.valor));
      const banco = reg && reg.valor_banco != null ? reg.valor_banco : null;
      const fechaEm = u.diaNoMes(u.mesFechamento(mes, c), c.dia_fechamento);
      const venceEm = u.diaNoMes(mes, c.dia_vencimento);
      const temAbatimento = itens.some(l => l.estorno || l.antecipado);
      const bancoVelho = temAbatimento && banco != null && banco > calculado + 0.009;
      const usado = banco == null || bancoVelho ? calculado : banco;
      const plano = parcelasDa(reg);
      const status = plano.length ? 'parcial' : (reg && reg.paga ? 'paga' : (u.hojeISO() >= fechaEm ? 'fechada' : 'aberta'));
      const saiAgora = plano.length ? Number(reg.valor_pago) : usado;
      return { cartao: c, itens, reg, calculado, banco, bancoVelho, usado, saiAgora, plano, fechaEm, venceEm, status };
    });
}
function parcelasDa(reg) {
  if (!reg || !(Number(reg.parcelado_vezes) >= 2) || !reg.parcelado_inicio) return [];
  const n = Number(reg.parcelado_vezes);
  const inicio = u.mesDe(String(reg.parcelado_inicio));
  const lista = Array.isArray(reg.parcelado_valores) ? reg.parcelado_valores.map(Number) : [];
  const vals = lista.length === n && lista.every(v => v > 0) ? lista : (reg.parcelado_resto == null ? [] : u.dividir(Number(reg.parcelado_resto), n));
  if (!vals.length) return [];
  return vals.map((v, i) => ({
    mes: u.addMeses(inicio, i), valor: v, i: i + 1, n,
    cartao_id: reg.cartao_id, origem: u.mesDe(String(reg.mes))
  }));
}
async function salvarFatura(cartaoId, mes, patch) {
  const [reg] = await db.list('faturas', { eq: { cartao_id: cartaoId, mes } });
  if (reg) return db.update('faturas', reg.id, patch);
  return (await db.insert('faturas', [{ cartao_id: cartaoId, mes, ...patch }]))[0];
}
async function acertarParcelas(fats) {
  let mudou = false;
  for (const f of fats) {
    const reg = f.reg;
    if (!reg || reg.valor_pago == null || !(Number(reg.parcelado_vezes) >= 2)) continue;
    if (Array.isArray(reg.parcelado_valores) && reg.parcelado_valores.length) continue;
    const resto = Math.round((f.usado - Number(reg.valor_pago)) * 100) / 100;
    const atual = reg.parcelado_resto == null ? null : Number(reg.parcelado_resto);
    if (!(resto > 0)) {
      await db.update('faturas', reg.id, { parcelado_resto: null, parcelado_vezes: null, parcelado_inicio: null });
      mudou = true;
    } else if (atual == null || Math.round(atual * 100) !== Math.round(resto * 100)) {
      await db.update('faturas', reg.id, { parcelado_resto: resto });
      mudou = true;
    }
  }
  return mudou;
}

/** Monta as linhas a gravar para um lançamento (gera as parcelas do cartão). */
function montarLinhas(f) {
  const base = { tipo: f.tipo, data: f.data, descricao: f.descricao, categoria_id: f.categoria_id || null, recorrente_id: f.recorrente_id || null };
  if (f.antecipado && f.tipo === 'saida' && f.forma === 'cartao') {
    const c = cartao(f.cartao_id);
    const fatura = f.fatura_mes ? u.mesDe(String(f.fatura_mes)) : u.mesFatura(f.data, c);
    return [{ ...base, valor: f.valor, forma: 'cartao', cartao_id: c.id, fatura_mes: fatura,
      compra_id: null, parcela: 1, total_parcelas: 1, estorno: false, antecipado: true }];
  }
  if (f.estorno && f.tipo === 'saida' && f.forma === 'cartao') {
    const c = cartao(f.cartao_id);
    const fatura = f.fatura_mes ? u.mesDe(String(f.fatura_mes)) : u.mesFatura(f.data, c);
    return [{ ...base, valor: f.valor, forma: 'cartao', cartao_id: c.id, fatura_mes: fatura,
      compra_id: null, parcela: 1, total_parcelas: 1, estorno: true }];
  }
  if (f.tipo === 'saida' && f.forma === 'cartao') {
    const c = cartao(f.cartao_id);
    const m0 = u.mesFatura(f.data, c);
    const n = Math.max(1, Number(f.parcelas) || 1);
    const compra_id = uuid();
    return u.dividir(f.valor, n).map((v, i) => ({
      ...base, valor: v, forma: 'cartao', cartao_id: c.id, fatura_mes: u.addMeses(m0, i),
      compra_id, parcela: i + 1, total_parcelas: n, estorno: false
    }));
  }
  return [{ ...base, valor: f.valor, forma: f.tipo === 'entrada' ? (f.forma === 'cartao' ? 'pix' : f.forma) : f.forma,
    cartao_id: null, fatura_mes: null, compra_id: null, parcela: 1, total_parcelas: 1, estorno: false }];
}

// ------------------------------------------------------------------ RESUMO
async function telaResumo() {
  const mes = st.mes;
  const [{ doMes, cartaoMes, faturas }, futuras, todasFaturas] = await Promise.all([
    dadosMes(mes),
    db.list('lancamentos', { eq: { forma: 'cartao' }, gte: { fatura_mes: u.addMeses(mes, 1) }, lt: { fatura_mes: u.addMeses(mes, 7) } }),
    db.list('faturas')
  ]);
  const entradas = doMes.filter(l => l.tipo === 'entrada');
  const vista = doMes.filter(l => l.tipo === 'saida' && l.forma !== 'cartao');
  const pagouAntes = doMes.filter(l => l.antecipado);
  const fats = resumoFaturas(cartaoMes, faturas, mes);
  if (await acertarParcelas(fats)) return render();
  const doParcelamento = todasFaturas.flatMap(parcelasDa);
  const neste = doParcelamento.filter(p => p.mes === mes);
  const totEnt = u.soma(entradas);
  const totFat = u.soma(fats, f => f.saiAgora);
  const totParc = u.soma(neste, p => p.valor);
  const totSai = Math.round((u.soma(vista) + totFat + totParc + u.soma(pagouAntes)) * 100) / 100;
  const saldo = Math.round((totEnt - totSai) * 100) / 100;

  // por categoria (no mês em que o dinheiro sai)
  const porCat = {};
  for (const l of [...vista, ...cartaoMes]) {
    if (l.antecipado) continue;
    const v = l.estorno ? -Number(l.valor) : Number(l.valor);
    porCat[l.categoria_id || ''] = (porCat[l.categoria_id || ''] || 0) + v;
  }
  const cats = Object.entries(porCat).map(([id, v]) => ({ id, v: Math.round(v * 100) / 100 })).sort((a, b) => b.v - a.v);
  const maxCat = cats.length ? cats[0].v : 1;

  // fixos ainda não lançados
  const pendentes = st.recorrentes.filter(r => r.ativo && !doMes.some(l => l.recorrente_id === r.id));

  // parcelas futuras por mês
  const meses = Array.from({ length: 6 }, (_, i) => u.addMeses(mes, i + 1));
  const futPorMes = meses.map(m => ({
    m,
    v: Math.round((u.soma(futuras.filter(l => l.fatura_mes === m)) + u.soma(doParcelamento.filter(p => p.mes === m), p => p.valor)) * 100) / 100
  })).filter(x => x.v > 0);

  const partes = st.potes.length ? (() => {
    const { usado, sem } = usoPotes(vista, cartaoMes, neste, pagouAntes);
    return st.potes.map(p => {
      const meta = Math.round(totEnt * Number(p.pct) / 100 * 100) / 100;
      const gasto = Math.max(0, usado[p.id] || 0);
      const passou = totEnt > 0 && gasto > meta + 0.009;
      const pctUso = meta > 0 ? Math.min(100, gasto / meta * 100) : (gasto > 0 ? 100 : 0);
      return { p, meta, gasto, passou, pctUso, acima: Math.round((gasto - meta) * 100) / 100 };
    }).concat(sem > 0.009 ? [{ sem }] : []);
  })() : [];
  const passou = partes.filter(x => x.passou);

  casca('Resumo', `
    ${pendentes.length ? `<div class="aviso info"><span><b>${pendentes.length}</b> lançamento(s) fixo(s) ainda não lançado(s) neste mês.</span>
      <button class="botao pq" id="b-fixos">Lançar</button></div>` : ''}
    ${passou.map(x => `<div class="aviso"><b>${esc(x.p.nome)}</b> passou do objetivo. A meta era ${dinheiro(x.meta)} e já foi ${dinheiro(x.gasto)}.</div>`).join('')}
    <div class="kpis">
      <div class="kpi"><div class="rot">Entradas</div><div class="val pos">${dinheiro(totEnt)}</div></div>
      <div class="kpi"><div class="rot">Saídas</div><div class="val neg">${dinheiro(totSai)}</div></div>
      <div class="kpi saldo"><div class="rot">Sobra no mês</div><div class="val ${saldo >= 0 ? 'pos' : 'neg'}">${dinheiro(saldo)}</div></div>
    </div>
    <div class="grade-2">
      <div>
        <div class="card">
          <h2>Para onde foi o dinheiro</h2>
          <div class="linha"><div class="info"><div class="tit">À vista (Pix, dinheiro, débito)</div></div><div class="valor">${dinheiro(u.soma(vista))}</div></div>
          ${pagouAntes.map(l => {
            const c = cartao(l.cartao_id);
            return `<div class="linha">
              <span class="bolinha" style="background:${c ? c.cor : '#999'}"></span>
              <div class="info"><div class="tit">${esc(l.descricao)}</div>
                <div class="sub">pagou antes de fechar${c ? ' · ' + esc(c.nome) : ''}</div></div>
              <div class="valor">${dinheiro(l.valor)}</div>
            </div>`;
          }).join('')}
          ${fats.map(f => `
            <div class="linha clicavel" data-ir="faturas">
              <span class="bolinha" style="background:${f.cartao.cor}"></span>
              <div class="info"><div class="tit">Fatura ${esc(f.cartao.nome)}</div>
                <div class="sub">vence ${u.ddmm(f.venceEm)} · <span class="status ${f.status}">${f.status === 'parcial' ? 'parcelada' : f.status}</span>${f.plano.length ? ` · pagou ${dinheiro(f.saiAgora)} agora` : (f.banco != null ? ' · valor do banco' : '')}</div></div>
              <div class="valor">${dinheiro(f.saiAgora)}</div>
            </div>`).join('')}
          ${neste.map(p => {
            const c = cartao(p.cartao_id);
            return `<div class="linha">
              <span class="bolinha" style="background:${c ? c.cor : '#999'}"></span>
              <div class="info"><div class="tit">Parcela ${p.i}/${p.n}${c ? ' · ' + esc(c.nome) : ''}</div>
                <div class="sub">resto da fatura de ${u.nomeMes(p.origem)}</div></div>
              <div class="valor">${dinheiro(p.valor)}</div>
            </div>`;
          }).join('')}
        </div>
        ${futPorMes.length ? `<div class="card"><h2>Parcelas já comprometidas</h2>
          ${futPorMes.map(x => `<div class="linha"><div class="info"><div class="tit" style="text-transform:capitalize">${u.nomeMes(x.m)}</div></div><div class="valor">${dinheiro(x.v)}</div></div>`).join('')}
        </div>` : ''}
      </div>
      <div class="card">
        <h2>Gastos por categoria</h2>
        ${cats.length ? cats.map(c => `
          <div style="margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(nomeCat(c.id || null))}</span><b style="font-variant-numeric:tabular-nums">${dinheiro(c.v)}</b></div>
            <div class="barra"><div style="width:${Math.max(2, c.v / maxCat * 100)}%;background:${corCat(c.id || null)}"></div></div>
          </div>`).join('') : '<div class="vazio">Nenhum gasto neste mês.</div>'}
        ${cats.length ? '<div class="dica">Compras no cartão contam no mês em que a fatura vence.</div>' : ''}
      </div>
    </div>
    <div class="card">
      <h2>Partes da renda</h2>
      ${!st.potes.length ? '<div class="vazio">As partes ainda não estão no banco.</div>' : !totEnt ? '<div class="dica">Lance as entradas do mês para ver a meta de cada parte.</div>' : ''}
      ${partes.filter(x => x.p).map(x => `
        <div style="margin-bottom:14px">
          <div style="display:flex;justify-content:space-between;gap:8px">
            <span><span class="bolinha" style="background:${x.p.cor};display:inline-block;width:8px;height:8px;border-radius:99px;margin-right:6px"></span>${esc(x.p.nome)} · ${x.p.pct}%</span>
            <b style="font-variant-numeric:tabular-nums">${dinheiro(x.gasto)}</b>
          </div>
          <div class="sub" style="color:var(--suave);font-size:.8rem">meta ${dinheiro(x.meta)}${x.passou ? ` · passou ${dinheiro(x.acima)}` : ''}</div>
          <div class="barra"><div style="width:${Math.max(x.gasto ? 2 : 0, x.pctUso)}%;background:${x.passou ? '#dc2626' : x.p.cor}"></div></div>
        </div>`).join('')}
      ${partes.some(x => x.sem) ? `<div class="dica">Tem gasto sem parte: ${dinheiro(partes.find(x => x.sem).sem)}. Em Ajustes, escolha a parte de cada categoria.</div>` : ''}
      ${st.potes.length ? '<div class="dica">A meta é a porcentagem das entradas. Parcelas da fatura entram em Parcelas e dívidas.</div>' : ''}
    </div>`);

  $$('[data-ir]').forEach(el => el.onclick = () => irPara(el.dataset.ir));
  const bf = $('#b-fixos');
  if (bf) bf.onclick = () => lancarFixos(pendentes);
}

async function lancarFixos(pendentes) {
  const linhas = pendentes.flatMap(r => {
    if (r.forma === 'cartao' && !cartao(r.cartao_id)) return [];
    return montarLinhas({ tipo: r.tipo, data: u.diaNoMes(st.mes, r.dia), descricao: r.descricao, categoria_id: r.categoria_id,
      valor: r.valor, forma: r.forma, cartao_id: r.cartao_id, parcelas: 1, recorrente_id: r.id });
  });
  await tentar(() => db.insert('lancamentos', linhas));
  toast(`${linhas.length} lançamento(s) fixo(s) adicionados`);
  render();
}

// ------------------------------------------------------------------ LISTA
async function telaLista() {
  const { doMes } = await dadosMes(st.mes);
  // compras parceladas aparecem uma vez (no mês da compra), com o total
  const grupos = new Map();
  for (const l of doMes) {
    const k = l.compra_id || l.id;
    if (!grupos.has(k)) grupos.set(k, { ...l, total: 0, n: 0 });
    const g = grupos.get(k); g.total += l.valor; g.n++;
  }
  // parcelas de compras feitas neste mês podem ter caído em meses fora da consulta: buscar o total real
  const parcelados = [...grupos.values()].filter(g => g.compra_id && g.total_parcelas > g.n);
  if (parcelados.length) {
    const todas = await db.list('lancamentos', { in: { compra_id: parcelados.map(g => g.compra_id) } });
    for (const g of parcelados) g.total = u.soma(todas.filter(l => l.compra_id === g.compra_id));
  }
  let itens = [...grupos.values()].map(g => ({ ...g, total: Math.round(g.total * 100) / 100 }));
  const f = st.filtro;
  if (f === 'entrada' || f === 'saida') itens = itens.filter(l => l.tipo === f);
  else if (f === 'vista') itens = itens.filter(l => l.tipo === 'saida' && l.forma !== 'cartao');
  else if (f !== 'todos') itens = itens.filter(l => l.cartao_id === f);
  itens.sort((a, b) => b.data.localeCompare(a.data) || (b.criado_em || '').localeCompare(a.criado_em || ''));

  const filtros = [['todos', 'Todos'], ['entrada', 'Entradas'], ['saida', 'Saídas'], ['vista', 'À vista'],
    ...st.cartoes.filter(c => c.ativo).map(c => [c.id, c.nome])];
  let html = '', diaAtual = '';
  for (const l of itens) {
    if (l.data !== diaAtual) { diaAtual = l.data; html += `<div class="dia">${u.nomeDia(l.data)}</div>`; }
    const parc = l.estorno ? ' · estorno' : (l.antecipado ? ' · pagou antes' : (l.total_parcelas > 1 ? ` · ${l.total_parcelas}x de ${dinheiro(l.valor)}` : ''));
    html += `<div class="linha clicavel" data-id="${l.id}">
      <span class="bolinha" style="background:${corCat(l.categoria_id)}"></span>
      <div class="info"><div class="tit">${esc(l.descricao)}</div><div class="sub">${esc(nomeCat(l.categoria_id))} · ${esc(formaRot(l))}${parc}</div></div>
      <div class="valor ${l.tipo === 'entrada' || l.estorno ? 'pos' : ''}">${l.estorno ? '−' : (l.tipo === 'entrada' ? '+' : '−')} ${dinheiro(l.total)}</div></div>`;
  }
  const totE = u.soma(itens.filter(l => l.tipo === 'entrada'), l => l.total);
  const totS = u.soma(itens.filter(l => l.tipo === 'saida' && !l.estorno), l => l.total);

  casca('Lançamentos', `
    <div class="filtros">${filtros.map(([id, rot]) => `<button class="chip ${f === id ? 'on' : ''}" data-f="${id}">${esc(rot)}</button>`).join('')}</div>
    <div class="card">
      <div class="dica" style="margin:0 0 4px">Compras feitas em ${u.nomeMes(st.mes)}${totE ? ` · entradas <b class="pos">${dinheiro(totE)}</b>` : ''}${totS ? ` · saídas <b>${dinheiro(totS)}</b>` : ''}</div>
      ${html || '<div class="vazio">Nenhum lançamento neste mês.</div>'}
    </div>`);
  $$('[data-f]').forEach(b => b.onclick = () => { st.filtro = b.dataset.f; render(); });
  $$('[data-id]').forEach(el => el.onclick = () => editarLancamento(itens.find(l => l.id === el.dataset.id)));
}

async function editarLancamento(l) {
  let valor = l.valor, ids = [l.id];
  if (l.compra_id) {
    const grupo = await db.list('lancamentos', { eq: { compra_id: l.compra_id } });
    valor = u.soma(grupo); ids = grupo.map(g => g.id);
  }
  st.form = {
    editando: ids, tipo: l.tipo, valor, descricao: l.descricao, categoria_id: l.categoria_id, data: l.data,
    forma: l.forma, cartao_id: l.cartao_id, parcelas: l.total_parcelas || 1, recorrente_id: l.recorrente_id,
    estorno: !!l.estorno, antecipado: !!l.antecipado, fatura_mes: l.fatura_mes || null
  };
  irPara('lancar');
}

// ------------------------------------------------------------------ LANÇAR
function formNovo() {
  const ult = ls.get('cg_ultima_forma', { forma: 'cartao', cartao_id: null });
  const ativos = cartoesAtivos();
  let forma = ult.forma, cartao_id = ult.cartao_id;
  if (forma === 'cartao' && !ativos.some(c => c.id === cartao_id)) { cartao_id = ativos[0]?.id || null; if (!cartao_id) forma = 'pix'; }
  return { editando: null, tipo: 'saida', valor: null, descricao: '', categoria_id: null, data: u.hojeISO(), forma, cartao_id, parcelas: 1, estorno: false, antecipado: false, fatura_mes: null };
}

function telaLancar() {
  if (!st.form) st.form = formNovo();
  const f = st.form;
  const cats = st.cats.filter(c => c.tipo === f.tipo && (c.ativo || c.id === f.categoria_id));
  const ehCartao = f.tipo === 'saida' && f.forma === 'cartao';
  const c = ehCartao ? cartao(f.cartao_id) : null;

  const textoCartao = () => {
    if (!c || !f.data) return '';
    if (f.estorno) {
      const m0 = f.fatura_mes ? u.mesDe(String(f.fatura_mes)) : u.mesFatura(f.data, c);
      return `Diminui a fatura que vence em <b>${u.nomeMes(m0)}</b>. Não conta como dinheiro que entrou.`;
    }
    if (f.antecipado) {
      const m0 = f.fatura_mes ? u.mesDe(String(f.fatura_mes)) : u.mesFatura(f.data, c);
      return `Sai da conta neste dia e diminui a fatura que vence em <b>${u.nomeMes(m0)}</b>.`;
    }
    const m0 = u.mesFatura(f.data, c);
    const n = Number(f.parcelas) || 1;
    const vals = !isNaN(f.valor) && f.valor > 0 ? u.dividir(f.valor, n) : null;
    return `Cai na fatura que vence em <b>${u.ddmm(u.diaNoMes(m0, c.dia_vencimento))}/${m0.slice(0, 4)}</b>${
      n > 1 ? `, última parcela em <b>${u.nomeMesCurto(u.addMeses(m0, n - 1))}</b>` : ''}${vals && n > 1 ? ` · ${n}x de <b>${dinheiro(vals[n - 1])}</b>` : ''}`;
  };
  const infoCartao = c ? `<div class="dica" id="info-cartao">${textoCartao()}</div>` : '';

  const formas = f.tipo === 'saida'
    ? [...cartoesAtivos().map(k => ({ k: 'c:' + k.id, rot: k.nome, cor: k.cor })), { k: 'pix', rot: 'Pix' }, { k: 'debito', rot: 'Débito' }, { k: 'dinheiro', rot: 'Dinheiro' }]
    : [];
  const formaSel = ehCartao ? 'c:' + f.cartao_id : f.forma;

  casca(f.editando ? 'Editar lançamento' : 'Novo lançamento', `
    <form class="card" id="f-lanc" style="max-width:560px" novalidate>
      <div class="seg">
        <button type="button" data-tipo="saida" class="saida ${f.tipo === 'saida' ? 'on' : ''}">Saída</button>
        <button type="button" data-tipo="entrada" class="entrada ${f.tipo === 'entrada' ? 'on' : ''}">Entrada</button>
      </div>
      <label class="campo"><span>${ehCartao && f.parcelas > 1 ? 'Valor total da compra' : 'Valor'}</span>
        <input type="text" inputmode="decimal" name="valor" class="valor-grande" placeholder="0,00" value="${u.valorParaCampo(f.valor)}" autocomplete="off"></label>
      <label class="campo"><span>Descrição</span><input type="text" name="descricao" value="${esc(f.descricao)}" placeholder="${f.estorno ? 'Ex.: Devolução da loja' : (f.antecipado ? 'Ex.: Paguei antes de fechar' : (f.tipo === 'saida' ? 'Ex.: Supermercado' : 'Ex.: Salário'))}" autocomplete="off"></label>
      <div class="campo" style="margin-bottom:14px"><span class="dica" style="display:block;margin:0 0 6px">Categoria</span>
        <div class="chips">${cats.map(k => `<button type="button" class="chip ${f.categoria_id === k.id ? 'on' : ''}" data-cat="${k.id}"><span class="bolinha" style="background:${k.cor}"></span>${esc(k.nome)}</button>`).join('')}</div>
      </div>
      ${formas.length ? `<div class="campo" style="margin-bottom:14px"><span class="dica" style="display:block;margin:0 0 6px">Pagamento</span>
        <div class="chips">${formas.map(x => `<button type="button" class="chip ${formaSel === x.k ? 'on' : ''}" data-forma="${x.k}">${x.cor ? `<span class="bolinha" style="background:${x.cor}"></span>` : ''}${esc(x.rot)}</button>`).join('')}${ehCartao ? `<button type="button" class="chip ${f.estorno ? 'on' : ''}" id="b-estorno">Estorno</button><button type="button" class="chip ${f.antecipado ? 'on' : ''}" id="b-antes">Paguei antes</button>` : ''}</div>
      </div>` : ''}
      <div style="display:grid;grid-template-columns:${ehCartao ? '1fr 1fr' : '1fr'};gap:10px">
        <label class="campo" style="margin:0"><span>Data${f.estorno ? ' do estorno' : (f.antecipado ? ' do pagamento' : (ehCartao ? ' da compra' : ''))}</span><input type="date" name="data" value="${f.data}" required></label>
        ${ehCartao && (f.estorno || f.antecipado) ? `<label class="campo" style="margin:0"><span>Fatura que diminui</span><input type="month" name="fatura" value="${(f.fatura_mes ? u.mesDe(String(f.fatura_mes)) : u.mesFatura(f.data, c)).slice(0, 7)}"></label>` : ''}
        ${ehCartao && !f.estorno && !f.antecipado ? `<label class="campo" style="margin:0"><span>Parcelas</span><select name="parcelas">${Array.from({ length: 24 }, (_, i) => i + 1)
          .map(n => `<option value="${n}" ${Number(f.parcelas) === n ? 'selected' : ''}>${n === 1 ? 'À vista (1x)' : n + 'x'}</option>`).join('')}</select></label>` : ''}
      </div>
      ${infoCartao}
      <div class="erro" id="f-erro" hidden></div>
      <div class="acoes" style="margin-top:18px">
        ${f.editando ? '<button type="button" class="botao perigo" id="b-excluir">Excluir</button>' : ''}
        <button class="botao" id="b-salvar">${f.editando ? 'Salvar' : 'Adicionar'}</button>
      </div>
      ${f.editando ? '<button type="button" class="botao sec bloco" id="b-cancelar" style="margin-top:10px">Cancelar</button>' : ''}
    </form>`, false);

  const form = $('#f-lanc');
  const sync = () => {
    f.valor = u.lerValor(form.valor.value);
    f.descricao = form.descricao.value;
    f.data = form.data.value;
    if (form.parcelas) f.parcelas = Number(form.parcelas.value);
    if (form.fatura) f.fatura_mes = form.fatura.value ? form.fatura.value + '-01' : null;
  };
  $$('[data-tipo]').forEach(b => b.onclick = () => {
    sync(); if (f.tipo !== b.dataset.tipo) { f.tipo = b.dataset.tipo; f.categoria_id = null; f.estorno = false; f.antecipado = false; } telaLancar();
  });
  $$('[data-cat]').forEach(b => b.onclick = () => { sync(); f.categoria_id = f.categoria_id === b.dataset.cat ? null : b.dataset.cat; telaLancar(); });
  $$('[data-forma]').forEach(b => b.onclick = () => {
    sync();
    const k = b.dataset.forma;
    if (k.startsWith('c:')) { f.forma = 'cartao'; f.cartao_id = k.slice(2); } else { f.forma = k; f.cartao_id = null; f.parcelas = 1; f.estorno = false; f.antecipado = false; }
    telaLancar();
  });
  const be = $('#b-estorno');
  if (be) be.onclick = () => {
    sync();
    f.estorno = !f.estorno;
    if (f.estorno) { f.antecipado = false; f.parcelas = 1; if (c && f.data) f.fatura_mes = u.mesFatura(f.data, c); }
    telaLancar();
  };
  const ba = $('#b-antes');
  if (ba) ba.onclick = () => {
    sync();
    f.antecipado = !f.antecipado;
    if (f.antecipado) { f.estorno = false; f.parcelas = 1; if (c && f.data) f.fatura_mes = u.mesFatura(f.data, c); }
    telaLancar();
  };
  form.data.onchange = () => { sync(); telaLancar(); };
  if (form.parcelas) form.parcelas.onchange = () => { sync(); telaLancar(); };
  form.valor.oninput = () => { sync(); const el = $('#info-cartao'); if (el) el.innerHTML = textoCartao(); };
  form.valor.onblur = () => { const v = u.lerValor(form.valor.value); if (!isNaN(v)) form.valor.value = u.valorParaCampo(v); };

  if (!f.editando && f.valor == null) setTimeout(() => form.valor.focus(), 50);

  form.onsubmit = async e => {
    e.preventDefault(); sync();
    const erro = msg => { const el = $('#f-erro'); el.hidden = false; el.textContent = msg; };
    if (isNaN(f.valor) || f.valor <= 0) return erro('Informe um valor maior que zero.');
    if (!f.data) return erro('Informe a data.');
    if (f.tipo === 'saida' && f.forma === 'cartao' && !cartao(f.cartao_id)) return erro('Escolha o cartão.');
    if (f.estorno && !f.fatura_mes) return erro('Escolha a fatura que o estorno diminui.');
    if (f.antecipado && !f.fatura_mes) return erro('Escolha a fatura que esse pagamento diminui.');
    if (!f.descricao.trim()) f.descricao = f.categoria_id ? nomeCat(f.categoria_id) : (f.estorno ? 'Estorno' : (f.antecipado ? 'Paguei antes de fechar' : (f.tipo === 'saida' ? 'Gasto' : 'Entrada')));
    f.descricao = f.descricao.trim();
    const btn = $('#b-salvar'); btn.disabled = true;
    try {
      await tentar(async () => {
        const antigos = f.editando ? await db.list('lancamentos', { in: { id: f.editando } }) : [];
        const linhas = montarLinhas(f);
        await db.insert('lancamentos', linhas);
        if (f.editando) await db.remove('lancamentos', { in: { id: f.editando } });
        const pares = new Map();
        for (const l of [...antigos, ...linhas]) if (l.forma === 'cartao' && l.cartao_id && l.fatura_mes) pares.set(l.cartao_id + l.fatura_mes, [l.cartao_id, l.fatura_mes]);
        for (const [cartaoId, mesFat] of pares.values()) {
          const itens = await db.list('lancamentos', { eq: { forma: 'cartao', cartao_id: cartaoId, fatura_mes: mesFat } });
          const regs = await db.list('faturas', { eq: { cartao_id: cartaoId, mes: mesFat } });
          await acertarParcelas(resumoFaturas(itens, regs, mesFat).filter(x => x.cartao.id === cartaoId));
        }
      });
    } catch { btn.disabled = false; return; }
    if (f.tipo === 'saida') ls.set('cg_ultima_forma', { forma: f.forma, cartao_id: f.cartao_id });
    const editou = !!f.editando;
    toast(editou ? 'Lançamento atualizado' : 'Lançamento adicionado');
    if (editou) { st.form = null; irPara('lista'); }
    else { const tipo = f.tipo; st.form = formNovo(); st.form.tipo = tipo; if (tipo === 'entrada') st.form.forma = 'pix'; telaLancar(); }
  };
  const bx = $('#b-excluir');
  if (bx) bx.onclick = async () => {
    const n = f.editando.length;
    if (!await confirmar(n > 1 ? `Excluir a compra e as ${n} parcelas?` : 'Excluir este lançamento?')) return;
    await tentar(async () => {
      const antigos = await db.list('lancamentos', { in: { id: f.editando } });
      await db.remove('lancamentos', { in: { id: f.editando } });
      const pares = new Map();
      for (const l of antigos) if (l.forma === 'cartao' && l.cartao_id && l.fatura_mes) pares.set(l.cartao_id + l.fatura_mes, [l.cartao_id, l.fatura_mes]);
      for (const [cartaoId, mesFat] of pares.values()) {
        const itens = await db.list('lancamentos', { eq: { forma: 'cartao', cartao_id: cartaoId, fatura_mes: mesFat } });
        const regs = await db.list('faturas', { eq: { cartao_id: cartaoId, mes: mesFat } });
        await acertarParcelas(resumoFaturas(itens, regs, mesFat).filter(x => x.cartao.id === cartaoId));
      }
    }, 'Não foi possível excluir');
    toast('Lançamento excluído'); st.form = null; irPara('lista');
  };
  const bc = $('#b-cancelar');
  if (bc) bc.onclick = () => { st.form = null; irPara('lista'); };
}

// ------------------------------------------------------------------ FATURAS
async function telaFaturas() {
  const mes = st.mes;
  const { cartaoMes, faturas } = await dadosMes(mes);
  const fats = resumoFaturas(cartaoMes, faturas, mes);
  if (await acertarParcelas(fats)) return render();

  casca('Faturas', `
    <div class="dica" style="margin:0 0 12px">Faturas que vencem em <b>${u.nomeMes(mes)}</b>. Use as setas para ver outros meses.</div>
    ${fats.length ? `<div class="grade-2">${fats.map(f => {
      const dif = f.banco != null ? Math.round((f.banco - f.calculado) * 100) / 100 : null;
      return `<div class="card" data-cartao="${f.cartao.id}">
        <div class="fatura-cab"><span class="bolinha" style="background:${f.cartao.cor};width:14px;height:14px"></span>
          <span class="nome">${esc(f.cartao.nome)}</span><span class="status ${f.status}">${f.status === 'parcial' ? 'parcelada' : f.status}</span></div>
        <div class="dica" style="margin:0">Fecha ${u.ddmm(f.fechaEm)} · vence ${u.ddmm(f.venceEm)} · ${f.itens.length} item(ns)</div>
        <div class="fatura-tot">
          <div><div class="rot">Lançado</div><div class="val">${dinheiro(f.calculado)}</div></div>
          <div><div class="rot">Banco</div><input type="text" inputmode="decimal" placeholder="—" data-banco value="${u.valorParaCampo(f.banco)}"></div>
          <div><div class="rot">Diferença</div><div class="val ${dif ? 'neg' : ''}">${dif == null ? '—' : (dif === 0 ? '<span class="pos">OK ✓</span>' : dinheiro(dif))}</div></div>
        </div>
        ${f.bancoVelho ? `<div class="aviso" style="margin:0 0 10px">O valor do banco está maior que a fatura já com o estorno ou o pagamento de antes. Apague o Banco se ele for o total antigo.</div>` : (dif ? `<div class="aviso" style="margin:0 0 10px">${dif > 0 ? 'O banco cobrou mais que a soma: pode ser anuidade, juros, IOF ou alguma compra que faltou lançar.' : 'O banco cobrou menos que a soma: confira se algum lançamento está duplicado ou no cartão errado.'}</div>` : '')}
        ${f.plano.length ? '' : `<button class="botao pq ${f.status === 'paga' ? 'sec' : ''}" data-pagar style="width:100%;margin-bottom:6px">${f.status === 'paga' ? 'Desmarcar pagamento' : 'Marcar como paga'}</button>`}
        ${f.plano.length ? `
          <div class="aviso info" style="margin:0 0 10px">Pagou ${dinheiro(f.reg.valor_pago)} agora. ${f.plano.length} vezes de ${dinheiro(f.plano[0].valor)}, a primeira em ${u.nomeMes(f.plano[0].mes)}.</div>
          <label class="campo"><span>Valor da parcela</span><input type="text" inputmode="decimal" data-parcela value="${u.valorParaCampo(f.plano[0].valor)}"></label>
          <button class="botao pq" data-salvar-valores style="width:100%;margin-bottom:8px">Salvar valor</button>
          <button class="botao pq sec" data-desfazer style="width:100%;margin-bottom:10px">Desfazer parcelamento</button>
        ` : `
          <div class="dica">Pagou só uma parte? Coloca o valor de uma parcela, com os juros. Ele se repete em todas as vezes.</div>
          <div class="fatura-tot">
            <div><div class="rot">Paguei agora</div><input type="text" inputmode="decimal" data-pago placeholder="2500"></div>
            <div><div class="rot">Vezes</div><input type="text" inputmode="numeric" data-vezes placeholder="6"></div>
            <div><div class="rot">1ª parcela</div><input type="month" data-inicio value="${u.addMeses(mes, 1).slice(0, 7)}"></div>
          </div>
          <label class="campo"><span>Valor da parcela</span><input type="text" inputmode="decimal" data-parcela placeholder="com juros"></label>
          <div class="dica" data-previa style="margin-top:0">O mesmo valor entra em cada mês.</div>
          <button class="botao pq sec" data-parcelar style="width:100%;margin-bottom:10px">Lançar parcelas</button>
        `}
        ${f.itens.length ? f.itens.map(l => `
          <div class="linha clicavel" data-id="${l.id}">
            <span class="bolinha" style="background:${corCat(l.categoria_id)}"></span>
            <div class="info"><div class="tit">${esc(l.descricao)}</div>
              <div class="sub">${l.estorno ? 'Estorno · ' : (l.antecipado ? 'Pagou antes · ' : '')}${u.ddmm(l.data)} · ${esc(nomeCat(l.categoria_id))}${l.total_parcelas > 1 ? ` · parcela ${l.parcela}/${l.total_parcelas}` : ''}</div></div>
            <div class="valor ${l.estorno || l.antecipado ? 'pos' : ''}">${l.estorno || l.antecipado ? '− ' : ''}${dinheiro(l.valor)}</div></div>`).join('') : '<div class="vazio">Nenhum lançamento nesta fatura.</div>'}
      </div>`;
    }).join('')}</div>` : '<div class="card vazio">Nenhum cartão cadastrado. Cadastre em Ajustes.</div>'}`);

  $$('[data-cartao]').forEach(card => {
    const id = card.dataset.cartao;
    const f = fats.find(x => x.cartao.id === id);
    const inp = $('[data-banco]', card);
    inp.onchange = async () => {
      const v = inp.value.trim() ? u.lerValor(inp.value) : null;
      if (v != null && isNaN(v)) return toast('Valor inválido');
      await tentar(() => salvarFatura(id, mes, { valor_banco: v }));
      render();
    };
    const bpag = $('[data-pagar]', card);
    if (bpag) bpag.onclick = async () => {
      const paga = f.status !== 'paga';
      await tentar(() => salvarFatura(id, mes, { paga, data_pagamento: paga ? u.hojeISO() : null }));
      toast(paga ? 'Fatura marcada como paga' : 'Pagamento desmarcado');
      render();
    };
    const repetir = vezes => {
      const cada = u.lerValor($('[data-parcela]', card).value);
      if (!(cada > 0) || isNaN(cada)) return null;
      return { cada, vals: Array.from({ length: vezes }, () => cada), resto: Math.round(cada * vezes * 100) / 100 };
    };
    const previa = $('[data-previa]', card);
    const atualizarPrevia = () => {
      if (!previa) return;
      const vezes = Number(String($('[data-vezes]', card).value).replace(/\D/g, ''));
      const inicio = $('[data-inicio]', card).value;
      const r = repetir(vezes);
      if (!(vezes >= 2) || !inicio || !r) { previa.textContent = 'O mesmo valor entra em cada mês.'; return; }
      const fim = u.addMeses(inicio + '-01', vezes - 1);
      previa.textContent = `${vezes} vezes de ${dinheiro(r.cada)}, de ${u.nomeMes(inicio + '-01')} até ${u.nomeMes(fim)}.`;
    };
    if (previa) {
      $('[data-vezes]', card).oninput = atualizarPrevia;
      $('[data-inicio]', card).onchange = atualizarPrevia;
      $('[data-parcela]', card).oninput = atualizarPrevia;
    }
    const bp = $('[data-parcelar]', card);
    if (bp) bp.onclick = async () => {
      const pago = u.lerValor($('[data-pago]', card).value);
      const vezes = Number(String($('[data-vezes]', card).value).replace(/\D/g, ''));
      const inicio = $('[data-inicio]', card).value;
      const r = repetir(vezes);
      if (!(pago > 0) || isNaN(pago)) return toast('Coloca quanto pagou agora');
      if (!(vezes >= 2 && vezes <= 24)) return toast('Coloca em quantas vezes ficou o resto, de 2 a 24');
      if (!inicio) return toast('Escolhe o mês da primeira parcela');
      if (!r) return toast('Coloca o valor de uma parcela, já com os juros');
      await tentar(() => salvarFatura(id, mes, {
        valor_pago: pago, parcelado_vezes: vezes, parcelado_inicio: inicio + '-01',
        parcelado_resto: r.resto, parcelado_valores: r.vals,
        paga: true, data_pagamento: u.hojeISO()
      }));
      toast('Parcelas lançadas');
      render();
    };
    const bsv = $('[data-salvar-valores]', card);
    if (bsv) bsv.onclick = async () => {
      const vezes = f.plano.length;
      const r = repetir(vezes);
      if (!r) return toast('Coloca o valor de uma parcela, já com os juros');
      await tentar(() => salvarFatura(id, mes, { parcelado_resto: r.resto, parcelado_valores: r.vals }));
      toast('Valor salvo');
      render();
    };
    const bd = $('[data-desfazer]', card);
    if (bd) bd.onclick = async () => {
      if (!await confirmar('Desfazer o parcelamento desta fatura?')) return;
      await tentar(() => salvarFatura(id, mes, {
        valor_pago: null, parcelado_vezes: null, parcelado_inicio: null, parcelado_resto: null, parcelado_valores: null,
        paga: false, data_pagamento: null
      }));
      toast('Parcelamento desfeito');
      render();
    };
    $$('[data-id]', card).forEach(el => el.onclick = () => editarLancamento(f.itens.find(l => l.id === el.dataset.id)));
  });
}

// ------------------------------------------------------------------ AJUSTES
function telaAjustes() {
  const catsE = st.cats.filter(c => c.tipo === 'entrada' && c.ativo);
  const catsS = st.cats.filter(c => c.tipo === 'saida' && c.ativo);
  const linhaCat = c => `<button class="chip" data-cat="${c.id}"><span class="bolinha" style="background:${c.cor}"></span>${esc(c.nome)}</button>`;

  casca('Ajustes', `
    <div class="grade-2">
      <div>
        <div class="card">
          <div class="sec-tit"><h2>Cartões de crédito</h2><button class="botao pq sec" id="n-cartao">+ Novo</button></div>
          ${cartoesAtivos().map(c => `<div class="linha clicavel" data-cartao="${c.id}"><span class="bolinha" style="background:${c.cor}"></span>
            <div class="info"><div class="tit">${esc(c.nome)}</div><div class="sub">Fecha dia ${c.dia_fechamento} · vence dia ${c.dia_vencimento}</div></div></div>`).join('') || '<div class="vazio">Nenhum cartão.</div>'}
        </div>
        <div class="card">
          <div class="sec-tit"><h2>Lançamentos fixos</h2><button class="botao pq sec" id="n-fixo">+ Novo</button></div>
          <div class="dica" style="margin:-4px 0 6px">Salário, aluguel, internet… Todo mês o Resumo oferece lançar com um toque.</div>
          ${st.recorrentes.map(r => `<div class="linha clicavel" data-rec="${r.id}"><span class="bolinha" style="background:${corCat(r.categoria_id)}"></span>
            <div class="info"><div class="tit">${esc(r.descricao)}${r.ativo ? '' : ' <span class="etiqueta">pausado</span>'}</div>
            <div class="sub">Dia ${r.dia} · ${esc(nomeCat(r.categoria_id))} · ${esc(formaRot(r))}</div></div>
            <div class="valor ${r.tipo === 'entrada' ? 'pos' : ''}">${r.tipo === 'entrada' ? '+' : '−'} ${dinheiro(r.valor)}</div></div>`).join('') || '<div class="vazio">Nenhum lançamento fixo.</div>'}
        </div>
      </div>
      <div>
        <div class="card">
          <div class="sec-tit"><h2>Partes da renda</h2></div>
          <div class="dica" style="margin:-4px 0 8px">Cada parte é uma porcentagem das entradas. O Resumo avisa quando o gasto passa.</div>
          ${st.potes.length ? st.potes.map(p => `
            <div class="linha" data-pote="${p.id}" style="align-items:center">
              <span class="bolinha" style="background:${p.cor}"></span>
              <input data-nome value="${esc(p.nome)}" style="flex:1;min-width:0">
              <input data-pct inputmode="numeric" value="${p.pct}" style="width:64px;text-align:right">
              <span>%</span>
            </div>`).join('') + `<div class="dica" id="soma-pct"></div><button type="button" class="botao pq" id="b-potes">Salvar partes</button>
            <div class="dica" style="margin:12px 0 6px">Onde entra cada gasto</div>
            ${catsS.map(c => `<label class="campo"><span>${esc(c.nome)}</span><select data-pote-cat="${c.id}">
              <option value="">Sem parte</option>
              ${st.potes.map(p => `<option value="${p.id}" ${c.pote_id === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}
            </select></label>`).join('')}` : '<div class="vazio">As partes ainda não estão no banco.</div>'}
        </div>
        <div class="card">
          <div class="sec-tit"><h2>Categorias</h2><button class="botao pq sec" id="n-cat">+ Nova</button></div>
          <div class="dica" style="margin:0 0 6px">Saídas</div><div class="chips">${catsS.map(linhaCat).join('')}</div>
          <div class="dica" style="margin:14px 0 6px">Entradas</div><div class="chips">${catsE.map(linhaCat).join('')}</div>
        </div>
        <div class="card">
          <h2>Dados</h2>
          <button class="botao sec bloco" id="b-csv">Exportar tudo para Excel (CSV)</button>
        </div>
        <div class="card">
          <h2>Conta</h2>
          <div class="linha"><div class="info"><div class="tit">${esc(st.user?.email || '')}</div><div class="sub">${MODO_TESTE ? 'Modo teste, sem nuvem' : 'Conectado'}</div></div></div>
          ${MODO_TESTE ? '<button class="botao perigo bloco" id="b-limpar" style="margin-top:8px">Apagar dados de teste</button>'
                       : '<button class="botao sec bloco" id="b-sair" style="margin-top:8px">Sair</button>'}
        </div>
      </div>
    </div>`, false);

  $('#n-cartao').onclick = () => modalCartao();
  $$('[data-cartao]').forEach(el => el.onclick = () => modalCartao(cartao(el.dataset.cartao)));
  $('#n-cat').onclick = () => modalCategoria();
  $$('[data-cat]').forEach(el => el.onclick = () => modalCategoria(cat(el.dataset.cat)));
  const somaPct = () => {
    const el = $('#soma-pct');
    if (!el) return;
    const soma = $$('[data-pote]').reduce((s, linha) => s + (Number($('[data-pct]', linha).value) || 0), 0);
    el.textContent = soma === 100 ? 'Soma 100%.' : `Soma ${soma}%. O ideal é fechar 100%.`;
  };
  $$('[data-pct]').forEach(el => el.oninput = somaPct);
  somaPct();
  const bp = $('#b-potes');
  if (bp) bp.onclick = async () => {
    const linhas = $$('[data-pote]');
    for (const linha of linhas) {
      const pct = Number(String($('[data-pct]', linha).value).replace(',', '.'));
      const nome = $('[data-nome]', linha).value.trim();
      if (!nome || !(pct >= 0 && pct <= 100)) return toast('Cada parte precisa de nome e uma porcentagem de 0 a 100');
    }
    await tentar(async () => {
      for (const linha of linhas) {
        const pct = Number(String($('[data-pct]', linha).value).replace(',', '.'));
        await db.update('potes', linha.dataset.pote, { nome: $('[data-nome]', linha).value.trim(), pct });
      }
    });
    await carregarBase();
    toast('Partes salvas');
    render();
  };
  $$('[data-pote-cat]').forEach(el => el.onchange = async () => {
    await tentar(() => db.update('categorias', el.dataset.poteCat, { pote_id: el.value || null }));
    await carregarBase();
    toast('Categoria atualizada');
  });
  $('#n-fixo').onclick = () => modalFixo();
  $$('[data-rec]').forEach(el => el.onclick = () => modalFixo(st.recorrentes.find(r => r.id === el.dataset.rec)));
  $('#b-csv').onclick = exportarCSV;
  const sair = $('#b-sair');
  if (sair) sair.onclick = async () => { await db.signOut(); st.user = null; telaLogin(); };
  const limpar = $('#b-limpar');
  if (limpar) limpar.onclick = async () => {
    if (!await confirmar('Apagar todos os dados de teste?', 'Apagar')) return;
    Object.keys(localStorage).filter(k => k.startsWith('cg_')).forEach(k => localStorage.removeItem(k));
    location.reload();
  };
}

const CORES = ['#7c3aed', '#db2777', '#0ea5e9', '#f97316', '#16a34a', '#eab308', '#ef4444', '#6366f1', '#14b8a6', '#64748b'];
const seletorCor = atual => `<div class="chips">${CORES.map(c => `<button type="button" class="chip ${c === atual ? 'on' : ''}" data-cor="${c}" aria-label="cor ${c}" style="padding:7px"><span class="bolinha" style="background:${c};width:18px;height:18px"></span></button>`).join('')}</div>`;
function ligarCor(m, obj) {
  $$('[data-cor]', m).forEach(b => b.onclick = () => { obj.cor = b.dataset.cor; $$('[data-cor]', m).forEach(x => x.classList.toggle('on', x === b)); });
}

function modalCartao(c) {
  const o = { cor: c?.cor || CORES[st.cartoes.length % CORES.length] };
  abrirModal(c ? 'Editar cartão' : 'Novo cartão', `
    <form id="mf">
      <label class="campo"><span>Nome</span><input type="text" name="nome" value="${esc(c?.nome || '')}" placeholder="Ex.: Nubank" required></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <label class="campo"><span>Dia do fechamento</span><input type="number" name="fech" min="1" max="31" value="${c?.dia_fechamento || ''}" required></label>
        <label class="campo"><span>Dia do vencimento</span><input type="number" name="venc" min="1" max="31" value="${c?.dia_vencimento || ''}" required></label>
      </div>
      <div class="dica" style="margin:-6px 0 14px">Compras feitas no dia do fechamento ou depois entram na fatura seguinte.</div>
      <div class="campo"><span class="dica" style="display:block;margin:0 0 6px">Cor</span>${seletorCor(o.cor)}</div>
      <div class="acoes" style="margin-top:16px">${c ? '<button type="button" class="botao perigo" id="m-del">Remover</button>' : ''}<button class="botao">Salvar</button></div>
    </form>`, (m, fechar) => {
    ligarCor(m, o);
    $('#mf', m).onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const dados = { nome: fd.get('nome').trim(), dia_fechamento: Number(fd.get('fech')), dia_vencimento: Number(fd.get('venc')), cor: o.cor };
      if (!dados.nome || !(dados.dia_fechamento >= 1 && dados.dia_fechamento <= 31) || !(dados.dia_vencimento >= 1 && dados.dia_vencimento <= 31)) return toast('Preencha nome e dias (1 a 31)');
      await tentar(() => c ? db.update('cartoes', c.id, dados) : db.insert('cartoes', [{ ...dados, ativo: true }]));
      fechar(); await carregarBase(); render(); toast('Cartão salvo');
    };
    const del = $('#m-del', m);
    if (del) del.onclick = async () => {
      if (!await confirmar(`Remover ${c.nome}? Os lançamentos antigos continuam guardados.`, 'Remover')) return;
      await tentar(() => db.update('cartoes', c.id, { ativo: false }));
      fechar(); await carregarBase(); render();
    };
  });
}

function modalCategoria(c) {
  const o = { cor: c?.cor || CORES[st.cats.length % CORES.length], tipo: c?.tipo || 'saida' };
  abrirModal(c ? 'Editar categoria' : 'Nova categoria', `
    <form id="mf">
      ${c ? '' : `<div class="seg"><button type="button" data-t="saida" class="saida on">Saída</button><button type="button" data-t="entrada" class="entrada">Entrada</button></div>`}
      <label class="campo"><span>Nome</span><input type="text" name="nome" value="${esc(c?.nome || '')}" required></label>
      ${o.tipo === 'saida' && st.potes.length ? `<label class="campo"><span>Parte da renda</span><select name="pote_id">
        <option value="">Sem parte</option>
        ${st.potes.map(p => `<option value="${p.id}" ${c?.pote_id === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}
      </select></label>` : ''}
      <div class="campo"><span class="dica" style="display:block;margin:0 0 6px">Cor</span>${seletorCor(o.cor)}</div>
      <div class="acoes" style="margin-top:16px">${c ? '<button type="button" class="botao perigo" id="m-del">Remover</button>' : ''}<button class="botao">Salvar</button></div>
    </form>`, (m, fechar) => {
    ligarCor(m, o);
    $$('[data-t]', m).forEach(b => b.onclick = () => { o.tipo = b.dataset.t; $$('[data-t]', m).forEach(x => x.classList.toggle('on', x === b)); });
    $('#mf', m).onsubmit = async e => {
      e.preventDefault();
      const nome = new FormData(e.target).get('nome').trim();
      if (!nome) return;
      const pote_id = o.tipo === 'saida' && e.target.pote_id ? (e.target.pote_id.value || null) : null;
      const dados = { nome, cor: o.cor, ...(o.tipo === 'saida' ? { pote_id } : {}) };
      await tentar(() => c ? db.update('categorias', c.id, dados) : db.insert('categorias', [{ ...dados, tipo: o.tipo, ativo: true }]));
      fechar(); await carregarBase(); render(); toast('Categoria salva');
    };
    const del = $('#m-del', m);
    if (del) del.onclick = async () => {
      if (!await confirmar(`Remover a categoria ${c.nome}? Os lançamentos antigos continuam com ela.`, 'Remover')) return;
      await tentar(() => db.update('categorias', c.id, { ativo: false }));
      fechar(); await carregarBase(); render();
    };
  });
}

function modalFixo(r) {
  const o = { tipo: r?.tipo || 'saida' };
  const opcoesCat = tipo => `<option value="">Sem categoria</option>` + st.cats.filter(c => c.tipo === tipo && c.ativo)
    .map(c => `<option value="${c.id}" ${r?.categoria_id === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
  const opcoesForma = () => [...cartoesAtivos().map(c => [`c:${c.id}`, c.nome]), ['pix', 'Pix'], ['debito', 'Débito'], ['dinheiro', 'Dinheiro']]
    .map(([k, rot]) => `<option value="${k}" ${(r ? (r.forma === 'cartao' ? 'c:' + r.cartao_id : r.forma) : 'pix') === k ? 'selected' : ''}>${esc(rot)}</option>`).join('');
  abrirModal(r ? 'Editar lançamento fixo' : 'Novo lançamento fixo', `
    <form id="mf">
      <div class="seg"><button type="button" data-t="saida" class="saida ${o.tipo === 'saida' ? 'on' : ''}">Saída</button><button type="button" data-t="entrada" class="entrada ${o.tipo === 'entrada' ? 'on' : ''}">Entrada</button></div>
      <label class="campo"><span>Descrição</span><input type="text" name="descricao" value="${esc(r?.descricao || '')}" placeholder="Ex.: Aluguel" required></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <label class="campo"><span>Valor</span><input type="text" inputmode="decimal" name="valor" value="${u.valorParaCampo(r?.valor)}" required></label>
        <label class="campo"><span>Dia do mês</span><input type="number" name="dia" min="1" max="31" value="${r?.dia || ''}" required></label>
      </div>
      <label class="campo"><span>Categoria</span><select name="categoria_id">${opcoesCat(o.tipo)}</select></label>
      <label class="campo" id="c-forma" ${o.tipo === 'entrada' ? 'hidden' : ''}><span>Pagamento</span><select name="forma">${opcoesForma()}</select></label>
      ${r ? `<label style="display:flex;gap:8px;align-items:center;margin-bottom:14px"><input type="checkbox" name="ativo" ${r.ativo ? 'checked' : ''}> Ativo</label>` : ''}
      <div class="acoes" style="margin-top:10px">${r ? '<button type="button" class="botao perigo" id="m-del">Excluir</button>' : ''}<button class="botao">Salvar</button></div>
    </form>`, (m, fechar) => {
    const form = $('#mf', m);
    $$('[data-t]', m).forEach(b => b.onclick = () => {
      o.tipo = b.dataset.t; $$('[data-t]', m).forEach(x => x.classList.toggle('on', x === b));
      form.categoria_id.innerHTML = opcoesCat(o.tipo); $('#c-forma', m).hidden = o.tipo === 'entrada';
    });
    form.onsubmit = async e => {
      e.preventDefault();
      const valor = u.lerValor(form.valor.value), dia = Number(form.dia.value);
      if (isNaN(valor) || valor <= 0 || !(dia >= 1 && dia <= 31) || !form.descricao.value.trim()) return toast('Preencha descrição, valor e dia');
      const fk = o.tipo === 'entrada' ? 'pix' : form.forma.value;
      const dados = { tipo: o.tipo, descricao: form.descricao.value.trim(), valor, dia, categoria_id: form.categoria_id.value || null,
        forma: fk.startsWith('c:') ? 'cartao' : fk, cartao_id: fk.startsWith('c:') ? fk.slice(2) : null,
        ativo: r ? form.ativo.checked : true };
      await tentar(() => r ? db.update('recorrentes', r.id, dados) : db.insert('recorrentes', [dados]));
      fechar(); await carregarBase(); render(); toast('Lançamento fixo salvo');
    };
    const del = $('#m-del', m);
    if (del) del.onclick = async () => {
      if (!await confirmar(`Excluir o fixo "${r.descricao}"? O que já foi lançado continua.`)) return;
      await tentar(() => db.remove('recorrentes', { eq: { id: r.id } }));
      fechar(); await carregarBase(); render();
    };
  });
}

async function exportarCSV() {
  const todos = await tentar(() => db.list('lancamentos'), 'Erro ao exportar');
  todos.sort((a, b) => a.data.localeCompare(b.data));
  const q = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const linhas = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Pagamento', 'Parcela', 'Mês da fatura', 'Valor'].join(';')];
  for (const l of todos) {
    linhas.push([u.ddmm(l.data) + '/' + l.data.slice(0, 4), l.estorno ? 'Estorno' : (l.antecipado ? 'Pagou antes' : (l.tipo === 'entrada' ? 'Entrada' : 'Saída')), q(l.descricao), q(nomeCat(l.categoria_id)),
      q(formaRot(l)), l.total_parcelas > 1 ? `${l.parcela}/${l.total_parcelas}` : '', l.fatura_mes ? l.fatura_mes.slice(5, 7) + '/' + l.fatura_mes.slice(0, 4) : '',
      String(l.valor.toFixed(2)).replace('.', ',')].join(';'));
  }
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `gastos-${u.hojeISO()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

iniciar();
