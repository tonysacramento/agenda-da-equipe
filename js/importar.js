// Leitura da agenda impressa (Word .docx, uma tabela por mês + cardápio) e de planilhas.
import { MES, norm, pad, ymd, tipoDe } from './util.js';

function script(src) { return new Promise((ok, no) => { if ([...document.scripts].some(s => s.src === src)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
const libZip = () => window.JSZip ? Promise.resolve() : script('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
const libXlsx = () => window.XLSX ? Promise.resolve() : script('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');

function serialToDate(n) { return new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000)); }
function parseData(v, anoBase) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') { if (v < 1) return null; const d = serialToDate(v); return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  let s = String(v).trim(), m;
  if (m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)) return ymd(m[1], +m[2], +m[3]);
  if (m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?/)) { let y = m[3] ? +m[3] : anoBase; if (y < 100) y += 2000; const d = +m[1], mo = +m[2]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null; return ymd(y, mo, d); }
  const n = norm(s); m = n.match(/(\d{1,2})\s*(?:de\s*)?([a-z]{3,})\.?\s*(?:de\s*)?(\d{4})?/);
  if (m) { const mi = MES.findIndex(x => norm(x).startsWith(m[2].slice(0, 3))); if (mi >= 0) return ymd(m[3] || anoBase, mi + 1, +m[1]); }
  return null;
}
function parseHora(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') { const f = v % 1; if (v >= 1 && f === 0) return ''; const mins = Math.round(f * 1440); return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`; }
  const m = String(v).match(/(\d{1,2})\s*[:hH]\s*(\d{2})?/); return m ? `${pad(+m[1] % 24)}:${pad(m[2] || 0)}` : '';
}
const COLS = { data: /^data|^dia$/, hora: /^hora|horario|inicio/, titulo: /evento|titulo|atividade|descricao|assunto|compromisso|reuniao$/, tipo: /^tipo|categoria/, local: /^local|endereco|onde/, resp: /respons|casal|anfitri|coordena/, obs: /^obs|observa|nota|tema/ };
function mapRows(rows, anoBase) {
  let hi = rows.findIndex((r, i) => i < 12 && r.some(c => /^data|^dia$/.test(norm(c)))); let idx = {};
  if (hi >= 0) rows[hi].forEach((c, i) => { const n = norm(c); for (const k in COLS) if (idx[k] == null && COLS[k].test(n)) { idx[k] = i; break; } });
  else { hi = -1; idx = { data: 0, hora: 1, titulo: 2, tipo: 3, local: 4, resp: 5, obs: 6 }; }
  const out = [];
  rows.slice(hi + 1).forEach((r, i) => {
    if (!r || r.every(c => c === '' || c == null)) return;
    const g = k => idx[k] != null ? r[idx[k]] : '';
    let hora = parseHora(g('hora')); if (!hora && typeof g('data') === 'number') hora = parseHora(g('data'));
    const titulo = String(g('titulo') ?? '').trim() || String(g('tipo') ?? '').trim();
    const ev = { linha: 'Linha ' + (hi + 2 + i), data: parseData(g('data'), anoBase), hora, titulo, tipo: tipoDe(g('tipo'), titulo), local: String(g('local') ?? '').trim(), resp: String(g('resp') ?? '').trim(), obs: String(g('obs') ?? '').trim() };
    ev.erro = !ev.data ? 'Data não reconhecida' : !ev.titulo ? 'Sem nome do evento' : ''; out.push(ev);
  });
  return out;
}

function juntar(ps) {
  const o = [];
  for (let t of ps) {
    t = t.replace(/\s+/g, ' ').trim(); const prev = o[o.length - 1];
    if (prev && (/(casamento|ordena[cç][aã]o|\bde|\bdo|\bda|\be|[-–:,])$/i.test(prev) || /^[a-zà-ú(]/.test(t))) { o[o.length - 1] = prev.replace(/[-–:,]$/, '').trim() + ' – ' + t; continue; }
    o.push(t.replace(/^[-–]\s*/, ''));
  }
  return o;
}
function inferirAno(letras) {
  if (!letras.length) return null;
  const ok = { D: [0], S: [1, 5, 6], T: [2], Q: [3, 4] }; const base = new Date().getFullYear(); let best = null, score = -1;
  for (let y = base - 6; y <= base + 6; y++) {
    let s = 0; for (const l of letras) { const dt = new Date(y, l.mes, l.dia); if (dt.getMonth() !== l.mes) continue; if ((ok[l.letra] || []).includes(dt.getDay())) s++; }
    if (s > score || (s === score && Math.abs(y - base - 1) < Math.abs(best - base - 1))) { score = s; best = y; }
  }
  return score >= letras.length * 0.95 ? best : null;
}
function parseDocx(xml) {
  const kids = (el, name) => Array.from(el.childNodes).filter(n => n.nodeName === name);
  const ptext = p => { let s = ''; for (const n of p.getElementsByTagName('*')) { if (n.nodeName === 'w:t') s += n.textContent; else if (n.nodeName === 'w:tab') s += ' '; else if (n.nodeName === 'w:br') s += '\n'; } return s.replace(/[  ]+/g, ' ').trim(); };
  const cellParas = tc => Array.from(tc.getElementsByTagName('w:p')).map(ptext).filter(Boolean);
  const cellText = tc => cellParas(tc).join(' ');
  const rowsOf = tbl => kids(tbl, 'w:tr').map(tr => kids(tr, 'w:tc'));
  const body = xml.getElementsByTagName('w:body')[0];
  const out = { eventos: [], cardapio: null, letras: [] }; let anoTexto = null;
  for (const el of Array.from(body.childNodes)) {
    if (el.nodeName === 'w:p') { const m = ptext(el).match(/\b(20\d\d)\b/); if (m && !anoTexto) anoTexto = +m[1]; continue; }
    if (el.nodeName !== 'w:tbl') continue;
    const rows = rowsOf(el); if (!rows.length) continue;
    const first = norm(rows[0].map(cellText).join(' '));
    const mi = MES.findIndex(m => first.startsWith(norm(m)));
    if (mi >= 0) {
      for (const r of rows.slice(1)) for (let k = 0; k < r.length; k += 3) {
        const dia = parseInt(cellText(r[k]), 10); if (!(dia >= 1 && dia <= 31)) continue;
        const letra = norm(cellText(r[k + 1] || r[k])).charAt(0).toUpperCase(); if (letra) out.letras.push({ mes: mi, dia, letra });
        for (const t of juntar(r[k + 2] ? cellParas(r[k + 2]) : [])) out.eventos.push({ mes: mi, dia, titulo: t, hora: '', local: '', resp: '', obs: '' });
      }
      continue;
    }
    if (/anfitri/.test(first)) {
      const casais = rows[0].slice(1).map(c => cellParas(c).join(' ').replace(/\s+/g, ' ').trim()); const meses = {};
      for (const r of rows.slice(1)) { const mm = MES.findIndex(m => norm(cellText(r[0])).startsWith(norm(m))); if (mm >= 0) meses[mm + 1] = r.slice(1).map(cellText).map(x => x.replace(/Sobremessa/gi, 'Sobremesa')); }
      out.cardapio = { casais, meses };
      const m = el.previousSibling && ptext(el.previousSibling).match(/20\d\d/); if (m) anoTexto = +m[0];
    }
  }
  out.ano = inferirAno(out.letras) || anoTexto || new Date().getFullYear() + 1; out.anoTexto = anoTexto;
  return out;
}
export function datar(r, ano) {
  r.ano = ano;
  r.eventos.forEach(e => { if (e.mes == null) return; const d = new Date(ano, e.mes, e.dia); e.data = d.getMonth() === e.mes ? ymd(ano, e.mes + 1, e.dia) : null; e.tipo = tipoDe('', e.titulo); e.linha = `${e.dia}/${pad(e.mes + 1)}`; e.erro = e.data ? '' : 'Data inexistente'; });
  return r;
}

export async function lerArquivo(file) {
  if (/\.docx$/i.test(file.name)) {
    await libZip(); const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
    const r = parseDocx(xml); if (!r.eventos.length && !r.cardapio) throw new Error('vazio');
    return datar(r, r.ano);
  }
  await libXlsx(); const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  let ev = []; for (const n of wb.SheetNames) ev = ev.concat(mapRows(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }), new Date().getFullYear() + 1));
  return { eventos: ev, cardapio: null, ano: null };
}

// linhas copiadas de uma planilha (tabulação) ou separadas por ponto e vírgula
export function lerTexto(txt) {
  const rows = String(txt || '').split(/\r?\n/).filter(l => l.trim()).map(l => l.split(l.includes('\t') ? '\t' : ';').map(c => c.trim()));
  const ev = mapRows(rows, new Date().getFullYear() + 1); if (!ev.length) throw new Error('vazio');
  return { eventos: ev, cardapio: null, ano: null };
}

export async function planilhaModelo() {
  await libXlsx();
  const M = [['Data', 'Hora', 'Evento', 'Tipo', 'Local', 'Responsável', 'Observações'], ['10/02/2027', '20:00', 'Reunião de equipe', 'Reunião de equipe', 'Casa do casal anfitrião', '', ''], ['06/03/2027', '', 'Aniversário do André', 'Aniversário', '', '', '']];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(M), 'Agenda');
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ---------- cadastro dos casais (planilha) ---------- */
const CAMPOS_CASAL = [
  ['telEle', /(tel|cel|fone|whats).*(dele|ele$|esposo|marido)/], ['telEla', /(tel|cel|fone|whats).*(dela|ela$|esposa)/],
  ['nascEle', /(nasc|aniv).*(dele|ele$|esposo|marido)/], ['nascEla', /(nasc|aniv).*(dela|ela$|esposa)/], ['casamento', /casamento|bodas|matrim/],
  ['casal', /^(nome do )?casal$|^nomes?$/], ['ele', /^ele$|esposo|marido|nome (dele|do esposo|do marido)/], ['ela', /^ela$|esposa|mulher|nome (dela|da esposa)/],
  ['endereco', /endere|^rua|logradouro/], ['bairro', /bairro/], ['cidade', /cidade|munic/], ['cep', /^cep/],
  ['tel', /^(tel|telefone|celular|fone|whatsapp)/], ['email', /e-?mail/], ['filhos', /filho/], ['obs', /^obs|observa/]
];
export async function lerCasais(file) {
  await libXlsx(); const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  const hi = rows.findIndex((r, i) => i < 10 && r.filter(c => CAMPOS_CASAL.some(([, re]) => re.test(norm(c)))).length >= 2);
  if (hi < 0) throw new Error('cabecalho');
  const idx = {}; rows[hi].forEach((c, i) => { const n = norm(c); const k = CAMPOS_CASAL.find(([key, re]) => idx[key] == null && re.test(n)); if (k) idx[k[0]] = i; });
  const data = v => { const d = parseData(v, 2000); return d || ''; };
  return rows.slice(hi + 1).filter(r => r.some(c => String(c).trim())).map(r => {
    const g = k => idx[k] != null ? String(r[idx[k]] ?? '').trim() : '';
    const ele = g('ele'), ela = g('ela');
    const o = { casal: g('casal') || [ela, ele].filter(Boolean).join(' e '), ele, ela, endereco: g('endereco'), bairro: g('bairro'), cidade: g('cidade'), cep: g('cep'),
      telEle: g('telEle') || g('tel'), telEla: g('telEla'), email: g('email'),
      nascEle: idx.nascEle != null ? data(r[idx.nascEle]) : '', nascEla: idx.nascEla != null ? data(r[idx.nascEla]) : '', casamento: idx.casamento != null ? data(r[idx.casamento]) : '',
      filhos: g('filhos'), obs: g('obs'), uid: '' };
    return o;
  }).filter(o => o.casal);
}
export async function modeloCasais() {
  await libXlsx();
  const M = [['Casal', 'Ele', 'Ela', 'Endereço', 'Bairro', 'Cidade', 'CEP', 'Telefone dele', 'Telefone dela', 'E-mail', 'Nascimento dele', 'Nascimento dela', 'Casamento', 'Filhos', 'Observações'],
    ['Elaine e Tony', 'Tony', 'Elaine', 'Rua Exemplo, 100', 'Centro', 'Santo André', '09000-000', '(11) 90000-0001', '(11) 90000-0002', 'casal@exemplo.com', '21/06/1980', '30/09/1982', '28/02/2005', 'Ana (12), Pedro (9)', '']];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(M), 'Casais');
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
