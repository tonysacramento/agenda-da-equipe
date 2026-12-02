import { firebaseConfig, APP, vapidKey, driveApiKey } from './config.js';
import { $, esc, pad, ymd, pd, MES, SEM, norm, hoje, okUrl, codigo, TIPOS, tipoDe, expandir, gcal, toast, sheet, fecharSheet, confirmar, erroMsg } from './util.js';
import { lerArquivo, lerTexto, datar, planilhaModelo, lerCasais, modeloCasais } from './importar.js';
import { abrirLeitor, analisarPdf } from './reader.js';

const D = firebaseConfig.apiKey
  ? await (await import('./data-firebase.js')).criar(firebaseConfig)
  : await (await import('./data-demo.js')).criar();

/* ================= estado ================= */
const S = {
  user: null, perfil: undefined, isSuper: false, sol: undefined, eid: null, equipe: null, membros: [], raw: [], events: [],
  cardapios: {}, oracoes: null, casais: [], temas: {}, cartas: [], sols: [], equipes: [],
  cfg: {}, pastaPdfs: null, ori: 'tudo', tipoF: new Set(), showPast: false, selDay: null,
  mCur: new Date(new Date().getFullYear(), new Date().getMonth(), 1), cCur: null, tAno: new Date().getFullYear(), pending: null
};
S.cCur = new Date(S.mCur);
const subs = { user: [], team: [], central: [] };
const limpar = k => { subs[k].forEach(f => { try { f(); } catch {} }); subs[k] = []; };
const HOJE = hoje();
const PCE = ['Oração conjugal', 'Leitura da Palavra', 'Meditação', 'Dever de sentar-se', 'Regra de vida', 'Retiro anual'];
const ORACOES_PADRAO = [{ titulo: 'Angelus', texto: 'V. O Anjo do Senhor anunciou a Maria.\nR. E Ela concebeu do Espírito Santo.\nAve Maria…\n\nV. Eis a escrava do Senhor.\nR. Faça-se em mim segundo a Vossa Palavra.\nAve Maria…\n\nV. E o Verbo Divino encarnou.\nR. E habitou no meio de nós.\nAve Maria…\n\nV. Rogai por nós, Santa Mãe de Deus.\nR. Para que sejamos dignos das promessas de Cristo.\n\nOremos: Infundi, Senhor, como Vos pedimos, a Vossa graça nas nossas almas, para que nós, que pela Anunciação do Anjo conhecemos a Encarnação de Cristo, Vosso Filho, pela sua Paixão e Morte na Cruz, sejamos conduzidos à glória da ressurreição. Pelo mesmo Cristo, Nosso Senhor. Amém.' }];

const isAdmin = () => !!(S.equipe && S.user && (S.equipe.adminUids || []).includes(S.user.uid));
const testeAte = () => D.ms(S.equipe?.testeAte);
const ativa = () => !!S.equipe && (S.equipe.status === 'ativa' || (S.equipe.status === 'teste' && testeAte() > Date.now()));
const podeEditar = () => (isAdmin() && ativa()) || S.isSuper;
const urlApp = () => location.origin + location.pathname;
/* PDFs: "drive:<id>" = arquivo público no Google Drive; outro valor = arquivo enviado (Storage ou demonstração) */
function driveId(v) { const s = String(v || '').trim(); const m = s.match(/\/d\/([\w-]{20,})/) || s.match(/[?&]id=([\w-]{20,})/) || s.match(/^([\w-]{25,})$/); return m ? m[1] : ''; }
const chaveDrive = () => driveApiKey || firebaseConfig.apiKey;
async function pdfUrl(pdf) { if (String(pdf).startsWith('drive:')) { if (!chaveDrive()) throw new Error('Configure a chave do Google Drive em js/config.js.'); return `https://www.googleapis.com/drive/v3/files/${pdf.slice(6)}?alt=media&supportsAllDrives=true&key=${chaveDrive()}`; } return D.urlArquivo(pdf); }
const podeEnviarArquivo = () => D.demo || APP.usarStorage;
const pastaId = v => { const m = String(v || '').match(/folders\/([\w-]{20,})/) || String(v || '').match(/[?&]id=([\w-]{20,})/) || String(v || '').match(/^([\w-]{20,})$/); return m ? m[1] : ''; };
const numCarta = nome => { const m = String(nome).match(/CM[\s_-]*0*(\d{3,4})/i) || String(nome).match(/carta[^0-9]*0*(\d{3,4})/i); return m ? +m[1] : 0; };
async function buscarPasta() {
  if (!chaveDrive()) { S.pastaPdfs = { erro: 'Configure a chave do Google Drive (js/config.js) para o app ler a pasta.' }; return render(); }
  S.pastaPdfs = { carregando: true }; render();
  try {
    const q = encodeURIComponent(`'${S.cfg.pastaDrive}' in parents and mimeType='application/pdf' and trashed=false`);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,createdTime)&orderBy=createdTime%20desc&pageSize=100&key=${chaveDrive()}`);
    if (!r.ok) throw new Error(r.status);
    const fs = (await r.json()).files || [];
    const usados = new Set([...S.cartas.map(c => c.pdf), ...Object.values(S.temas).map(t => t.pdf)]);
    S.pastaPdfs = { lista: fs.map(f => ({ ...f, numero: numCarta(f.name), usado: usados.has('drive:' + f.id) })) };
  } catch (x) { S.pastaPdfs = { erro: 'Não consegui ler a pasta. Confira se ela está compartilhada como “Qualquer pessoa com o link” e se a Google Drive API está ativada.' }; }
  render();
}
function pastaHTML() {
  const P = S.pastaPdfs; if (!P) return ''; if (P.carregando) return '<p class="note">Procurando…</p>'; if (P.erro) return `<p class="note">${esc(P.erro)}</p>`;
  if (!P.lista.length) return '<p class="note">A pasta não tem PDFs ainda.</p>';
  return `<ul class="lista">${P.lista.map(f => `<li><span><span class="n">${esc(f.name)}</span><br><span class="s">${f.usado ? 'já publicado' : f.numero ? 'Carta Mensal nº ' + f.numero : 'PDF (tema ou outro)'}</span></span>${f.usado ? '' : f.numero ? `<button class="btn" data-a="pubPasta" data-id="${esc(f.id)}" data-n="${f.numero}">Publicar carta</button>` : `<button class="lnk" data-a="usarTema" data-id="${esc(f.id)}">Usar como tema</button>`}</li>`).join('')}</ul>`;
}
function wa(tel, texto) { let n = String(tel || '').replace(/\D/g, ''); if (n.length === 10 || n.length === 11) n = '55' + n; return `https://wa.me/${n.length >= 12 ? n : ''}?text=${encodeURIComponent(texto)}`; }
const btnWa = (href, rot) => `<a class="btn wa" href="${esc(href)}" target="_blank" rel="noopener"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.6-.3z"/></svg>${esc(rot)}</a>`;
const pushConfigurado = () => D.demo || !!vapidKey;
const iosSemInstalar = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches);
function cardNotif() {
  if (!pushConfigurado()) return S.isSuper ? '<div class="card"><h2>Notificações</h2><p>Ainda não configuradas: falta a chave VAPID em js/config.js e publicar as Cloud Functions (veja o README).</p></div>' : '';
  const on = D.pushAtivo();
  return `<div class="card" id="cNotif"><h2>Notificações</h2><p>${on ? 'Ativadas neste aparelho: lembrete na véspera das reuniões, aniversários do dia, Carta Mensal nova e avisos da equipe.' : 'Receba lembrete na véspera das reuniões, aniversários do dia, Carta Mensal nova e avisos da equipe.'}</p>
  ${iosSemInstalar() ? '<p class="note">No iPhone, primeiro instale o app: Compartilhar → Adicionar à Tela de Início. Depois abra pelo ícone e ative aqui.</p>' : ''}
  <div class="bar">${on ? '<button class="btn alt" data-a="pushOff">Desativar neste aparelho</button>' : '<button class="btn" data-a="pushOn">Ativar notificações</button>'}</div></div>`;
}

/* convite por link: ?e=<equipe>&c=<código> */
{ const q = new URLSearchParams(location.search); if (q.get('e') && q.get('c')) { try { sessionStorage.setItem('convite', JSON.stringify({ e: q.get('e'), c: q.get('c').toUpperCase() })); } catch {} history.replaceState(null, '', location.pathname + location.hash); } }
const convite = () => { try { return JSON.parse(sessionStorage.getItem('convite')); } catch { return null; } };

/* ================= assinaturas de dados ================= */
D.onAuth(u => {
  S.user = u; limpar('user'); limpar('team'); limpar('central');
  S.perfil = undefined; S.isSuper = false; S.sol = undefined; S.eid = null; S.equipe = null; S.raw = []; S.events = [];
  if (!u) { render(); return; }
  subs.user.push(D.watchPerfil(u.uid, p => { S.perfil = p || null; const eid = p?.equipeId || null; if (eid !== S.eid) abrirEquipe(eid); render(); }));
  subs.user.push(D.watchSuper(u.uid, v => { S.isSuper = v; limpar('central'); if (v) { subs.central.push(D.watchSolicitacoes(l => { S.sols = l; render(); })); subs.central.push(D.watchEquipes(l => { S.equipes = l; render(); })); } render(); }));
  subs.user.push(D.watchSolicitacao(u.uid, s => { S.sol = s; render(); }));
  subs.user.push(D.watchTemas(l => { S.temas = Object.fromEntries(l.map(t => [t.id, t])); render(); }));
  subs.user.push(D.watchCartas(l => { S.cartas = l; render(); }));
  subs.user.push(D.watchConfig(c => { S.cfg = { pastaDrive: APP.pastaDrive || '', ...(c || {}) }; render(); }));
});
function abrirEquipe(eid) {
  limpar('team'); S.eid = eid; S.equipe = null; S.membros = []; S.casais = []; S.raw = []; S.events = []; S.cardapios = {}; S.oracoes = null;
  if (!eid) return;
  subs.team.push(D.watchEquipe(eid, e => { S.equipe = e; render(); }));
  subs.team.push(D.watchMembros(eid, l => { S.membros = l; render(); }));
  subs.team.push(D.watchEventos(eid, l => { S.raw = l.filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.data || '')).map(e => ({ ...e, origem: e.origem === 'setor' ? 'setor' : 'equipe', tipo: TIPOS[e.tipo] ? e.tipo : 'Outro' })); S.events = expandir(S.raw); render(); }));
  const y = new Date().getFullYear();
  for (const a of [y - 1, y, y + 1]) subs.team.push(D.watchDoc(eid, 'cardapio-' + a, c => { if (c) S.cardapios[a] = c; else delete S.cardapios[a]; render(); }));
  subs.team.push(D.watchDoc(eid, 'oracoes', o => { S.oracoes = o?.itens || null; render(); }));
  subs.team.push(D.watchCasais(eid, l => { S.casais = l.sort((a, b) => norm(a.casal).localeCompare(norm(b.casal))); render(); }));
}

/* ================= render geral ================= */
let rq = false;
let adiado = false;
function ocupado() { const v = $('view'), a = document.activeElement; if (!['equipe', 'central', 'caderno', 'casais'].includes(v.dataset.v)) return false; if ([...v.querySelectorAll('input[type=file]')].some(f => f.files?.length)) return true; return !!(a && v.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio'); }
function render() { if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; if (ocupado() && $('view').dataset.v === rota()) { adiado = true; cabecalho(rota()); return; } adiado = false; try { desenhar(); } catch (x) { console.error(x); } }); }
document.addEventListener('focusout', () => setTimeout(() => { if (adiado && !ocupado()) render(); }, 50));
function rota() { return (location.hash || '#inicio').slice(1); }
window.addEventListener('hashchange', render);

function abas() {
  const t = [];
  if (S.eid) t.push(['inicio', 'Início'], ['agenda', 'Agenda'], ['mes', 'Mês'], ['casais', 'Casais'], ['estudo', 'Tema e Carta'], ['caderno', 'Caderno'], ['oracoes', 'Orações']);
  if (isAdmin()) t.push(['equipe', 'Administrar']);
  if (S.isSuper) t.push(['central', 'Central']);
  return t;
}

function desenhar() {
  demoBar();
  const u = S.user;
  $('btnSair').hidden = !u;
  if (!u) { cabecalho(); $('tabs').hidden = true; $('segWrap').hidden = true; $('aviso').hidden = true; $('next').hidden = true; $('view').innerHTML = telaLogin(); ligarLogin(); return; }
  if (S.perfil === undefined) { $('view').innerHTML = '<div class="empty">Carregando…</div>'; return; }
  const t = abas();
  if (!S.eid && !S.isSuper) { cabecalho(); $('tabs').hidden = true; $('segWrap').hidden = true; $('aviso').hidden = true; $('next').hidden = true; $('view').innerHTML = telaBoasVindas(); ligarBoasVindas(); return; }
  if (S.eid && !S.equipe) { $('view').innerHTML = '<div class="empty">Carregando a equipe…</div>'; return; }
  let r = rota(); if (!t.some(x => x[0] === r)) r = t[0][0];
  $('tabs').hidden = false;
  $('tabs').innerHTML = t.map(([k, n]) => `<a class="tab" role="tab" href="#${k}" aria-selected="${k === r}">${esc(n)}</a>`).join('');
  $('segWrap').hidden = !(r === 'agenda' || r === 'mes');
  cabecalho(r); aviso();
  const V = { casais: vCasais, inicio: vInicio, agenda: vAgenda, mes: vMes, estudo: vEstudo, caderno: vCaderno, oracoes: vOracoes, equipe: vEquipe, central: vCentral }[r];
  const foco = document.activeElement?.id; const val = foco && document.activeElement.value; const sel = foco && document.activeElement.selectionStart;
  $('view').dataset.v = r; V();
  if (foco && $(foco) && $(foco) !== document.activeElement && 'value' in $(foco)) { $(foco).focus(); try { if (typeof val === 'string' && $(foco).value !== val && $(foco).type !== 'file') $(foco).value = val; $(foco).setSelectionRange?.(sel, sel); } catch {} }
}

function cabecalho(r) {
  const e = S.equipe;
  $('tName').textContent = e?.nome || APP.nome;
  $('tSub').textContent = e ? [e.setor, e.cidade, e.ce && ('Conselheiro espiritual: ' + e.ce)].filter(Boolean).join(' · ') || 'Equipe de casais' : (S.user ? 'Bem-vindos' : 'Agenda digital para equipes de casais');
  $('role').textContent = !S.user ? 'Visitante' : S.isSuper && !e ? 'Controlador central' : isAdmin() ? 'Administrador da equipe' + (S.isSuper ? ' · central' : '') : e ? 'Membro da equipe' : 'Sem equipe';
  const capa = e?.capa && /^(data:image\/|icons\/)/.test(e.capa) ? e.capa : '';
  $('capaBox').hidden = !capa; if (capa) $('capa').src = capa;
  const box = $('next');
  const n = r === 'inicio' && proximo();
  if (!n) { box.hidden = true; return; }
  box.hidden = false; const fut = S.events.filter(e => e.data >= HOJE);
  const ehReu=e=>e.tipo==='Reunião de equipe',qd=x=>x===0?'Hoje':x===1?'Amanhã':`Faltam ${x} dias`,dd=e=>Math.round((pd(e.data)-pd(HOJE))/864e5);
  const rot=e=>ehReu(e)?'Reunião':e.tipo==='Aniversário'?'Aniversário':'Evento';
  const perto=fut.filter(e=>dd(e)<=7).slice(0,3),lista=perto.length>1?perto:[n];
  const reu=lista.some(ehReu)?null:fut.find(e=>ehReu(e)&&e.origem==='equipe')||fut.find(ehReu);
  const meta=e=>[e.hora&&('às '+e.hora.replace(':','h')),e.local||(ehReu(e)&&S.equipe?.local),e.resp&&('Responsável: '+e.resp)].filter(Boolean).map(esc).join(' · ');
  const bloco=(e,grande)=>{const d=pd(e.data);return `<div class="dt"><b>${d.getDate()}</b><span>${MES[d.getMonth()]} · ${SEM[d.getDay()]}</span></div><div class="info"><small>${grande?(ehReu(e)?'Próxima reunião':e.tipo==='Aniversário'?'Aniversário':'Próximo evento'):rot(e)} · ${qd(dd(e))}</small><h2>${esc(e.titulo)}</h2><div class="meta">${meta(e)}</div></div>`};
  let rod='';if(reu){const r=pd(reu.data);rod=`<div class="rodape"><b>Próxima reunião:</b> ${r.getDate()}/${String(r.getMonth()+1).padStart(2,'0')} (${SEM[r.getDay()]})${reu.hora?' às '+esc(reu.hora.replace(':','h')):''} · ${esc(reu.titulo)} · ${qd(dd(reu))}</div>`}
  box.classList.toggle('split',lista.length>1);box.style.setProperty('--n',lista.length);
  box.innerHTML=lista.length>1?lista.map(e=>`<div class="nx">${bloco(e,false)}</div>`).join('')+rod:bloco(n,true)+rod;
}
const proximo = () => S.events.find(e => e.data >= HOJE);

function aviso() {
  const a = $('aviso'), e = S.equipe; if (!e) { a.hidden = true; return; }
  const ate = testeAte(), dias = Math.ceil((ate - Date.now()) / 864e5);
  if (e.status === 'suspensa') { a.className = 'aviso'; a.hidden = false; a.textContent = `O acesso desta equipe está suspenso. A agenda fica só para leitura. Contato: ${APP.suporte}`; return; }
  if (e.status === 'teste') {
    a.hidden = false;
    if (dias <= 0) { a.className = 'aviso'; a.textContent = `O período de teste terminou em ${new Date(ate).toLocaleDateString('pt-BR')}. A agenda fica só para leitura até a assinatura. Contato: ${APP.suporte}`; }
    else if (isAdmin()) { a.className = 'aviso ok'; a.textContent = `Período de teste: ${dias === 1 ? 'falta 1 dia' : `faltam ${dias} dias`} (até ${new Date(ate).toLocaleDateString('pt-BR')}).`; }
    else a.hidden = true;
    return;
  }
  a.hidden = true;
}

/* ================= login / boas-vindas ================= */
function telaLogin() {
  return `<section class="land">
  <div><h2>A agenda da equipe, no bolso de cada casal</h2>
    <p class="lead">Reuniões, aniversários, cardápio, tema de estudo e Carta Mensal num só lugar, com leitura em voz alta e caderno do casal.</p>
    <ul class="feat"><li>Importe a agenda impressa (Word ou planilha) em um minuto</li><li>Tema do ano e Carta Mensal publicados pela central chegam sozinhos a todas as equipes</li><li>Leitor com páginas que passam para o lado e voz do celular</li><li>Caderno do mês: orações, PCEs, regra de vida e frutos, só do casal</li><li>${APP.diasDeTeste} dias de teste grátis para a equipe</li></ul></div>
  <div class="card"><h2>Entrar</h2>
    ${D.demo ? `<p>Modo demonstração: escolha quem você quer ser na faixa amarela acima, ou entre como um casal novo.</p><button class="btn" data-a="entrarDemo" style="width:100%">Entrar como casal novo</button>` : `
    <button class="btn gbtn" data-a="google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Entrar com Google</button>
    <div class="ou">ou com e-mail</div>
    <form id="fLogin" class="stack">
      <div id="lNomeBox" hidden><label for="lNome">Nome do casal</label><input type="text" id="lNome" autocomplete="name" placeholder="Ana e Pedro"></div>
      <div><label for="lEmail">E-mail</label><input type="text" id="lEmail" inputmode="email" autocomplete="email"></div>
      <div><label for="lSenha">Senha</label><input type="password" id="lSenha" autocomplete="current-password" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);min-height:44px;font-size:16px"></div>
      <button class="btn" type="submit" id="lBtn" style="width:100%">Entrar</button>
    </form>
    <div class="bar" style="justify-content:space-between"><button class="lnk" data-a="alternar" id="lAlt">Criar conta</button><button class="lnk" data-a="esqueci">Esqueci a senha</button></div>`}
    ${convite() ? '<p class="note">Você recebeu um convite para uma equipe. Entre ou crie sua conta para aceitar.</p>' : ''}
  </div></section>`;
}
let criando = false;
function ligarLogin() {
  const f = $('fLogin');
  if (f) f.onsubmit = async ev => {
    ev.preventDefault(); const e = $('lEmail').value.trim(), s = $('lSenha').value;
    if (!e || !s) return toast('Informe e-mail e senha.');
    $('lBtn').disabled = true;
    try { criando ? await D.cadastrar($('lNome').value.trim(), e, s) : await D.entrarEmail(e, s); } catch (x) { toast(erroMsg(x)); } finally { $('lBtn') && ($('lBtn').disabled = false); }
  };
}
function telaBoasVindas() {
  const s = S.sol, c = convite();
  if (s && s.status === 'pendente') return `<div class="card"><span class="pill pendente">Aguardando aprovação</span><h2 style="margin-top:10px">Recebemos o pedido da ${esc(s.nomeEquipe)}</h2><p>Assim que a central aprovar, a equipe é criada com ${APP.diasDeTeste} dias de teste e esta tela vira a agenda de vocês.</p><p class="note">Dúvidas: ${esc(APP.suporte)}</p></div>${cardNotif().replace('Receba lembrete', 'Ative para saber na hora em que a equipe for aprovada e receber lembrete')}${cardConvite(c)}`;
  return `<section class="grid2" style="padding:18px 0">
    <div class="card"><h2>Sou o casal responsável</h2><p>Peça o acesso para a sua equipe. Depois da aprovação, vocês têm ${APP.diasDeTeste} dias de teste grátis.</p>
    ${s?.status === 'recusada' ? '<p class="note">O pedido anterior não foi aprovado. Revise os dados e envie de novo.</p>' : ''}
    <form id="fSol" class="stack">
      <div><label for="sEq">Nome da equipe</label><input type="text" id="sEq" required placeholder="Equipe Nossa Senhora …"></div>
      <div><label for="sCasal">Casal responsável</label><input type="text" id="sCasal" required value="${esc(S.user.nome)}"></div>
      <div class="grid2"><div><label for="sSetor">Setor</label><input type="text" id="sSetor"></div><div><label for="sCid">Cidade</label><input type="text" id="sCid"></div></div>
      <div><label for="sTel">Telefone (WhatsApp)</label><input type="text" id="sTel" inputmode="tel"></div>
      <label class="toggle"><input type="checkbox" id="sAceite" required> <span>Concordo com os termos de uso e a política de privacidade do app.</span></label>
      <button class="btn" type="submit">Solicitar acesso</button></form></div>
    ${cardConvite(c)}</section>`;
}
const cardConvite = c => `<div class="card"><h2>Recebi um convite</h2><p>Use o código que o casal responsável da sua equipe enviou.</p>
  <form id="fConv" class="stack"><div><label for="cvEq">Identificador da equipe</label><input type="text" id="cvEq" value="${esc(c?.e || '')}" autocomplete="off"></div>
  <div><label for="cvCod">Código</label><input type="text" id="cvCod" value="${esc(c?.c || '')}" style="text-transform:uppercase" autocomplete="off"></div>
  <button class="btn" type="submit">Entrar na equipe</button></form><p class="note">Pelo link de convite, os dois campos já vêm preenchidos.</p></div>`;
function ligarBoasVindas() {
  const f = $('fSol'); if (f) f.onsubmit = async ev => {
    ev.preventDefault();
    try { await D.solicitar(S.user.uid, { nomeEquipe: $('sEq').value.trim(), casal: $('sCasal').value.trim(), setor: $('sSetor').value.trim(), cidade: $('sCid').value.trim(), telefone: $('sTel').value.trim(), email: S.user.email || '' }); toast('Pedido enviado.'); } catch (x) { toast(erroMsg(x)); }
  };
  $('fConv').onsubmit = async ev => {
    ev.preventDefault(); const e = $('cvEq').value.trim(), c = $('cvCod').value.trim().toUpperCase();
    if (!e || !c) return toast('Informe a equipe e o código.');
    try { await D.entrarNaEquipe(e, c, S.user.uid, S.user.nome || S.user.email || 'Casal'); try { sessionStorage.removeItem('convite'); } catch {} toast('Bem-vindos à equipe!'); location.hash = '#inicio'; }
    catch (x) { toast(/permission/.test(x?.code || '') ? 'Código ou equipe inválidos.' : erroMsg(x)); }
  };
}

/* ================= agenda ================= */
const filtrados = () => { const q = norm($('q')?.value); return S.events.filter(e => (S.ori === 'tudo' || e.origem === S.ori) && (!S.tipoF.size || S.tipoF.has(e.tipo)) && (!q || norm([e.titulo, e.local, e.resp, e.obs, e.tipo].join(' ')).includes(q))); };
function evHTML(e) {
  const d = pd(e.data), c = TIPOS[e.tipo] || TIPOS.Outro;
  const meta = [e.hora && ('às ' + e.hora.replace(':', 'h')), e.local || (e.tipo === 'Reunião de equipe' && S.equipe?.local), e.anual && 'Repete todo ano'].filter(Boolean).map(esc).join(' · ');
  return `<div class="ev${e.data < HOJE ? ' past' : ''}"><div class="d"><b>${d.getDate()}</b><span>${SEM[d.getDay()]}</span></div><div>
  <h3>${esc(e.titulo)}<span class="tag" style="background:${c}">${esc(e.tipo)}</span>${e.origem === 'setor' ? '<span class="tag set">Setor</span>' : ''}</h3>
  ${meta ? `<div class="m">${meta}</div>` : ''}${e.resp ? `<div class="o">Responsável: ${esc(e.resp)}</div>` : ''}${e.obs ? `<div class="o">${esc(e.obs)}</div>` : ''}
  <div class="acts"><a class="lnk" href="${esc(gcal(e))}" target="_blank" rel="noopener">Adicionar ao Google Agenda</a>
  ${podeEditar() ? `<button class="lnk" data-a="editEv" data-id="${esc(e.baseId)}">Editar</button><button class="lnk" data-a="delEv" data-id="${esc(e.baseId)}">Excluir</button>` : ''}</div></div></div>`;
}
function menuHTML(y, m, open) {
  const c = S.cardapios[y]; const it = c?.meses?.[m]; if (!it || !it.some(Boolean)) return '';
  const iguais = it.every(x => norm(x) === norm(it[0]));
  return `<details class="menu"${open ? ' open' : ''}><summary>Cardápio da reunião de ${MES[m - 1]}</summary><ul>${iguais ? `<li><span>${esc(it[0])}</span></li>` : (c.casais || []).map((cs, i) => it[i] ? `<li><b>${esc(cs)}</b><span>${esc(it[i])}</span></li>` : '').join('')}</ul></details>`;
}
function vAgenda() {
  const used = new Set(S.events.filter(e => S.ori === 'tudo' || e.origem === S.ori).map(e => e.tipo));
  const q = $('q')?.value || '';
  $('view').innerHTML = `<div class="bar"><input type="search" id="q" placeholder="Buscar evento, aniversário, casal…" aria-label="Buscar" value="${esc(q)}"></div>
  <div class="bar">${Object.keys(TIPOS).filter(t => used.has(t)).map(t => `<button class="chip" data-a="tipo" data-t="${esc(t)}" aria-pressed="${S.tipoF.has(t)}"><span class="dot" style="background:${TIPOS[t]}"></span>${esc(t)}</button>`).join('')}</div>
  <div class="bar"><button class="chip" data-a="past" aria-pressed="${S.showPast}">Mostrar eventos passados</button>${podeEditar() ? '<button class="chip" data-a="novoEv">+ Novo evento</button>' : ''}</div><div id="list"></div>`;
  lista();
  $('q').oninput = lista;
}
function lista() {
  const ev = filtrados().filter(e => S.showPast || e.data >= HOJE);
  if (!S.raw.length) return $('list').innerHTML = `<div class="empty">${isAdmin() ? 'A agenda está vazia. Em <a href="#equipe">Administrar</a>, importe a agenda do ano ou gere as reuniões.' : 'A agenda ainda não foi publicada.'}</div>`;
  if (!ev.length) return $('list').innerHTML = '<div class="empty">Nenhum evento encontrado.</div>';
  let h = '', last = ''; ev.forEach(e => { const k = e.data.slice(0, 7); if (k !== last) { last = k; const d = pd(e.data); h += `<div class="month">${MES[d.getMonth()]} ${d.getFullYear()}</div>` + menuHTML(d.getFullYear(), d.getMonth() + 1, false); } h += evHTML(e); });
  $('list').innerHTML = h;
}
function vMes() {
  const y = S.mCur.getFullYear(), m = S.mCur.getMonth(); const ev = filtrados();
  const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
  let g = SEM.map(s => `<div class="h">${s}</div>`).join('');
  for (let i = 0; i < first; i++) g += '<button class="o" tabindex="-1" aria-hidden="true"></button>';
  for (let d = 1; d <= days; d++) { const k = ymd(y, m + 1, d), es = ev.filter(e => e.data === k); g += `<button data-a="dia" data-d="${k}" class="${k === HOJE ? 't ' : ''}${k === S.selDay ? 's' : ''}" aria-label="${d} de ${MES[m]}${es.length ? ', ' + es.length + ' evento(s)' : ''}">${d}<i>${es.slice(0, 3).map(e => `<span style="background:${TIPOS[e.tipo]}"></span>`).join('')}</i></button>`; }
  const l = S.selDay ? ev.filter(e => e.data === S.selDay) : ev.filter(e => e.data.startsWith(`${y}-${pad(m + 1)}`));
  $('view').innerHTML = `<div class="calnav"><button class="btn alt" data-a="mes" data-d="-1" aria-label="Mês anterior">‹</button><h2>${MES[m]} ${y}</h2><button class="btn alt" data-a="mes" data-d="1" aria-label="Próximo mês">›</button></div>
  <div class="cal">${g}</div>${menuHTML(y, m + 1, true)}${l.length ? l.map(evHTML).join('') : `<div class="empty">Nenhum evento ${S.selDay ? 'neste dia' : 'neste mês'}.</div>`}`;
}
function vInicio() {
  const prox = S.events.filter(e => e.data >= HOJE).slice(0, 6);
  const t = temaVisivel(), cap = t && t.capitulos?.find(c => c.mes === new Date().getMonth() + 1), k = cartaAtual();
  $('view').innerHTML = `<div class="grid2" style="margin-top:6px">
    <div class="card"><h2>Próximos compromissos</h2>${prox.length ? prox.map(evHTML).join('') : '<p>Nada marcado.</p>'}<p><a class="lnk" href="#agenda">Ver a agenda completa</a></p></div>
    <div class="stack">
      ${t ? `<div class="card"><small class="note">Tema de estudo ${esc(t.id)}</small><h2>${esc(cap ? cap.titulo : t.titulo)}</h2><p>${cap ? 'Capítulo da reunião deste mês.' : 'Sem capítulo marcado para este mês.'}</p>${t.pdf ? `<div class="bar"><button class="btn" data-a="lerTema" data-p="${cap ? cap.pagina : -1}">${cap ? 'Ler o capítulo' : 'Abrir o tema'}</button>${cap ? `<button class="btn alt" data-a="lerTema" data-p="${cap.pagina}" data-ouvir="1">Ouvir</button>` : ''}</div>` : ''}</div>` : ''}
      ${k ? `<div class="card"><small class="note">Carta Mensal</small><h2>Nº ${esc(k.numero)} · ${esc(k.periodo || '')}</h2>${k.pdf ? `<div class="bar"><button class="btn" data-a="lerCarta" data-id="${esc(k.id)}">Ler a carta</button><button class="btn alt" data-a="lerCarta" data-id="${esc(k.id)}" data-ouvir="1">Ouvir</button></div>` : ''}</div>` : ''}
      <div class="card"><h2>Caderno do mês</h2><p>Orações, PCEs, regra de vida e frutos do casal.</p><a class="btn alt" href="#caderno" style="text-decoration:none;display:inline-flex;align-items:center">Abrir o caderno</a></div>
      ${cardNotif()}
    </div></div>`;
}

/* ================= tema e carta ================= */
function temaVisivel(ano = new Date().getFullYear()) { if (S.equipe && S.equipe.usarTemaCentral === false) return null; const t = S.temas[ano] || S.temas[String(ano)]; return t ? { ...t, id: String(ano) } : null; }
function cartaAtual() { if (S.equipe && S.equipe.usarCartaCentral === false) return null; const ym = `${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}`; return S.cartas.find(c => (c.mesInicio || '') <= ym) || S.cartas[S.cartas.length - 1] || null; }
function vEstudo() {
  const t = temaVisivel(S.tAno), m = new Date().getMonth() + 1, k = cartaAtual();
  const caps = t ? [...(t.capitulos || [])].sort((a, b) => a.pagina - b.pagina) : [];
  const cartas = S.equipe?.usarCartaCentral === false ? [] : S.cartas;
  $('view').innerHTML = `<div class="calnav"><button class="btn alt" data-a="ano" data-d="-1" aria-label="Ano anterior">‹</button><h2>Tema ${S.tAno}</h2><button class="btn alt" data-a="ano" data-d="1" aria-label="Próximo ano">›</button></div>
  ${t ? `<div class="temaHead"><small>Tema de estudo ${esc(t.id)}</small><h2>${esc(t.titulo || 'Tema de estudo')}</h2><p>${caps.length} textos no sumário</p>
    <div class="bar" style="margin-top:14px">${t.pdf ? `<button class="btn" data-a="lerTema" data-p="-1">Abrir o tema</button>` : '<span>O PDF ainda não foi publicado pela central.</span>'}${okUrl(t.audio) ? `<a class="btn alt" href="${esc(t.audio)}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">Áudio oficial</a>` : ''}${okUrl(t.oficial) ? `<a class="btn alt" href="${esc(t.oficial)}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">Site oficial</a>` : ''}</div></div>
    ${caps.length ? `<div class="card"><h2>Capítulos</h2><ul class="caps">${caps.map(c => `<li class="${c.mes === m && S.tAno === new Date().getFullYear() ? 'on' : ''}${t.pdf ? ' toque' : ''}"${t.pdf ? ` data-a="lerTema" data-p="${c.pagina}" role="button" tabindex="0"` : ''}><span>${c.mes ? MES[c.mes - 1] : '—'}</span><span>${esc(c.titulo)}</span>${t.pdf ? '<span class="lnk">Ler</span>' : '<span></span>'}</li>`).join('')}</ul></div>` : ''}`
    : `<div class="temaHead"><small>Tema de estudo</small><h2>${S.equipe?.usarTemaCentral === false ? 'A equipe desativou o tema central' : 'Tema de ' + S.tAno + ' ainda não publicado'}</h2><p>${S.isSuper ? 'Publique em Central → Tema do ano.' : 'Assim que a central publicar, ele aparece aqui automaticamente.'}</p></div>`}
  <div class="card"><h2>Carta Mensal</h2>${k ? `<p>Edição nº ${esc(k.numero)} · ${esc(k.periodo || '')}</p><div class="bar">${k.pdf ? `<button class="btn" data-a="lerCarta" data-id="${esc(k.id)}">Abrir a carta</button><button class="btn alt" data-a="lerCarta" data-id="${esc(k.id)}" data-ouvir="1">Ouvir com a voz do celular</button>` : ''}${okUrl(k.url) ? `<a class="lnk" href="${esc(k.url)}" target="_blank" rel="noopener">Abrir no site oficial</a>` : ''}</div>
  ${k.pdf && (k.sumario || []).length ? `<h3 style="margin:16px 0 4px">Nesta edição</h3><ul class="caps">${k.sumario.map(x => `<li class="toque" data-a="lerCarta" data-id="${esc(k.id)}" data-p="${x.pagina}" role="button" tabindex="0"><span>p. ${esc(x.pagina)}</span><span>${esc(x.titulo)}</span><span class="lnk">Ler</span></li>`).join('')}</ul>` : ''}` : '<p>Nenhuma carta publicada ainda.</p>'}
  ${cartas.length > 1 ? `<details style="margin-top:10px"><summary>Edições anteriores</summary><ul class="lista">${cartas.slice(1, 12).map(c => `<li><span><span class="n">Nº ${esc(c.numero)}</span> <span class="s">${esc(c.periodo || '')}</span></span>${c.pdf ? `<button class="lnk" data-a="lerCarta" data-id="${esc(c.id)}">Ler</button>` : ''}</li>`).join('')}</ul></details>` : ''}
  <p class="note" style="margin-top:10px">Anote suas respostas e comentários no Caderno do mês.</p></div>`;
}
async function lerTema(p, ouvir) {
  const t = temaVisivel(S.tAno) || temaVisivel(); if (!t?.pdf) return;
  abrirLeitor({ titulo: t.titulo || 'Tema de estudo', chave: t.pdf, url: () => pdfUrl(t.pdf), desloc: t.desloc || 0, capitulos: (t.capitulos || []).map(c => ({ ...c })), continuo: p < 0, mesAtual: new Date().getMonth() + 1 }, { pagina: p, ouvir });
}
async function lerCarta(id, ouvir, pag) {
  const k = S.cartas.find(c => c.id === id); if (!k?.pdf) return;
  const caps = (k.sumario || []).map(x => ({ mes: 0, titulo: x.titulo, pagina: x.pagina }));
  abrirLeitor({ titulo: 'Carta Mensal nº ' + k.numero, chave: k.pdf, url: () => pdfUrl(k.pdf), desloc: k.desloc || 0, capitulos: caps, continuo: true, mesAtual: 0 }, { pagina: pag > 0 ? pag : ouvir && caps.length ? caps[0].pagina : -1, ouvir });
}

/* ================= caderno ================= */
let cad = {}, cadKey = '', cadT = null;
async function vCaderno() {
  const y = S.cCur.getFullYear(), m = S.cCur.getMonth(); const key = `${y}-${pad(m + 1)}`;
  $('view').innerHTML = `<div class="calnav"><button class="btn alt" data-a="cmes" data-d="-1" aria-label="Mês anterior">‹</button><h2>${MES[m]} ${y}</h2><button class="btn alt" data-a="cmes" data-d="1" aria-label="Próximo mês">›</button></div>
  <p class="note">O caderno é só do casal: ninguém da equipe vê. Salva sozinho.</p>
  <div class="card"><h2>Orações do mês</h2><label for="cAgr">Agradecimentos</label><textarea id="cAgr" rows="4" data-k="agradecimentos"></textarea><p class="note">Terminar com “Obrigado, Senhor”.</p><label for="cPed">Pedidos</label><textarea id="cPed" rows="4" data-k="pedidos"></textarea><p class="note">Terminar com “Assim seja”.</p></div>
  <div class="card"><h2>Tema e Carta Mensal</h2><label for="cQue">Respostas às questões do tema</label><textarea id="cQue" rows="4" data-k="questoes"></textarea><div style="margin-top:10px"><label for="cCar">Comentário sobre a Carta Mensal</label><textarea id="cCar" rows="3" data-k="carta"></textarea></div></div>
  <div class="card"><h2>Partilha dos PCEs</h2><p>Marque os Pontos Concretos de Esforço vividos neste mês.</p><div id="pceList">${PCE.map((p, i) => `<div class="pce"><label class="row" style="font-weight:400"><input type="checkbox" data-pce="${i}"><span><b>${esc(p)}</b></span></label></div>`).join('')}</div>
  <div style="margin-top:14px"><label for="cRele">Regra de vida (ele)</label><textarea id="cRele" rows="2" data-k="regraEle"></textarea></div><div style="margin-top:10px"><label for="cRela">Regra de vida (ela)</label><textarea id="cRela" rows="2" data-k="regraEla"></textarea></div><div style="margin-top:10px"><label for="cFru">Frutos</label><textarea id="cFru" rows="3" data-k="frutos"></textarea></div></div>`;
  const preencher = () => { document.querySelectorAll('#view textarea[data-k]').forEach(t => t.value = cad[t.dataset.k] || ''); document.querySelectorAll('#view [data-pce]').forEach(c => c.checked = !!(cad.pce || {})[c.dataset.pce]); };
  if (cadKey !== key) { cadKey = key; cad = {}; preencher(); try { const v = await D.getCaderno(S.user.uid, key); if (cadKey === key) { cad = v || {}; } } catch {} }
  if ($('view').dataset.v === 'caderno') preencher();
  const salvar = () => { clearTimeout(cadT); const k = cadKey, body = { ...cad, atualizado: Date.now() }; cadT = setTimeout(() => D.salvarCaderno(S.user.uid, k, body).catch(x => toast(erroMsg(x))), 800); };
  document.querySelectorAll('#view textarea[data-k]').forEach(t => t.oninput = () => { cad[t.dataset.k] = t.value; salvar(); });
  $('pceList').onchange = e => { const i = e.target.dataset.pce; if (i == null) return; cad.pce = { ...(cad.pce || {}), [i]: e.target.checked }; salvar(); };
}

/* ================= orações ================= */
function vOracoes() {
  const l = S.oracoes || ORACOES_PADRAO;
  $('view').innerHTML = l.map((o, i) => `<details class="ora"${i === 0 ? ' open' : ''}><summary>${esc(o.titulo)}</summary><div class="tx">${esc(o.texto)}${podeEditar() ? `<div class="acts" style="margin-top:10px"><button class="lnk" data-a="editOra" data-i="${i}">Editar</button><button class="lnk" data-a="delOra" data-i="${i}">Excluir</button></div>` : ''}</div></details>`).join('') + (podeEditar() ? '<div class="bar"><button class="btn" data-a="editOra" data-i="-1">Adicionar oração</button></div>' : '');
}
function formOra(i) {
  const l = [...(S.oracoes || ORACOES_PADRAO)], o = i >= 0 ? l[i] : { titulo: '', texto: '' };
  sheet(`<h2>${i >= 0 ? 'Editar oração' : 'Nova oração'}</h2><form id="fOra" class="stack" style="margin-top:12px"><div><label for="oT">Título</label><input type="text" id="oT" required value="${esc(o.titulo)}"></div><div><label for="oX">Texto</label><textarea id="oX" rows="12" required>${esc(o.texto)}</textarea></div><div class="bar"><button class="btn" type="submit">Salvar</button><button class="btn alt" type="button" data-close>Cancelar</button></div></form>`);
  $('fOra').onsubmit = async ev => { ev.preventDefault(); const v = { titulo: $('oT').value.trim(), texto: $('oX').value.trim() }; i >= 0 ? l[i] = v : l.push(v); try { await D.salvarDoc(S.eid, 'oracoes', { itens: l }); fecharSheet(); toast('Oração salva.'); } catch (x) { toast(erroMsg(x)); } };
}

/* ================= administração da equipe ================= */
function vEquipe() {
  const e = S.equipe, link = `${location.origin}${location.pathname}?e=${encodeURIComponent(S.eid)}&c=${encodeURIComponent(e.codigoConvite || '')}`;
  const ate = testeAte();
  $('view').innerHTML = `
  <div class="card"><h2>Assinatura</h2><p>${e.status === 'ativa' ? '<span class="pill ativa">Ativa</span>' : e.status === 'suspensa' ? '<span class="pill suspensa">Suspensa</span>' : `<span class="pill teste">Teste</span> até ${new Date(ate).toLocaleDateString('pt-BR')}`}</p><p class="note">Para assinar ou tirar dúvidas: ${esc(APP.suporte)}</p>${APP.whatsappCentral ? `<div class="bar">${btnWa(wa(APP.whatsappCentral, `Olá! Sou da ${e.nome} (${S.eid}) e quero falar sobre a assinatura do app Agenda da Equipe.`), 'Falar com a central')}</div>` : ''}</div>
  <div class="card"><h2>Enviar aviso à equipe</h2><p>Chega como notificação no celular de todos os casais que ativaram os avisos.</p><form id="fAviso" class="stack"><div><label for="avT">Título</label><input type="text" id="avT" maxlength="60" placeholder="Reunião transferida"></div><div><label for="avX">Mensagem</label><textarea id="avX" rows="3" maxlength="240" placeholder="A reunião de quarta será na casa da Denise e do Sebastião."></textarea></div><button class="btn" type="submit">Enviar aviso</button></form></div>
  <div class="card"><h2>Convidar os casais</h2><p>Envie o link pelo WhatsApp do grupo. Cada casal entra com a própria conta.</p>
    <div class="bar"><span class="code">${esc(e.codigoConvite || '—')}</span>${btnWa(wa('', `Olá! Vocês foram convidados para a agenda digital da ${e.nome}. Toquem no link, entrem com Google ou e-mail e pronto: ${link}`), 'Convidar pelo WhatsApp')}<button class="btn alt" data-a="copiar" data-t="${esc(link)}">Copiar link</button><button class="lnk" data-a="novoCodigo">Gerar novo código</button></div>
    <p class="note">Identificador da equipe: ${esc(S.eid)}</p></div>
  <div class="card"><h2>Casais da equipe (${S.membros.length})</h2><ul class="lista">${S.membros.map(m => `<li><span><span class="n">${esc(m.nome || 'Casal')}</span> <span class="s">${m.papel === 'admin' ? 'administrador' : 'membro'}</span></span>${m.id !== S.user.uid && podeEditar() ? `<span class="bar" style="margin:0">${m.papel === 'admin' ? `<button class="lnk" data-a="papel" data-u="${esc(m.id)}" data-p="membro">Tirar de administrador</button>` : `<button class="lnk" data-a="papel" data-u="${esc(m.id)}" data-p="admin">Tornar administrador</button>`}<button class="lnk" data-a="remover" data-u="${esc(m.id)}">Remover</button></span>` : ''}</li>`).join('')}</ul></div>
  <div class="card"><h2>Importar a agenda do ano</h2><p>Envie a agenda em Word (.docx, uma tabela por mês + cardápio) ou uma planilha (.xlsx, .ods, .csv) com as colunas Data, Hora, Evento, Tipo, Local, Responsável.</p>
    <div class="bar"><input type="file" id="fImp" accept=".docx,.xlsx,.xls,.ods,.csv" aria-label="Arquivo da agenda"><button class="btn alt" data-a="modelo">Baixar planilha modelo</button></div>
    <details style="margin-top:8px"><summary>Ou cole as linhas da planilha</summary><p class="note">Copie as células da planilha (com a linha de títulos: Data, Hora, Evento, Tipo, Local, Responsável) e cole aqui.</p><textarea id="tImp" rows="6" aria-label="Linhas da agenda"></textarea><div class="bar"><button class="btn alt" data-a="impTexto">Ler linhas</button></div></details><div id="prev"></div></div>
  <div class="card"><h2>Corrigir o ano da agenda importada</h2><p>Se a agenda veio de um arquivo de outro ano, as datas ficam no dia certo do mês mas no dia da semana errado. Aqui o app recalcula: feriados fixos ficam, Páscoa, Carnaval, Corpus Christi, Dia das Mães e dos Pais são recalculados, e os demais eventos mantêm o mesmo dia da semana. Aniversários não mudam.</p>
    <div class="grid2"><div><label for="cjDe">Ano do arquivo original</label><input type="number" id="cjDe" value="2024"></div><div><label for="cjPara">Ano da agenda no app</label><input type="number" id="cjPara" value="${new Date().getFullYear() + 1}"></div></div>
    <div class="bar"><button class="btn alt" data-a="verAjusteAno">Ver os ajustes</button></div></div>
  <div class="card"><h2>Limpar a agenda</h2><p>Apaga todos os eventos da equipe e do setor, de todos os anos, e mantém só os aniversários. Use antes de importar a agenda nova.</p><div class="bar"><button class="btn alt" data-a="limparAgenda">Apagar eventos e manter aniversários</button></div></div>
  <div class="card"><h2>Reuniões mensais</h2><p>Gere as datas pela regra da equipe.</p>
    <div class="grid2"><div><label for="gAno">Ano</label><input type="number" id="gAno" value="${new Date().getMonth() >= 10 ? new Date().getFullYear() + 1 : new Date().getFullYear()}"></div><div><label for="gHora">Hora</label><input type="time" id="gHora" value="20:00"></div>
    <div><label for="gSem">Semana do mês</label><select id="gSem"><option value="1">1ª</option><option value="2">2ª</option><option value="3" selected>3ª</option><option value="4">4ª</option><option value="-1">Última</option></select></div>
    <div><label for="gDia">Dia da semana</label><select id="gDia">${['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'].map((d, i) => `<option value="${i}"${i === 3 ? ' selected' : ''}>${d}</option>`).join('')}</select></div></div>
    <label style="margin-top:12px">Meses com reunião</label><div class="bar" id="gMeses">${MES.map((x, i) => `<button class="chip" data-a="gm" data-m="${i + 1}" aria-pressed="${gSel.has(i + 1)}">${x.slice(0, 3)}</button>`).join('')}</div>
    <label for="gCasais">Casais anfitriões em rodízio (um por linha, opcional)</label><textarea id="gCasais" rows="4">${esc((S.cardapios[new Date().getFullYear()]?.casais || []).join('\n'))}</textarea>
    <div class="bar"><button class="btn" data-a="gerar">Gerar reuniões</button><button class="btn alt" data-a="novoEv">+ Evento avulso</button></div></div>
  <div class="card"><h2>Dados da equipe</h2><form id="fEq" class="stack">
    <div class="grid2"><div><label for="eNome">Nome da equipe</label><input type="text" id="eNome" value="${esc(e.nome || '')}"></div><div><label for="eSetor">Setor / Região</label><input type="text" id="eSetor" value="${esc(e.setor || '')}"></div>
    <div><label for="eCid">Cidade</label><input type="text" id="eCid" value="${esc(e.cidade || '')}"></div><div><label for="eCe">Conselheiro espiritual</label><input type="text" id="eCe" value="${esc(e.ce || '')}"></div>
    <div><label for="ePad">Padroeira</label><input type="text" id="ePad" value="${esc(e.padroeira || '')}"></div><div><label for="eLoc">Local habitual das reuniões</label><input type="text" id="eLoc" value="${esc(e.local || '')}"></div></div>
    <button class="btn" type="submit">Salvar</button></form></div>
  <div class="card"><h2>Imagem da capa</h2><p>A imagem da padroeira no topo do app.</p><div class="bar"><input type="file" id="fCapa" accept="image/*" aria-label="Imagem da capa">${e.capa ? '<button class="lnk" data-a="tirarCapa">Remover imagem</button>' : ''}</div></div>
  <div class="card"><h2>Conteúdo da central</h2><p>O tema do ano e a Carta Mensal publicados pela central aparecem para a equipe automaticamente.</p>
    <label class="toggle"><input type="checkbox" id="uTema"${e.usarTemaCentral !== false ? ' checked' : ''}> <span>Mostrar o tema de estudo do ano</span></label>
    <label class="toggle"><input type="checkbox" id="uCarta"${e.usarCartaCentral !== false ? ' checked' : ''}> <span>Mostrar a Carta Mensal mais recente</span></label></div>`;
  $('fEq').onsubmit = async ev => { ev.preventDefault(); try { await D.atualizarEquipe(S.eid, { nome: $('eNome').value.trim(), setor: $('eSetor').value.trim(), cidade: $('eCid').value.trim(), ce: $('eCe').value.trim(), padroeira: $('ePad').value.trim(), local: $('eLoc').value.trim() }); toast('Dados salvos.'); } catch (x) { toast(erroMsg(x)); } };
  $('uTema').onchange = () => D.atualizarEquipe(S.eid, { usarTemaCentral: $('uTema').checked }).catch(x => toast(erroMsg(x)));
  $('uCarta').onchange = () => D.atualizarEquipe(S.eid, { usarCartaCentral: $('uCarta').checked }).catch(x => toast(erroMsg(x)));
  $('fCapa').onchange = async () => { const f = $('fCapa').files[0]; if (!f) return; try { const d = await reduzir(f); await D.atualizarEquipe(S.eid, { capa: d }); toast('Capa atualizada.'); } catch (x) { toast(x.message === 'img' ? 'Não consegui abrir essa imagem.' : erroMsg(x)); } };
  $('fImp').onchange = importar;
  $('fAviso').onsubmit = async ev => { ev.preventDefault(); const t = $('avT').value.trim(), x = $('avX').value.trim(); if (!x) return toast('Escreva a mensagem.');
    try { await D.enviarAviso(S.eid, { titulo: t || e.nome, texto: x, autor: S.user.uid }); $('avT').value = ''; $('avX').value = ''; toast('Aviso enviado aos casais.'); } catch (y) { toast(erroMsg(y)); } };
}
const gSel = new Set([2, 3, 4, 5, 6, 7, 8, 10, 11]);
function reduzir(file) { return new Promise((ok, no) => { const url = URL.createObjectURL(file); const im = new Image(); im.onload = () => { const k = Math.min(1, 480 / im.width, 800 / im.height); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', .82)); }; im.onerror = () => no(new Error('img')); im.src = url; }); }

function formEv(e = {}) {
  sheet(`<h2>${e.id ? 'Editar evento' : 'Novo evento'}</h2><form id="fEv" class="stack" style="margin-top:12px">
  <div class="grid2"><div><label for="fData">Data</label><input type="date" id="fData" required value="${esc(e.data || '')}"></div><div><label for="fHora">Hora</label><input type="time" id="fHora" value="${esc(e.hora || '')}"></div></div>
  <div><label for="fOri">Agenda</label><select id="fOri"><option value="equipe">Agenda da equipe</option><option value="setor"${(e.origem || (S.ori === 'setor' ? 'setor' : '')) === 'setor' ? ' selected' : ''}>Agenda do setor</option></select></div>
  <div><label for="fTit">Evento</label><input type="text" id="fTit" required value="${esc(e.titulo || '')}"></div>
  <div class="grid2"><div><label for="fTipo">Tipo</label><select id="fTipo">${Object.keys(TIPOS).map(t => `<option${t === (e.tipo || 'Reunião de equipe') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div><div><label for="fLoc">Local</label><input type="text" id="fLoc" value="${esc(e.local || '')}"></div></div>
  <div><label for="fResp">Responsável / casal anfitrião</label><input type="text" id="fResp" value="${esc(e.resp || '')}"></div>
  <div><label for="fObs">Observações</label><textarea id="fObs" rows="2">${esc(e.obs || '')}</textarea></div>
  <div class="bar"><button class="btn" type="submit">Salvar</button><button class="btn alt" type="button" data-close>Cancelar</button></div></form>`);
  $('fEv').onsubmit = async ev => {
    ev.preventDefault(); const o = { origem: $('fOri').value, data: $('fData').value, hora: $('fHora').value, titulo: $('fTit').value.trim(), tipo: $('fTipo').value, local: $('fLoc').value.trim(), resp: $('fResp').value.trim(), obs: $('fObs').value.trim(), atualizado: Date.now() };
    if (!o.data || !o.titulo) return; try { await D.salvarEvento(S.eid, e.id || null, o); fecharSheet(); toast('Evento salvo.'); } catch (x) { toast(erroMsg(x)); }
  };
}

async function importar() {
  const f = $('fImp').files[0]; if (!f) return; $('prev').innerHTML = '<p class="note">Lendo o arquivo…</p>';
  try { S.pending = await lerArquivo(f); S.pending.destino = 'equipe'; previa(); }
  catch (x) { console.warn(x); $('prev').innerHTML = '<p class="note">Não encontrei a agenda neste arquivo. Confira se é o modelo com uma tabela por mês ou uma planilha com a coluna Data.</p>'; }
}
function previa() {
  const P = S.pending, ok = P.eventos.filter(e => !e.erro), bad = P.eventos.filter(e => e.erro);
  const anos = [...new Set(ok.map(e => e.data.slice(0, 4)))].sort(); const pt = {}; ok.forEach(e => pt[e.tipo] = (pt[e.tipo] || 0) + 1);
  $('prev').innerHTML = `${P.ano ? `<div class="grid2" style="margin-top:12px"><div><label for="anoImp">Ano da agenda</label><input type="number" id="anoImp" value="${P.ano}"></div><p class="note" style="align-self:end">${P.anoTexto && P.anoTexto !== P.ano ? `O arquivo cita ${P.anoTexto}, mas os dias da semana batem com ${P.ano}.` : 'Ano identificado pelos dias da semana.'}</p></div>` : ''}
  <h3 style="margin:14px 0 6px;font-size:20px">${ok.length} evento(s)${bad.length ? ` · ${bad.length} com problema` : ''}</h3><p class="note">${Object.entries(pt).map(([t, n]) => `${esc(t)}: ${n}`).join(' · ')}${P.cardapio ? ` · cardápio de ${P.cardapio.casais.length} casais` : ''}</p>
  <div class="scroll"><table><thead><tr><th>Data</th><th>Evento</th><th>Tipo</th></tr></thead><tbody>${P.eventos.slice(0, 60).map(e => e.erro ? `<tr><td class="bad" colspan="3">${esc(e.linha)}: ${esc(e.erro)}</td></tr>` : `<tr><td style="white-space:nowrap">${pd(e.data).toLocaleDateString('pt-BR')}</td><td>${esc(e.titulo)}</td><td style="white-space:nowrap">${esc(e.tipo)}</td></tr>`).join('')}</tbody></table></div>
  <label style="margin-top:12px">Importar para</label><label class="radio"><input type="radio" name="dest" value="equipe" checked> Agenda da equipe</label><label class="radio"><input type="radio" name="dest" value="setor"> Agenda do setor</label>
  <label class="radio"><input type="radio" name="modo" value="sub" checked> Substituir os eventos de ${esc(anos.join(', ') || '—')} dessa agenda (aniversários são mantidos)</label><label class="radio"><input type="radio" name="modo" value="add"> Apenas adicionar</label>
  <div class="bar"><button class="btn" id="doImp">Importar</button><button class="btn alt" id="cancImp">Cancelar</button><span class="note" id="prog"></span></div>`;
  if ($('anoImp')) $('anoImp').onchange = () => { const a = +$('anoImp').value; if (a > 1999 && a < 2101) { datar(P, a); previa(); } };
  $('cancImp').onclick = () => { S.pending = null; $('prev').innerHTML = ''; $('fImp').value = ''; };
  $('doImp').onclick = async () => {
    $('doImp').disabled = true; const dest = document.querySelector('input[name=dest]:checked').value, sub = document.querySelector('input[name=modo]:checked').value === 'sub';
    const apagar = sub ? S.raw.filter(e => e.origem === dest && e.tipo !== 'Aniversário' && anos.includes(e.data.slice(0, 4))).map(e => e.id) : [];
    const ja = new Set(S.raw.filter(e => e.tipo === 'Aniversário').map(e => e.data.slice(5) + norm(e.titulo)));
    const criar = ok.filter(e => !(e.tipo === 'Aniversário' && ja.has(e.data.slice(5) + norm(e.titulo)))).map(e => ({ origem: dest, data: e.data, hora: e.hora || '', titulo: e.titulo, tipo: e.tipo, local: e.local || '', resp: e.resp || '', obs: e.obs || '', atualizado: Date.now() }));
    try {
      if (P.cardapio && P.ano && dest === 'equipe') await D.salvarDoc(S.eid, 'cardapio-' + P.ano, P.cardapio);
      await D.lote(S.eid, { apagar, criar }, (a, b) => $('prog') && ($('prog').textContent = `Salvando ${a}/${b}…`));
      toast(`Agenda importada: ${criar.length} evento(s).`); S.pending = null; location.hash = '#agenda';
    } catch (x) { $('prog').textContent = erroMsg(x); $('doImp').disabled = false; }
  };
}
function nth(y, m, n, wd) { if (n > 0) { const d = new Date(y, m - 1, 1); const day = 1 + ((wd - d.getDay() + 7) % 7) + 7 * (n - 1); return day <= new Date(y, m, 0).getDate() ? day : null; } const l = new Date(y, m, 0); return l.getDate() - ((l.getDay() - wd + 7) % 7); }
function gerar() {
  const a = +$('gAno').value, n = +$('gSem').value, wd = +$('gDia').value, h = $('gHora').value, casais = $('gCasais').value.split('\n').map(x => x.trim()).filter(Boolean);
  const l = [...gSel].sort((x, y) => x - y).map((m, i) => { const d = nth(a, m, n, wd); return d && { origem: 'equipe', data: ymd(a, m, d), hora: h, titulo: 'Reunião de equipe', tipo: 'Reunião de equipe', local: S.equipe.local || '', resp: casais.length ? casais[i % casais.length] : '', obs: '', atualizado: Date.now() }; }).filter(Boolean);
  if (!l.length) return toast('Escolha ao menos um mês.');
  const exist = S.raw.filter(e => e.origem === 'equipe' && e.tipo === 'Reunião de equipe' && e.data.startsWith(a + '-'));
  sheet(`<h2>Gerar ${l.length} reuniões</h2><div class="scroll"><table><tbody>${l.map(e => `<tr><td style="white-space:nowrap">${pd(e.data).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}</td><td>${esc(e.hora)}</td><td>${esc(e.resp)}</td></tr>`).join('')}</tbody></table></div>
  ${exist.length ? `<label class="radio"><input type="checkbox" id="gRep" checked> Substituir as ${exist.length} reuniões já cadastradas em ${a}</label>` : ''}<div class="bar"><button class="btn" id="gOk">Salvar na agenda</button><button class="btn alt" data-close>Cancelar</button></div>`);
  $('gOk').onclick = async () => { $('gOk').disabled = true; try { await D.lote(S.eid, { apagar: exist.length && $('gRep').checked ? exist.map(e => e.id) : [], criar: l }); fecharSheet(); toast('Reuniões adicionadas.'); } catch (x) { toast(erroMsg(x)); $('gOk').disabled = false; } };
}

/* ================= central ================= */
function vCentral() {
  const pend = S.sols.filter(s => s.status === 'pendente'), y = new Date().getFullYear();
  const cont = { teste: 0, ativa: 0, suspensa: 0 }; S.equipes.forEach(e => cont[e.status] = (cont[e.status] || 0) + 1);
  const tAno = +(($('ctAno')?.value) || y), t = S.temas[tAno] || S.temas[String(tAno)] || {};
  $('view').innerHTML = `
  <div class="grid3" style="margin-top:8px"><div class="kpi"><b>${S.equipes.length}</b><span>equipes</span></div><div class="kpi"><b>${cont.teste || 0}</b><span>em teste</span></div><div class="kpi"><b>${cont.ativa || 0}</b><span>assinantes</span></div></div>
  <div class="card"><h2>Pedidos de acesso${pend.length ? ` (${pend.length})` : ''}</h2>${pend.length ? `<ul class="lista">${pend.map(s => `<li><span><span class="n">${esc(s.nomeEquipe)}</span><br><span class="s">${esc(s.casal || '')} · ${esc([s.setor, s.cidade].filter(Boolean).join(', '))} · ${esc(s.email || '')} ${esc(s.telefone || '')}</span></span><span class="bar" style="margin:0"><button class="btn" data-a="aprovar" data-u="${esc(s.id)}">Aprovar (${APP.diasDeTeste} dias)</button><button class="lnk" data-a="recusar" data-u="${esc(s.id)}">Recusar</button></span></li>`).join('')}</ul>` : '<p>Nenhum pedido pendente.</p>'}</div>
  ${(() => { const ap = S.sols.filter(s => s.status === 'aprovada').slice(0, 8); return ap.length ? `<div class="card"><h2>Aprovados recentemente</h2><p>Avise o casal de que a equipe foi liberada.</p><ul class="lista">${ap.map(s => `<li><span><span class="n">${esc(s.nomeEquipe)}</span><br><span class="s">${esc(s.casal || '')} · ${esc(s.telefone || 'sem telefone')}</span></span>${btnWa(wa(s.telefone, msgAprovado(s)), 'Avisar')}</li>`).join('')}</ul></div>` : ''; })()}
  <div class="card"><h2>Aviso para todas as equipes</h2><p>Notificação para os casais de todas as equipes ativas.</p><form id="fGeral" class="stack"><div><label for="agT">Título</label><input type="text" id="agT" maxlength="60"></div><div><label for="agX">Mensagem</label><textarea id="agX" rows="3" maxlength="240"></textarea></div><button class="btn" type="submit">Enviar a todas</button></form></div>
  ${cardNotif()}
  <div class="card"><h2>Equipes</h2>${S.equipes.length ? `<ul class="lista">${S.equipes.map(e => { const ate = D.ms(e.testeAte); return `<li><span><span class="n">${esc(e.nome)}</span> <span class="pill ${esc(e.status)}">${esc(e.status)}</span><br><span class="s">${esc([e.setor, e.cidade].filter(Boolean).join(' · '))}${e.status === 'teste' ? ' · teste até ' + new Date(ate).toLocaleDateString('pt-BR') : ''} · ${esc(e.id)}</span></span><span class="bar" style="margin:0"><button class="lnk" data-a="mais30" data-e="${esc(e.id)}">+30 dias</button>${e.status !== 'ativa' ? `<button class="lnk" data-a="ativar" data-e="${esc(e.id)}">Ativar assinatura</button>` : ''}${e.status !== 'suspensa' ? `<button class="lnk" data-a="suspender" data-e="${esc(e.id)}">Suspender</button>` : ''}</span></li>`; }).join('')}</ul>` : '<p>Nenhuma equipe ainda.</p>'}</div>
  ${S.eid ? '' : `<div class="card"><h2>Criar a minha equipe</h2><p>Para a central também usar a agenda: cria a equipe já com vocês como administradores, sem passar por pedido.</p><div class="grid2"><div><label for="meNome">Nome da equipe</label><input type="text" id="meNome" placeholder="Equipe Nossa Senhora …"></div><div><label for="meCasal">Casal responsável</label><input type="text" id="meCasal" value="${esc(S.user?.displayName || '')}"></div><div><label for="meSetor">Setor</label><input type="text" id="meSetor"></div><div><label for="meCidade">Cidade</label><input type="text" id="meCidade"></div></div><div class="bar"><button class="btn" data-a="minhaEquipe">Criar equipe</button></div></div>`}
  <div class="card"><h2>Pasta do Google Drive</h2><p>Solte os PDFs nesta pasta (compartilhada como “Qualquer pessoa com o link”). A Central encontra as cartas novas pelo nome do arquivo, como <b>ENS-CM-575.pdf</b>, e publica com um toque.</p>
    <div class="bar"><input type="text" id="cfPasta" placeholder="https://drive.google.com/drive/folders/…" value="${esc(S.cfg.pastaDrive ? 'https://drive.google.com/drive/folders/' + S.cfg.pastaDrive : '')}" style="flex:1"><button class="btn alt" data-a="salvarPasta">Salvar</button>${S.cfg.pastaDrive ? '<button class="btn" data-a="buscarPasta">Procurar PDFs novos</button>' : ''}</div><div id="pastaRes">${pastaHTML()}</div></div>
  <div class="card"><h2>Tema de estudo do ano</h2><p>Publicado para todas as equipes. Envie o PDF e toque em “Ler sumário do PDF”.</p>
    <div class="grid2"><div><label for="ctAno">Ano</label><input type="number" id="ctAno" value="${tAno}"></div><div><label for="ctTit">Título</label><input type="text" id="ctTit" value="${esc(t.titulo || '')}"></div>
    <div><label for="ctAud">Link do áudio</label><input type="text" id="ctAud" value="${esc(t.audio || '')}"></div><div><label for="ctOfi">Link oficial</label><input type="text" id="ctOfi" value="${esc(t.oficial || '')}"></div></div>
    <div style="margin-top:10px"><label for="ctDrive">Link do PDF no Google Drive</label><input type="text" id="ctDrive" placeholder="https://drive.google.com/file/d/…/view" value="${esc(String(t.pdf || '').startsWith('drive:') ? 'https://drive.google.com/file/d/' + t.pdf.slice(6) + '/view' : '')}"><p class="note">No Drive: Compartilhar → Acesso geral → “Qualquer pessoa com o link” (leitor) → Copiar link.</p></div>
    ${podeEnviarArquivo() ? `<label for="ctPdf">${D.demo ? 'Ou envie o arquivo (demonstração)' : 'Ou envie o arquivo'} ${t.pdf && !String(t.pdf).startsWith('drive:') ? '(já enviado)' : ''}</label><div class="bar"><input type="file" id="ctPdf" accept="application/pdf,.pdf"></div>` : ''}
    <div class="bar"><button class="btn alt" data-a="lerSumTema">Ler sumário do PDF</button></div>
    <div class="grid2"><div><label for="ctDes">Páginas antes da página 1</label><input type="number" id="ctDes" min="0" value="${t.desloc || 0}"></div></div>
    <label for="ctCaps" style="margin-top:10px">Capítulos — mês; título; página impressa (use - no mês para textos sem reunião)</label><textarea id="ctCaps" rows="9">${esc((t.capitulos || []).map(c => `${c.mes ? MES[c.mes - 1].slice(0, 3) : '-'}; ${c.titulo}; ${c.pagina}`).join('\n'))}</textarea>
    <div class="bar"><button class="btn" data-a="salvarTema">Publicar tema</button><span class="note" id="ctProg"></span></div></div>
  <div class="card"><h2>Carta Mensal</h2><p>Ao publicar, a carta aparece na hora para todas as equipes.</p>
    <div class="grid2"><div><label for="ckNum">Número</label><input type="number" id="ckNum" value="${(+S.cartas[0]?.numero || 0) + (S.cartas.length ? 1 : 0) || ''}"></div><div><label for="ckMes">Primeiro mês</label><input type="month" id="ckMes"></div>
    <div><label for="ckPer">Período</label><input type="text" id="ckPer" placeholder="janeiro/fevereiro de ${y + 1}"></div><div><label for="ckUrl">Link oficial (opcional)</label><input type="text" id="ckUrl"></div></div>
    <div style="margin-top:10px"><label for="ckDrive">Link do PDF no Google Drive</label><input type="text" id="ckDrive" placeholder="https://drive.google.com/file/d/…/view"><p class="note">Baixe a carta no site da ENS, suba no seu Drive, compartilhe como “Qualquer pessoa com o link” e cole aqui.</p></div>
    ${podeEnviarArquivo() ? `<label for="ckPdf">${D.demo ? 'Ou envie o arquivo (demonstração)' : 'Ou envie o arquivo'}</label><div class="bar"><input type="file" id="ckPdf" accept="application/pdf,.pdf"></div>` : ''}<span class="note" id="ckProg"></span>
    <div class="bar"><button class="btn" data-a="publicarCarta">Publicar carta</button></div>
    ${S.cartas.length ? `<ul class="lista">${S.cartas.map(c => `<li><span><span class="n">Nº ${esc(c.numero)}</span> <span class="s">${esc(c.periodo || '')} · ${(c.sumario || []).length} matérias</span></span><span class="bar" style="margin:0">${c.pdf ? `<button class="lnk" data-a="lerCarta" data-id="${esc(c.id)}">Ler</button>` : ''}<button class="lnk" data-a="delCarta" data-id="${esc(c.id)}">Excluir</button></span></li>`).join('')}</ul>` : ''}</div>`;
  $('ctAno').onchange = () => render();
  $('fGeral').onsubmit = ev => { ev.preventDefault(); const t = $('agT').value.trim(), x = $('agX').value.trim(); if (!x) return toast('Escreva a mensagem.');
    confirmar('Enviar a todas as equipes?', `“${esc(t || 'Aviso')}: ${esc(x)}” vai para todos os casais com notificações ativas.`, async () => { await D.enviarAvisoGeral({ titulo: t || 'Aviso', texto: x, autor: S.user.uid }); $('agT').value = ''; $('agX').value = ''; toast('Aviso enviado.'); }, 'Enviar'); };
}
const msgAprovado = s => `Olá, ${s.casal || ''}! A ${s.nomeEquipe} foi aprovada no app Agenda da Equipe. Vocês têm ${APP.diasDeTeste} dias de teste grátis. Acessem ${urlApp()} e entrem com a mesma conta${s.email ? ' (' + s.email + ')' : ''}. No menu Administrar dá para importar a agenda e convidar os casais.`;
function sheetAprovado(s) {
  sheet(`<span class="pill aprovada">Aprovada</span><h2 style="margin-top:10px">${esc(s.nomeEquipe)} liberada</h2><p>${esc(s.casal || 'O casal')} já é administrador. ${s.telefone ? 'Avise pelo WhatsApp com a mensagem pronta:' : 'O pedido não tem telefone; você pode escolher o contato no WhatsApp.'}</p>
  <div class="bar">${btnWa(wa(s.telefone, msgAprovado(s)), 'Avisar pelo WhatsApp')}<button class="btn alt" data-close>Fechar</button></div><p class="note">Se o casal ativou as notificações, ele também recebe um aviso no celular.</p>`);
}
function parseCaps(txt) { const M3 = MES.map(m => norm(m).slice(0, 3)); return txt.split('\n').map(l => l.split(/[;|]/).map(x => x.trim())).filter(p => p.length >= 2 && p[0]).map(p => { const a = norm(p[0]); let mes = parseInt(a, 10); if (/^[-–—]?$/.test(a)) mes = 0; else if (!(mes >= 1 && mes <= 12)) mes = M3.indexOf(a.slice(0, 3)) + 1; return { mes, titulo: p[1], pagina: parseInt(p[2], 10) || 0 }; }).filter(c => c.mes >= 0 && c.mes <= 12 && c.titulo && c.pagina > 0); }
async function lerSumTema() {
  const f = $('ctPdf')?.files[0], t = S.temas[$('ctAno').value], dv = driveId($('ctDrive').value); $('ctProg').textContent = 'Lendo o PDF…';
  try {
    const url = f ? URL.createObjectURL(f) : dv ? await pdfUrl('drive:' + dv) : t?.pdf ? await pdfUrl(t.pdf) : null; if (!url) { $('ctProg').textContent = 'Cole o link do Drive (ou escolha o arquivo) primeiro.'; return; }
    const r = await analisarPdf(url); if (!r.sumario.length) { $('ctProg').textContent = 'Não encontrei o sumário. Preencha à mão.'; return; }
    const ms = [2, 3, 4, 5, 6, 7, 8, 10, 11, 12]; let i = 0;
    $('ctCaps').value = r.sumario.map(c => `${/cap[ií]tulo/i.test(c.titulo) && i < ms.length ? MES[ms[i++] - 1].slice(0, 3) : '-'}; ${c.titulo}; ${c.pagina}`).join('\n'); $('ctDes').value = r.desloc;
    $('ctProg').textContent = `${r.sumario.length} itens, diferença de ${r.desloc} página(s). Confira os meses e publique.`;
  } catch (x) { console.warn(x); $('ctProg').textContent = 'Não consegui ler o PDF. Se é do Drive, confira se o compartilhamento está como “Qualquer pessoa com o link”.'; }
}
async function salvarTema() {
  const ano = +$('ctAno').value; if (!(ano > 1999)) return; const old = S.temas[ano] || S.temas[String(ano)] || {}; const f = $('ctPdf')?.files[0], dv = driveId($('ctDrive').value);
  if ($('ctDrive').value.trim() && !dv && !f) return toast('Não reconheci o link do Drive.');
  $('ctProg').textContent = f ? 'Enviando o PDF…' : 'Publicando…';
  try {
    const limpou = String(old.pdf || '').startsWith('drive:') && !$('ctDrive').value.trim();
    const pdf = f ? await D.enviarArquivo(`central/temas/${ano}-${Date.now()}.pdf`, f, 'application/pdf') : dv ? 'drive:' + dv : limpou ? '' : old.pdf || '';
    await D.salvarTema(ano, { titulo: $('ctTit').value.trim(), audio: $('ctAud').value.trim(), oficial: $('ctOfi').value.trim(), desloc: Math.max(0, +$('ctDes').value || 0), capitulos: parseCaps($('ctCaps').value), pdf, atualizado: Date.now() });
    $('ctProg').textContent = ''; toast(`Tema ${ano} publicado para todas as equipes.`);
  } catch (x) { $('ctProg').textContent = erroMsg(x); }
}
async function publicarCarta() {
  const num = +$('ckNum').value, mes = $('ckMes').value, f = $('ckPdf')?.files[0], dv = driveId($('ckDrive').value);
  if (!num || !/^\d{4}-\d{2}$/.test(mes)) return toast('Informe o número e o primeiro mês.');
  if (!f && !dv) return toast($('ckDrive').value.trim() ? 'Não reconheci o link do Drive.' : 'Cole o link do PDF no Drive.');
  $('ckProg').textContent = 'Lendo o índice da carta…';
  try {
    let r = { sumario: [], desloc: 0 };
    try { r = await analisarPdf(f ? URL.createObjectURL(f) : await pdfUrl('drive:' + dv)); } catch (x) { if (!f) { $('ckProg').textContent = 'Não consegui abrir o PDF do Drive. Confira se o compartilhamento está como “Qualquer pessoa com o link”.'; return; } }
    $('ckProg').textContent = 'Publicando…';
    const pdf = f ? await D.enviarArquivo(`central/cartas/${num}-${Date.now()}.pdf`, f, 'application/pdf') : 'drive:' + dv;
    await D.salvarCarta(String(num), { numero: num, mesInicio: mes, periodo: $('ckPer').value.trim(), url: $('ckUrl').value.trim(), pdf, desloc: r.desloc, sumario: r.sumario, publicado: Date.now() });
    $('ckProg').textContent = ''; toast(`Carta nº ${num} publicada (${r.sumario.length} matérias no sumário).`);
  } catch (x) { $('ckProg').textContent = erroMsg(x); }
}

/* ================= casais (cadastro) ================= */
const dm = d => d ? pd(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
const meuCasal = () => S.casais.find(c => c.uid && c.uid === S.user?.uid);
const podeEditarCasal = c => podeEditar() || (c && c.uid === S.user?.uid && ativa());
function linhaTel(rot, t) { if (!t) return ''; const n = String(t).replace(/\D/g, ''); return `<div class="o">${esc(rot)}: <a class="lnk" href="tel:${esc(n)}">${esc(t)}</a> · <a class="lnk" href="${esc(wa(t, ''))}" target="_blank" rel="noopener">WhatsApp</a></div>`; }
function vCasais() {
  $('view').innerHTML = `<div class="bar"><input type="search" id="qc" placeholder="Buscar casal, bairro, filhos…" aria-label="Buscar casal" value="${esc($('qc')?.value || '')}"></div>
  ${podeEditar() ? `<div class="bar"><button class="chip" data-a="novoCasal">+ Adicionar casal</button><button class="chip" data-a="impCasais">Importar planilha</button><button class="chip" data-a="modeloCasais">Planilha modelo</button><button class="chip" data-a="anivCasais">Levar aniversários para a agenda</button></div><input type="file" id="fCasais" accept=".xlsx,.xls,.ods,.csv" hidden>` : ''}
  ${!S.casais.length ? `<div class="empty">${podeEditar() ? 'Nenhum casal cadastrado. Adicione um a um ou importe a planilha.' : 'O administrador ainda não cadastrou os casais.'}</div>` : ''}
  <div class="grid2" id="lc"></div>
  <p class="note" style="margin-top:14px">Os dados dos casais só aparecem para quem é da equipe.${meuCasal() ? '' : S.casais.length && !podeEditar() ? ' Para editar a ficha de vocês, peça ao administrador para vinculá-la à sua conta.' : ''}</p>`;
  listaCasais(); $('qc').oninput = listaCasais;
  const fi = $('fCasais'); if (fi) fi.onchange = importarCasais;
}
function listaCasais() {
  const q = norm($('qc')?.value || '');
  const l = S.casais.filter(c => !q || norm([c.casal, c.ele, c.ela, c.bairro, c.cidade, c.filhos].join(' ')).includes(q));
  $('lc').innerHTML = l.map(c => { const end = [c.endereco, c.bairro, c.cidade, c.cep].filter(Boolean).join(', ');
    return `<div class="card" style="margin:0"><h2>${esc(c.casal)}</h2>${c.ele || c.ela ? `<p style="margin:0 0 8px">${esc([c.ele, c.ela].filter(Boolean).join(' e '))}</p>` : ''}
    ${end ? `<div class="o"><a class="lnk" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(end)}" target="_blank" rel="noopener">${esc(end)}</a></div>` : ''}
    ${linhaTel(c.ele || 'Ele', c.telEle)}${linhaTel(c.ela || 'Ela', c.telEla)}
    ${c.email ? `<div class="o">${String(c.email).split(/\s*[\/;,]\s*/).filter(Boolean).map(e => `<a class="lnk" href="mailto:${esc(e)}">${esc(e)}</a>`).join(' · ')}</div>` : ''}
    <div class="m" style="margin-top:6px">${[c.nascEle && `${esc(c.ele || 'Ele')} ${dm(c.nascEle)}`, c.nascEla && `${esc(c.ela || 'Ela')} ${dm(c.nascEla)}`, c.casamento && `Casamento ${dm(c.casamento)}`].filter(Boolean).join(' · ')}</div>
    ${c.filhos ? `<div class="o">Filhos: ${esc(c.filhos)}</div>` : ''}${c.obs ? `<div class="o">${esc(c.obs)}</div>` : ''}
    ${podeEditarCasal(c) ? `<div class="acts"><button class="lnk" data-a="editCasal" data-id="${esc(c.id)}">Editar</button>${podeEditar() ? `<button class="lnk" data-a="delCasal" data-id="${esc(c.id)}">Excluir</button>` : ''}</div>` : ''}</div>`; }).join('') || (S.casais.length ? '<div class="empty">Nenhum casal encontrado.</div>' : '');
}
function formCasal(c = {}) {
  const adm = podeEditar(); const f = (id, rot, v, tipo = 'text', extra = '') => `<div><label for="${id}">${rot}</label><input type="${tipo}" id="${id}" value="${esc(v || '')}" ${extra}></div>`;
  sheet(`<h2>${c.id ? 'Editar casal' : 'Novo casal'}</h2><form id="fCasal" class="stack" style="margin-top:12px">
  ${f('kc', 'Como o casal é chamado', c.casal, 'text', 'required placeholder="Elaine e Tony"')}
  <div class="grid2">${f('kEle', 'Ele', c.ele)}${f('kEla', 'Ela', c.ela)}${f('kTe', 'Telefone dele', c.telEle, 'text', 'inputmode="tel"')}${f('kTa', 'Telefone dela', c.telEla, 'text', 'inputmode="tel"')}${f('kNe', 'Nascimento dele', c.nascEle, 'date')}${f('kNa', 'Nascimento dela', c.nascEla, 'date')}</div>
  ${f('kCas', 'Data de casamento', c.casamento, 'date')}${f('kMail', 'E-mail', c.email, 'text', 'inputmode="email"')}${f('kEnd', 'Endereço (rua e número)', c.endereco)}
  <div class="grid2">${f('kBai', 'Bairro', c.bairro)}${f('kCid', 'Cidade', c.cidade)}${f('kCep', 'CEP', c.cep, 'text', 'inputmode="numeric"')}</div>
  ${f('kFil', 'Filhos', c.filhos, 'text', 'placeholder="Ana (12), Pedro (9)"')}<div><label for="kObs">Observações</label><textarea id="kObs" rows="2">${esc(c.obs || '')}</textarea></div>
  ${adm ? `<div><label for="kUid">Conta do casal no app (para eles editarem a própria ficha)</label><select id="kUid"><option value="">— nenhuma —</option>${S.membros.map(m => `<option value="${esc(m.id)}"${m.id === c.uid ? ' selected' : ''}>${esc(m.nome || m.id)}</option>`).join('')}</select></div>` : ''}
  <div class="bar"><button class="btn" type="submit">Salvar</button><button class="btn alt" type="button" data-close>Cancelar</button></div></form>`);
  $('fCasal').onsubmit = async ev => {
    ev.preventDefault(); const g = id => $(id).value.trim();
    const o = { casal: g('kc'), ele: g('kEle'), ela: g('kEla'), telEle: g('kTe'), telEla: g('kTa'), nascEle: g('kNe'), nascEla: g('kNa'), casamento: g('kCas'), email: g('kMail'), endereco: g('kEnd'), bairro: g('kBai'), cidade: g('kCid'), cep: g('kCep'), filhos: g('kFil'), obs: g('kObs'), uid: adm ? $('kUid').value : (c.uid || ''), atualizado: Date.now() };
    if (!o.casal) return; try { await D.salvarCasal(S.eid, c.id || null, o); fecharSheet(); toast('Ficha salva.'); } catch (x) { toast(erroMsg(x)); }
  };
}
async function importarCasais() {
  const f = $('fCasais').files[0]; if (!f) return;
  try {
    const l = await lerCasais(f); $('fCasais').value = '';
    if (!l.length) return toast('Não encontrei casais na planilha.');
    const ja = new Set(S.casais.map(c => norm(c.casal)));
    const novos = l.filter(c => !ja.has(norm(c.casal))), rep = l.length - novos.length;
    sheet(`<h2>Importar ${novos.length} casal(is)</h2>${rep ? `<p>${rep} já estavam cadastrados e serão ignorados.</p>` : ''}<div class="scroll"><table><thead><tr><th>Casal</th><th>Cidade</th><th>Aniversários</th></tr></thead><tbody>${novos.slice(0, 50).map(c => `<tr><td>${esc(c.casal)}</td><td>${esc(c.cidade || c.bairro)}</td><td style="white-space:nowrap">${[dm(c.nascEle), dm(c.nascEla), c.casamento && 'casamento ' + dm(c.casamento)].filter(Boolean).join(' · ')}</td></tr>`).join('')}</tbody></table></div>
    <div class="bar"><button class="btn" id="icOk"${novos.length ? '' : ' disabled'}>Importar</button><button class="btn alt" data-close>Cancelar</button></div>`);
    $('icOk').onclick = async () => { $('icOk').disabled = true; try { await D.loteCasais(S.eid, novos.map(c => ({ ...c, atualizado: Date.now() }))); fecharSheet(); toast(`${novos.length} casal(is) importados.`); } catch (x) { toast(erroMsg(x)); $('icOk').disabled = false; } };
  } catch (x) { console.warn(x); toast(x.message === 'cabecalho' ? 'Não reconheci as colunas. Use a planilha modelo.' : 'Não consegui ler a planilha.'); }
}
function anivCasais() {
  const deFichas = S.raw.filter(e => e.casalId).map(e => e.id);
  const manuais = new Set(S.raw.filter(e => !e.casalId && e.tipo === 'Aniversário').map(e => e.data.slice(5) + norm(e.titulo)));
  const novos = [];
  for (const c of S.casais) {
    const add = (d, titulo) => { if (d && !manuais.has(d.slice(5) + norm(titulo))) novos.push({ origem: 'equipe', data: d, hora: '', titulo, tipo: 'Aniversário', local: '', resp: '', obs: '', casalId: c.id, atualizado: Date.now() }); };
    add(c.nascEle, c.ele ? `Aniversário do ${c.ele}` : `Aniversário dele (${c.casal})`);
    add(c.nascEla, c.ela ? `Aniversário da ${c.ela}` : `Aniversário dela (${c.casal})`);
    add(c.casamento, `Aniv. de casamento ${c.casal}`);
  }
  if (!novos.length && !deFichas.length) return toast('Nenhuma data nova nas fichas dos casais.');
  confirmar('Levar aniversários para a agenda?', `${novos.length} data(s) das fichas entram na agenda e se repetem todo ano.${deFichas.length ? ' As que vieram das fichas antes são atualizadas.' : ''} Aniversários iguais já cadastrados à mão não são duplicados.`,
    () => D.lote(S.eid, { apagar: deFichas, criar: novos }), 'Levar para a agenda');
}

/* ================= corrigir ano ================= */
function pascoa(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da); }
const somaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const nDomingo = (y, mes, n) => { const d = new Date(y, mes - 1, 1); return new Date(y, mes - 1, 1 + ((7 - d.getDay()) % 7) + 7 * (n - 1)); };
function dataNova(ev, de, para) {
  const t = norm(ev.titulo), [, m, d] = ev.data.split('-').map(Number), P = pascoa(para);
  const mov = [[/carnaval/, -47], [/cinzas/, -46], [/ramos/, -7], [/paixao|sexta.feira santa/, -2], [/aleluia|sabado santo/, -1], [/pascoa/, 0], [/ascensao/, 39], [/pentecostes/, 49], [/corpus christi/, 60]];
  for (const [r, n] of mov) if (r.test(t)) return somaDias(P, n);
  if (/dia das maes/.test(t)) return nDomingo(para, 5, 2);
  if (/dia dos pais/.test(t)) return nDomingo(para, 8, 2);
  if (/confraterniza|ano novo|tiradentes|trabalho|libertacao|abolicao|independencia|aparecida|finados|proclamacao|consciencia negra|natal\b|vespera de natal|reveillon|caffarel|eleicao/.test(t)) return null;
  const orig = new Date(de, m - 1, d), alvo = new Date(para, m - 1, d); if (orig.getMonth() !== m - 1) return null;
  let s = (orig.getDay() - alvo.getDay() + 7) % 7; if (s > 3) s -= 7; return s ? somaDias(alvo, s) : null;
}
function verAjusteAno() {
  const de = +$('cjDe').value, para = +$('cjPara').value; if (!(de > 1999 && para > 1999) || de === para) return toast('Informe os dois anos.');
  const mud = [];
  for (const e of S.raw) { if (e.tipo === 'Aniversário' || !e.data.startsWith(para + '-')) continue; const n = dataNova(e, de, para); if (!n) continue; const nd = ymd(n.getFullYear(), n.getMonth() + 1, n.getDate()); if (nd !== e.data) mud.push({ e, nd }); }
  if (!mud.length) return toast('Nenhuma data precisa de ajuste.');
  const f = x => { const d = pd(x); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${SEM[d.getDay()]}`; };
  sheet(`<h2>Ajustar ${mud.length} evento(s) para ${para}</h2><p class="note">Confira antes de aplicar. Feriados de data fixa e aniversários não mudam.</p><div class="scroll"><table><thead><tr><th>Evento</th><th>Antes</th><th>Depois</th></tr></thead><tbody>${mud.map(x => `<tr><td>${esc(x.e.titulo)}</td><td style="white-space:nowrap">${f(x.e.data)}</td><td style="white-space:nowrap"><b>${f(x.nd)}</b></td></tr>`).join('')}</tbody></table></div>
  <div class="bar"><button class="btn" id="ajOk">Aplicar ajustes</button><button class="btn alt" data-close>Cancelar</button></div>`);
  $('ajOk').onclick = async () => { $('ajOk').disabled = true; try { for (const x of mud) { const { id, ...o } = x.e; await D.salvarEvento(S.eid, id, { ...o, data: x.nd, atualizado: Date.now() }); } fecharSheet(); toast(`${mud.length} data(s) ajustadas para ${para}.`); } catch (er) { toast(erroMsg(er)); $('ajOk').disabled = false; } };
}

/* ================= ações (delegação) ================= */
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-a],[data-close]'); if (!b) return;
  if (b.hasAttribute('data-close')) return fecharSheet();
  const a = b.dataset.a, ds = b.dataset;
  const run = async (fn, ok) => { try { await fn(); if (ok) toast(ok); } catch (x) { toast(erroMsg(x)); } };
  switch (a) {
    case 'google': return run(() => D.entrarGoogle());
    case 'entrarDemo': return D.entrarGoogle();
    case 'alternar': criando = !criando; $('lNomeBox').hidden = !criando; $('lBtn').textContent = criando ? 'Criar conta' : 'Entrar'; $('lAlt').textContent = criando ? 'Já tenho conta' : 'Criar conta'; return;
    case 'esqueci': { const e = $('lEmail').value.trim(); if (!e) return toast('Digite seu e-mail primeiro.'); return run(() => D.redefinirSenha(e), 'Enviamos um link para redefinir a senha.'); }
    case 'tipo': S.tipoF.has(ds.t) ? S.tipoF.delete(ds.t) : S.tipoF.add(ds.t); return render();
    case 'past': S.showPast = !S.showPast; return render();
    case 'novoEv': return formEv();
    case 'editEv': return formEv(S.raw.find(x => x.id === ds.id));
    case 'delEv': { const e = S.raw.find(x => x.id === ds.id); if (e) confirmar('Excluir evento?', `${esc(e.titulo)} — ${pd(e.data).toLocaleDateString('pt-BR')}. Esta ação não pode ser desfeita.`, () => D.excluirEvento(S.eid, e.id), 'Excluir'); return; }
    case 'dia': S.selDay = S.selDay === ds.d ? null : ds.d; return render();
    case 'mes': S.mCur = new Date(S.mCur.getFullYear(), S.mCur.getMonth() + +ds.d, 1); S.selDay = null; return render();
    case 'cmes': S.cCur = new Date(S.cCur.getFullYear(), S.cCur.getMonth() + +ds.d, 1); return render();
    case 'ano': S.tAno += +ds.d; return render();
    case 'lerTema': return lerTema(+ds.p, !!ds.ouvir);
    case 'lerCarta': return lerCarta(ds.id, !!ds.ouvir, +ds.p || 0);
    case 'editOra': return formOra(+ds.i);
    case 'delOra': { const l = [...(S.oracoes || ORACOES_PADRAO)]; const i = +ds.i; return confirmar('Excluir oração?', `“${esc(l[i].titulo)}”.`, () => D.salvarDoc(S.eid, 'oracoes', { itens: l.filter((_, j) => j !== i) }), 'Excluir'); }
    case 'copiar': try { await navigator.clipboard.writeText(ds.t); toast('Link copiado. Cole no WhatsApp da equipe.'); } catch { sheet(`<h2>Link de convite</h2><p>Copie o link abaixo:</p><textarea rows="3" readonly>${esc(ds.t)}</textarea><div class="bar"><button class="btn alt" data-close>Fechar</button></div>`); } return;
    case 'novoCodigo': return confirmar('Gerar novo código?', 'O link antigo deixa de funcionar para novos casais. Quem já entrou continua na equipe.', () => D.atualizarEquipe(S.eid, { codigoConvite: codigo(6) }), 'Gerar');
    case 'papel': return run(() => D.papelMembro(S.eid, ds.u, ds.p), 'Atualizado.');
    case 'remover': { const m = S.membros.find(x => x.id === ds.u); return confirmar('Remover casal?', `${esc(m?.nome || 'Casal')} deixa de ver a agenda da equipe.`, () => D.removerMembro(S.eid, ds.u), 'Remover'); }
    case 'tirarCapa': return run(() => D.atualizarEquipe(S.eid, { capa: '' }), 'Imagem removida.');
    case 'modelo': try { const bl = await planilhaModelo(); const u = URL.createObjectURL(bl); const l = document.createElement('a'); l.href = u; l.download = 'modelo-agenda.xlsx'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); } catch { toast('Não foi possível gerar a planilha.'); } return;
    case 'gm': { const m = +ds.m; gSel.has(m) ? gSel.delete(m) : gSel.add(m); b.setAttribute('aria-pressed', gSel.has(m)); return; }
    case 'gerar': return gerar();
    case 'impTexto': try { S.pending = lerTexto($('tImp').value); S.pending.destino = 'equipe'; previa(); } catch { $('prev').innerHTML = '<p class="note">Não reconheci as linhas. Inclua a linha de títulos com a coluna Data.</p>'; } return;
    case 'verAjusteAno': return verAjusteAno();
    case 'limparAgenda': { const ids = S.raw.filter(e => e.tipo !== 'Aniversário').map(e => e.id); if (!ids.length) return toast('Só há aniversários na agenda.');
      return confirmar('Apagar eventos?', `${ids.length} evento(s) da equipe e do setor serão apagados. Os ${S.raw.length - ids.length} aniversários ficam. Esta ação não pode ser desfeita.`, async () => { await D.lote(S.eid, { apagar: ids, criar: [] }); toast(`${ids.length} evento(s) apagados. Ficaram só os aniversários.`); }, 'Apagar'); }
    case 'minhaEquipe': { const g = id => $(id).value.trim(); const dados = { nomeEquipe: g('meNome'), casal: g('meCasal'), setor: g('meSetor'), cidade: g('meCidade'), email: S.user.email || '', telefone: '' };
      if (!dados.nomeEquipe) return toast('Informe o nome da equipe.');
      return run(async () => { await D.solicitar(S.user.uid, dados); const eid = await D.aprovar({ ...dados, id: S.user.uid }, APP.diasDeTeste, codigo(6)); await D.statusEquipe(eid, { status: 'ativa', plano: 'central' }); }, 'Equipe criada. Vocês são os administradores.'); }
    case 'aprovar': { const s = S.sols.find(x => x.id === ds.u); if (!s) return; return confirmar('Aprovar equipe?', `${esc(s.nomeEquipe)} ganha ${APP.diasDeTeste} dias de teste e ${esc(s.casal || 'o casal')} vira administrador.`, async () => { await D.aprovar(s, APP.diasDeTeste, codigo(6)); setTimeout(() => sheetAprovado(s), 60); }, 'Aprovar'); }
    case 'recusar': return confirmar('Recusar pedido?', 'O casal poderá enviar um novo pedido.', () => D.recusar(ds.u), 'Recusar');
    case 'mais30': { const e = S.equipes.find(x => x.id === ds.e); const base = Math.max(Date.now(), D.ms(e.testeAte)); return run(() => D.statusEquipe(ds.e, { status: 'teste', testeAte: base + 30 * 864e5 }), 'Teste prorrogado por 30 dias.'); }
    case 'ativar': return run(() => D.statusEquipe(ds.e, { status: 'ativa' }), 'Assinatura ativada.');
    case 'suspender': return confirmar('Suspender equipe?', 'A agenda fica só para leitura até reativar.', () => D.statusEquipe(ds.e, { status: 'suspensa' }), 'Suspender');
    case 'pushOn': b.disabled = true; try { await D.ativarPush(S.user.uid, vapidKey); toast('Notificações ativadas neste aparelho.'); } catch (x) { toast(x?.code === 'push/denied' ? 'O navegador bloqueou as notificações. Libere nas configurações do site.' : (x?.message || erroMsg(x))); } render(); return;
    case 'pushOff': try { await D.desativarPush(S.user.uid); toast('Notificações desativadas neste aparelho.'); } catch (x) { toast(erroMsg(x)); } render(); return;
    case 'novoCasal': return formCasal();
    case 'editCasal': return formCasal(S.casais.find(c => c.id === ds.id));
    case 'delCasal': { const c = S.casais.find(x => x.id === ds.id); return confirmar('Excluir ficha?', `${esc(c?.casal || 'Casal')} sai do cadastro. Esta ação não pode ser desfeita.`, () => D.excluirCasal(S.eid, ds.id), 'Excluir'); }
    case 'impCasais': return $('fCasais').click();
    case 'modeloCasais': try { const bl = await modeloCasais(); const u = URL.createObjectURL(bl); const l = document.createElement('a'); l.href = u; l.download = 'modelo-casais.xlsx'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); } catch { toast('Não foi possível gerar a planilha.'); } return;
    case 'anivCasais': return anivCasais();
    case 'salvarPasta': { const id = pastaId($('cfPasta').value); if (!id) return toast('Não reconheci o link da pasta.'); return run(async () => { await D.salvarConfig({ pastaDrive: id }); S.cfg.pastaDrive = id; buscarPasta(); }, 'Pasta salva.'); }
    case 'buscarPasta': return buscarPasta();
    case 'usarTema': $('ctDrive').value = 'https://drive.google.com/file/d/' + ds.id + '/view'; $('ctDrive').scrollIntoView({ block: 'center' }); return lerSumTema();
    case 'pubPasta': { const n = +ds.n, ult = S.cartas[0]; let mes = ''; if (ult?.mesInicio) { const [y, m] = ult.mesInicio.split('-').map(Number); const d = new Date(y, m - 1 + 2 * Math.max(1, n - (+ult.numero || n - 1)), 1); mes = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
      $('ckNum').value = n; $('ckDrive').value = 'https://drive.google.com/file/d/' + ds.id + '/view'; if (mes) $('ckMes').value = mes;
      if (!$('ckMes').value) { $('ckMes').scrollIntoView({ block: 'center' }); return toast('Informe o primeiro mês da carta e toque em Publicar carta.'); }
      return publicarCarta(); }
    case 'lerSumTema': return lerSumTema();
    case 'salvarTema': return salvarTema();
    case 'publicarCarta': return publicarCarta();
    case 'delCarta': return confirmar('Excluir carta?', 'Ela some do app de todas as equipes.', () => D.excluirCarta(ds.id), 'Excluir');
  }
});
document.querySelector('.seg').onclick = e => { const b = e.target.closest('[data-o]'); if (!b) return; S.ori = b.dataset.o; document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', x.dataset.o === S.ori)); S.selDay = null; render(); };
$('sheet').onclick = e => { if (e.target === $('sheet')) fecharSheet(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('sheet').classList.contains('on')) fecharSheet(); });
$('btnSair').onclick = () => D.sair();
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.tipo === 'push') toast(`${e.data.titulo}${e.data.texto ? ': ' + e.data.texto : ''}`); });
D.aoReceberPush?.(m => toast(`${m.titulo}${m.texto ? ': ' + m.texto : ''}`));

function demoBar() {
  const b = $('demoBar'); if (!D.demo) { b.hidden = true; return; }
  if (b.dataset.ok) { $('dUser').value = S.user?.uid || ''; return; }
  b.dataset.ok = 1; b.hidden = false;
  b.innerHTML = `<b>Demonstração</b><span>Os dados ficam só neste navegador. Ver como:</span><select id="dUser" aria-label="Ver como"><option value="">Visitante (sem login)</option>${D.usuarios.map(u => `<option value="${u.uid}">${esc(u.nome)}</option>`).join('')}</select><button class="lnk" id="dReset">Reiniciar</button>`;
  $('dUser').value = S.user?.uid || '';
  $('dUser').onchange = () => { const v = $('dUser').value; v ? D.trocarUsuario(v) : D.sair(); location.hash = ''; };
  $('dReset').onclick = () => D.reiniciar();
}
render();
