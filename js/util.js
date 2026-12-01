export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = n => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const hoje = () => { const n = new Date(); return ymd(n.getFullYear(), n.getMonth() + 1, n.getDate()); };
export const okUrl = u => /^https:\/\//.test(u || '');
export const codigo = (n = 6) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

export const TIPOS = {
  'Reunião de equipe': '#1d3f86', 'Encontro ENS': '#c2335f', 'Aniversário': '#d0622b', 'Data comemorativa': '#7a5c1e',
  'Missa e celebrações': '#b7791f', 'Retiro': '#6b4fbb', 'Formação': '#0f7c8c', 'Confraternização': '#2f855a', 'Outro': '#6b7280'
};
const FERIADOS = /caffarel|dia das maes|dia dos pais|libertacao|eleicao|turno|carnaval|cinzas|ramos|paixao|sexta.feira santa|aleluia|pascoa|pentecostes|corpus christi|ascensao|santissima trindade|natal|ano novo|confraternizacao universal|tiradentes|dia do trabalho|independencia|aparecida|finados|proclamacao|consciencia negra|todos os santos|imaculada|assuncao|quaresma|advento/;
export function tipoDe(t, titulo) {
  const k = Object.keys(TIPOS).find(k => norm(k) === norm(t)); if (k) return k;
  const s = norm(t) + ' ' + norm(titulo);
  if (/aniv/.test(s)) return 'Aniversário';
  if (/missa|celebracao|adoracao|hora santa|peregrina|novena|terco/.test(s)) return 'Missa e celebrações';
  if (FERIADOS.test(s)) return 'Data comemorativa';
  if (/retiro/.test(s)) return 'Retiro';
  if (/colegiado|colegio|provincia|setor|regiao|super.?regi|interequipe|encontro|\benc\.|eacre|pilotagem|mutirao|ser movimento|ser igreja|festiva|\beem\b|\been\b|\beri\b|sul i|ens\b/.test(s)) return 'Encontro ENS';
  if (/reuni/.test(s)) return 'Reunião de equipe';
  if (/forma|discern|palestra|estudo/.test(s)) return 'Formação';
  if (/festa|confra|jantar|almoco|churrasco|amigo secreto/.test(s)) return 'Confraternização';
  return 'Outro';
}

// aniversários se repetem: gera ocorrências no ano anterior, atual e seguinte
export function expandir(lista) {
  const Y = new Date().getFullYear(), out = [];
  for (const e of lista) {
    if (e.tipo !== 'Aniversário') { out.push({ ...e, baseId: e.id }); continue; }
    const [, m, d] = e.data.split('-').map(Number);
    for (let y = Y - 1; y <= Y + 1; y++) {
      let dd = d; if (m === 2 && d === 29 && new Date(y, 1, 29).getMonth() !== 1) dd = 28;
      out.push({ ...e, id: e.id + '@' + y, baseId: e.id, data: ymd(y, m, dd), anual: true });
    }
  }
  return out.sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
}

export function gcal(e) {
  const d = e.data.replace(/-/g, ''); let dates;
  if (e.hora) { const [h, mi] = e.hora.split(':').map(Number); const end = new Date(2000, 0, 1, h + 2, mi); dates = `${d}T${e.hora.replace(':', '')}00/${d}T${pad(end.getHours())}${pad(end.getMinutes())}00`; }
  else { const n = pd(e.data); n.setDate(n.getDate() + 1); dates = `${d}/${n.getFullYear()}${pad(n.getMonth() + 1)}${pad(n.getDate())}`; }
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.titulo, dates, ctz: 'America/Sao_Paulo', location: e.local || '', details: [e.resp && ('Responsável: ' + e.resp), e.obs].filter(Boolean).join('\n') });
  return 'https://calendar.google.com/calendar/render?' + p;
}

export function toast(t) {
  const e = $('toast'); e.textContent = t; e.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3400);
}

export function sheet(html) { $('sheetBody').innerHTML = html; $('sheet').classList.add('on'); $('sheetBody').querySelector('input,textarea,select,button')?.focus(); }
export function fecharSheet() { $('sheet').classList.remove('on'); }
export function confirmar(titulo, texto, acao, rotulo = 'Confirmar') {
  sheet(`<h2>${esc(titulo)}</h2><p>${texto}</p><div class="bar"><button class="btn warn" id="cfOk">${esc(rotulo)}</button><button class="btn alt" data-close>Cancelar</button></div>`);
  $('cfOk').onclick = async () => { $('cfOk').disabled = true; try { await acao(); fecharSheet(); } catch (x) { toast(erroMsg(x)); $('cfOk').disabled = false; } };
}
export function erroMsg(x) {
  const c = x?.code || '';
  if (/permission/.test(c)) return 'Você não tem permissão para isso (ou o período de teste da equipe terminou).';
  if (/network|unavailable/.test(c)) return 'Sem conexão. Tente de novo.';
  if (/auth\/(wrong-password|invalid-credential|user-not-found)/.test(c)) return 'E-mail ou senha incorretos.';
  if (/auth\/email-already-in-use/.test(c)) return 'Este e-mail já tem conta. Use Entrar.';
  if (/auth\/weak-password/.test(c)) return 'Senha muito curta (mínimo 6 caracteres).';
  if (/auth\/popup/.test(c)) return 'A janela de login foi fechada.';
  return x?.message || 'Algo deu errado. Tente de novo.';
}
