// Camada de dados: Supabase (online) ou localStorage (modo teste).
// Interface única: auth + list/insert/update/remove.

const cfg = window.APP_CONFIG || {};
export const MODO_TESTE = !(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
export { uuid };

function aplicaFiltros(rows, f = {}) {
  let out = rows;
  for (const [k, v] of Object.entries(f.eq || {})) out = out.filter(r => r[k] === v);
  for (const [k, v] of Object.entries(f.neq || {})) out = out.filter(r => r[k] !== v);
  for (const [k, v] of Object.entries(f.gte || {})) out = out.filter(r => r[k] != null && r[k] >= v);
  for (const [k, v] of Object.entries(f.lt || {})) out = out.filter(r => r[k] != null && r[k] < v);
  for (const [k, v] of Object.entries(f.in || {})) out = out.filter(r => v.includes(r[k]));
  return out;
}

// ---------------------------------------------------------------- modo teste
function criaLocal() {
  const chave = t => 'cg_' + t;
  const ler = t => { try { return JSON.parse(localStorage.getItem(chave(t)) || '[]'); } catch { return []; } };
  const gravar = (t, rows) => localStorage.setItem(chave(t), JSON.stringify(rows));

  if (!localStorage.getItem('cg_semeado')) {
    const cats = [
      ['Salário','entrada','#16a34a'],['Extra','entrada','#22c55e'],['Outras entradas','entrada','#4ade80'],
      ['Mercado','saida','#f97316'],['Casa','saida','#0ea5e9'],['Contas fixas','saida','#6366f1'],
      ['Transporte','saida','#eab308'],['Saúde','saida','#ef4444'],['Lazer','saida','#ec4899'],
      ['Compras','saida','#8b5cf6'],['Outros','saida','#64748b']
    ].map(([nome, tipo, cor]) => ({ id: uuid(), nome, tipo, cor, ativo: true }));
    gravar('categorias', cats);
    gravar('cartoes', [
      { id: uuid(), nome: 'Cartão 1', dia_fechamento: 25, dia_vencimento: 5, cor: '#7c3aed', ativo: true },
      { id: uuid(), nome: 'Cartão 2', dia_fechamento: 3, dia_vencimento: 10, cor: '#db2777', ativo: true }
    ]);
    localStorage.setItem('cg_semeado', '1');
  }

  return {
    async getUser() { return { email: 'modo-teste@local' }; },
    async signIn() { return { email: 'modo-teste@local' }; },
    async signOut() {},
    async list(t, f) { return aplicaFiltros(ler(t), f); },
    async insert(t, rows) {
      const arr = Array.isArray(rows) ? rows : [rows];
      const novos = arr.map(r => ({ id: uuid(), criado_em: new Date().toISOString(), ...r }));
      gravar(t, ler(t).concat(novos));
      return novos;
    },
    async update(t, id, patch) {
      const rows = ler(t).map(r => r.id === id ? { ...r, ...patch } : r);
      gravar(t, rows);
      return rows.find(r => r.id === id);
    },
    async remove(t, f) {
      const alvo = new Set(aplicaFiltros(ler(t), f).map(r => r.id));
      gravar(t, ler(t).filter(r => !alvo.has(r.id)));
    }
  };
}

// ---------------------------------------------------------------- supabase
function criaSupabase() {
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const filtra = (q, f = {}) => {
    for (const [k, v] of Object.entries(f.eq || {})) q = q.eq(k, v);
    for (const [k, v] of Object.entries(f.neq || {})) q = q.neq(k, v);
    for (const [k, v] of Object.entries(f.gte || {})) q = q.gte(k, v);
    for (const [k, v] of Object.entries(f.lt || {})) q = q.lt(k, v);
    for (const [k, v] of Object.entries(f.in || {})) q = q.in(k, v);
    return q;
  };
  const numeros = rows => rows.map(r => {
    const o = { ...r };
    for (const k of ['valor', 'valor_banco', 'valor_pago', 'parcelado_resto', 'pct']) if (o[k] != null) o[k] = Number(o[k]);
    if (Array.isArray(o.parcelado_valores)) o.parcelado_valores = o.parcelado_valores.map(v => Number(v));
    return o;
  });

  return {
    async getUser() { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
    async signIn(email, senha) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message);
      return data.user;
    },
    async signOut() { await sb.auth.signOut(); },
    async list(t, f) {
      const rows = [];
      for (let de = 0; ; de += 1000) {          // paginação (limite de 1000 por consulta)
        const lote = ok(await filtra(sb.from(t).select('*'), f).range(de, de + 999));
        rows.push(...lote);
        if (lote.length < 1000) break;
      }
      return numeros(rows);
    },
    async insert(t, rows) { return numeros(ok(await sb.from(t).insert(rows).select())); },
    async update(t, id, patch) { return numeros(ok(await sb.from(t).update(patch).eq('id', id).select()))[0]; },
    async remove(t, f) { ok(await filtra(sb.from(t).delete(), f)); }
  };
}

export const db = MODO_TESTE ? criaLocal() : criaSupabase();
