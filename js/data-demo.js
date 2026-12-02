// Camada de dados de DEMONSTRAÇÃO: tudo fica neste navegador (localStorage + IndexedDB).
// Mesma interface da camada Firebase, para testar o app sem configurar nada.
import { codigo } from './util.js';

const K = 'agenda-demo-v1';
const USUARIOS = [
  { uid: 'central', nome: 'Controlador central', email: 'central@demo' },
  { uid: 'admin1', nome: 'Elaine e Tony (admin)', email: 'admin@demo' },
  { uid: 'membro1', nome: 'Denise e Sebastião (membro)', email: 'membro@demo' },
  { uid: 'novo', nome: 'Casal novo (sem equipe)', email: 'novo@demo' }
];

function semente() {
  const y = new Date().getFullYear(), D = (m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const docs = {
    'superadmins/central': { ok: true },
    'users/admin1': { equipeId: 'eq1', papel: 'admin', nome: 'Elaine e Tony' },
    'users/membro1': { equipeId: 'eq1', papel: 'membro', nome: 'Denise e Sebastião' },
    'equipes/eq1': { nome: 'Equipe Nossa Senhora de Nazaré', setor: 'Setor Santo André B', cidade: 'Santo André', padroeira: 'Nossa Senhora de Nazaré', adminUids: ['admin1'], status: 'teste', testeAte: Date.now() + 21 * 864e5, codigoConvite: 'NAZ123', usarTemaCentral: true, usarCartaCentral: true, criado: Date.now() - 9 * 864e5, local: 'Casa do casal anfitrião', capa: 'icons/padroeira.jpg' },
    'equipes/eq1/membros/admin1': { nome: 'Elaine e Tony', papel: 'admin' },
    'equipes/eq1/membros/membro1': { nome: 'Denise e Sebastião', papel: 'membro' },
    'solicitacoes/pedro': { nomeEquipe: 'Equipe Nossa Senhora das Graças', casal: 'Ana e Pedro', email: 'ana.pedro@exemplo.com', telefone: '(11) 90000-0000', cidade: 'São Paulo', setor: 'Setor Sul', status: 'pendente', criado: Date.now() - 3600e3 },
    ['temas/' + y]: { titulo: 'Tema de estudo ' + y, oficial: '', audio: '', pdf: '', desloc: 0, capitulos: [] },
  };
  const ev = [
    ['Reunião de equipe', 'Reunião de equipe', D(new Date().getMonth() + 1, Math.min(new Date().getDate() + 3, 28)), '20:00', 'equipe'],
    ['Aniversário do André', 'Aniversário', D(3, 6), '', 'equipe'],
    ['Aniv. de Casamento Elaine e Tony', 'Aniversário', D(2, 28), '', 'equipe'],
    ['Reunião Colegiado do Setor', 'Encontro ENS', D(Math.min(new Date().getMonth() + 2, 12), 12), '09:00', 'setor'],
  ];
  docs['equipes/eq1/casais/c1'] = { casal: 'Elaine e Tony', ele: 'Tony', ela: 'Elaine', endereco: 'Rua Exemplo, 100', bairro: 'Centro', cidade: 'Santo André', cep: '09000-000', telEle: '(11) 90000-0001', telEla: '(11) 90000-0002', email: 'elaine.tony@exemplo.com', nascEle: '1980-06-21', nascEla: '1982-09-30', casamento: '2005-02-28', filhos: '', obs: '', uid: 'admin1' };
  docs['equipes/eq1/casais/c2'] = { casal: 'Denise e Sebastião', ele: 'Sebastião', ela: 'Denise', endereco: 'Av. Exemplo, 200', bairro: 'Jardim', cidade: 'Santo André', cep: '', telEle: '', telEla: '(11) 90000-0003', email: '', nascEle: '1975-06-15', nascEla: '1977-11-21', casamento: '1999-06-01', filhos: '', obs: '', uid: 'membro1' };
  ev.forEach(([titulo, tipo, data, hora, origem], i) => docs['equipes/eq1/eventos/ev' + i] = { titulo, tipo, data, hora, origem, local: '', resp: '', obs: '' });
  return { docs, user: 'admin1' };
}

function carregar() { try { return JSON.parse(localStorage.getItem(K)) || semente(); } catch { return semente(); } }

export async function criar() {
  let st = carregar();
  const ouvintes = new Set();
  const salvar = () => { try { localStorage.setItem(K, JSON.stringify(st)); } catch {} queueMicrotask(() => ouvintes.forEach(f => f())); };
  const watch = (fn) => { ouvintes.add(fn); queueMicrotask(fn); return () => ouvintes.delete(fn); };
  const filhos = col => Object.entries(st.docs).filter(([p]) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/')).map(([p, v]) => ({ id: p.slice(col.length + 1), ...v }));
  const get = p => st.docs[p] ? { id: p.split('/').pop(), ...st.docs[p] } : null;
  const set = (p, v, merge) => { st.docs[p] = merge ? { ...(st.docs[p] || {}), ...v } : { ...v }; salvar(); };
  const del = p => { delete st.docs[p]; salvar(); };
  let authCb = null;
  const usuario = () => USUARIOS.find(u => u.uid === st.user) || null;
  const perm = () => { const e = new Error('Sem permissão'); e.code = 'permission-denied'; return e; };
  const ativa = eid => { const q = st.docs['equipes/' + eid]; return q && (q.status === 'ativa' || (q.status === 'teste' && q.testeAte > Date.now())); };
  const adminDe = eid => (st.docs['equipes/' + eid]?.adminUids || []).includes(st.user);
  const podeEditar = eid => { if (st.docs['superadmins/' + st.user]) return; if (!adminDe(eid) || !ativa(eid)) throw perm(); };

  // arquivos no IndexedDB
  const idb = () => new Promise((ok, no) => { const r = indexedDB.open('agenda-demo-arquivos', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const urls = {};

  return {
    demo: true, usuarios: USUARIOS,
    trocarUsuario: uid => { st.user = uid; salvar(); authCb?.(usuario()); },
    reiniciar: () => { st = semente(); salvar(); location.reload(); },
    onAuth: cb => { authCb = cb; queueMicrotask(() => cb(usuario())); return () => { authCb = null; }; },
    entrarGoogle: async () => { st.user = 'novo'; salvar(); authCb?.(usuario()); },
    entrarEmail: async () => { st.user = 'novo'; salvar(); authCb?.(usuario()); },
    cadastrar: async () => { st.user = 'novo'; salvar(); authCb?.(usuario()); },
    redefinirSenha: async () => {},
    sair: async () => { st.user = null; salvar(); authCb?.(null); },

    watchPerfil: (uid, cb) => watch(() => cb(get('users/' + uid))),
    salvarPerfil: async (uid, p) => set('users/' + uid, p, true),
    watchSuper: (uid, cb) => watch(() => cb(!!st.docs['superadmins/' + uid])),

    solicitar: async (uid, dados) => set('solicitacoes/' + uid, { ...dados, status: 'pendente', criado: Date.now() }),
    watchSolicitacao: (uid, cb) => watch(() => cb(get('solicitacoes/' + uid))),
    watchSolicitacoes: cb => watch(() => cb(filhos('solicitacoes').sort((a, b) => b.criado - a.criado))),
    aprovar: async (sol, dias, cod) => {
      const id = 'eq' + Date.now().toString(36);
      st.docs['equipes/' + id] = { nome: sol.nomeEquipe, setor: sol.setor || '', cidade: sol.cidade || '', padroeira: '', adminUids: [sol.id], status: 'teste', testeAte: Date.now() + dias * 864e5, codigoConvite: cod, usarTemaCentral: true, usarCartaCentral: true, criado: Date.now() };
      st.docs[`equipes/${id}/membros/${sol.id}`] = { nome: sol.casal || '', papel: 'admin' };
      st.docs['users/' + sol.id] = { ...(st.docs['users/' + sol.id] || {}), equipeId: id, papel: 'admin' };
      st.docs['solicitacoes/' + sol.id] = { ...st.docs['solicitacoes/' + sol.id], status: 'aprovada', equipeId: id };
      salvar(); return id;
    },
    recusar: async uid => set('solicitacoes/' + uid, { status: 'recusada' }, true),

    watchEquipe: (eid, cb) => watch(() => cb(get('equipes/' + eid))),
    atualizarEquipe: async (eid, p) => { podeEditar(eid); set('equipes/' + eid, p, true); },
    watchEquipes: cb => watch(() => cb(filhos('equipes').sort((a, b) => b.criado - a.criado))),
    statusEquipe: async (eid, p) => set('equipes/' + eid, p, true),

    entrarNaEquipe: async (eid, cod, uid, nome) => {
      const q = st.docs['equipes/' + eid]; if (!q || q.codigoConvite !== cod) throw perm();
      st.docs[`equipes/${eid}/membros/${uid}`] = { nome, papel: 'membro' };
      st.docs['users/' + uid] = { ...(st.docs['users/' + uid] || {}), equipeId: eid, papel: 'membro' }; salvar();
    },
    sairDaEquipe: async (eid, uid) => { delete st.docs[`equipes/${eid}/membros/${uid}`]; st.docs['users/' + uid] = { ...(st.docs['users/' + uid] || {}), equipeId: null, papel: null }; salvar(); },
    watchMembros: (eid, cb) => watch(() => cb(filhos(`equipes/${eid}/membros`))),
    papelMembro: async (eid, uid, papel) => {
      podeEditar(eid); const q = st.docs['equipes/' + eid];
      q.adminUids = papel === 'admin' ? [...new Set([...(q.adminUids || []), uid])] : (q.adminUids || []).filter(x => x !== uid);
      st.docs[`equipes/${eid}/membros/${uid}`].papel = papel; salvar();
    },
    removerMembro: async (eid, uid) => { podeEditar(eid); del(`equipes/${eid}/membros/${uid}`); },

    watchEventos: (eid, cb) => watch(() => cb(filhos(`equipes/${eid}/eventos`))),
    salvarEvento: async (eid, id, dados) => { podeEditar(eid); set(`equipes/${eid}/eventos/${id || codigo(10)}`, dados); },
    excluirEvento: async (eid, id) => { podeEditar(eid); del(`equipes/${eid}/eventos/${id}`); },
    lote: async (eid, { apagar = [], criar = [] }, prog) => {
      podeEditar(eid); apagar.forEach(id => delete st.docs[`equipes/${eid}/eventos/${id}`]);
      criar.forEach(x => st.docs[`equipes/${eid}/eventos/${codigo(10)}`] = x); salvar(); prog?.(1, 1);
    },
    watchDoc: (eid, nome, cb) => watch(() => cb(get(`equipes/${eid}/conteudo/${nome}`))),
    salvarDoc: async (eid, nome, dados) => { podeEditar(eid); set(`equipes/${eid}/conteudo/${nome}`, dados); },

    watchCasais: (eid, cb) => watch(() => cb(filhos(`equipes/${eid}/casais`))),
    salvarCasal: async (eid, id, dados) => { const q = id && st.docs[`equipes/${eid}/casais/${id}`]; if (!(q && q.uid === st.user && dados.uid === st.user)) podeEditar(eid); set(`equipes/${eid}/casais/${id || codigo(10)}`, dados); },
    excluirCasal: async (eid, id) => { podeEditar(eid); del(`equipes/${eid}/casais/${id}`); },
    loteCasais: async (eid, lista) => { podeEditar(eid); lista.forEach(x => st.docs[`equipes/${eid}/casais/${codigo(10)}`] = x); salvar(); },

    watchConfig: cb => watch(() => cb(get('config/central'))),
    salvarConfig: async dados => { if (!st.docs['superadmins/' + st.user]) throw perm(); set('config/central', dados, true); },
    watchTemas: cb => watch(() => cb(filhos('temas'))),
    salvarTema: async (ano, dados) => { if (!st.docs['superadmins/' + st.user]) throw perm(); set('temas/' + ano, dados); },
    watchCartas: cb => watch(() => cb(filhos('cartas').sort((a, b) => (b.mesInicio || '').localeCompare(a.mesInicio || '')))),
    salvarCarta: async (id, dados) => { if (!st.docs['superadmins/' + st.user]) throw perm(); set('cartas/' + id, dados); },
    excluirCarta: async id => { if (!st.docs['superadmins/' + st.user]) throw perm(); del('cartas/' + id); },

    enviarArquivo: async (caminho, file) => { const db = await idb(); await new Promise((ok, no) => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').put(file, caminho); t.oncomplete = ok; t.onerror = () => no(t.error); }); delete urls[caminho]; return caminho; },
    urlArquivo: async caminho => {
      if (urls[caminho]) return urls[caminho];
      const db = await idb(); const blob = await new Promise((ok, no) => { const r = db.transaction('f').objectStore('f').get(caminho); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      if (!blob) throw new Error('Arquivo não encontrado neste navegador.');
      return urls[caminho] = URL.createObjectURL(blob);
    },

    getCaderno: async (uid, ym) => ({ ...(st.docs[`users/${uid}/caderno/${ym}`] || {}) }),
    salvarCaderno: async (uid, ym, dados) => set(`users/${uid}/caderno/${ym}`, dados),
    ms: v => +v || 0,

    // notificações na demonstração: aparecem só neste aparelho, para ver como ficam
    pushSuportado: async () => 'Notification' in window,
    ativarPush: async () => { const p = await Notification.requestPermission(); if (p !== 'granted') throw Object.assign(new Error('Permissão negada'), { code: 'push/denied' }); st.push = true; salvar(); mostrar('Notificações ativadas', 'É assim que os avisos da equipe vão chegar.'); return 'demo'; },
    desativarPush: async () => { st.push = false; salvar(); },
    pushAtivo: () => !!st.push && typeof Notification !== 'undefined' && Notification.permission === 'granted',
    aoReceberPush: async () => {},
    enviarAviso: async (eid, d) => { podeEditar(eid); if (st.push) mostrar(d.titulo, d.texto); },
    enviarAvisoGeral: async d => { if (st.push) mostrar(d.titulo, d.texto); }
  };
  function mostrar(t, b) { try { navigator.serviceWorker?.getRegistration?.().then(r => r ? r.showNotification(t, { body: b, icon: 'icons/icon-192.png' }) : new Notification(t, { body: b, icon: 'icons/icon-192.png' })).catch(() => new Notification(t, { body: b })); } catch { try { new Notification(t, { body: b }); } catch {} } }
}
