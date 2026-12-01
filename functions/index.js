// Cloud Functions: envia as notificações push do app (Firebase Cloud Messaging).
// Publicar: cd functions && npm install && cd .. && firebase deploy --only functions
const { onDocumentUpdated, onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions } = require('firebase-functions/v2');
const { defineString } = require('firebase-functions/params');
const admin = require('firebase-admin');

admin.initializeApp();
setGlobalOptions({ region: 'southamerica-east1', maxInstances: 5 });
const db = admin.firestore();
const APP_URL = defineString('APP_URL', { default: 'https://tonysacramento.github.io/agenda-da-equipe/' });
const FUSO = 'America/Sao_Paulo';

/* ---------- utilidades ---------- */
const url = (hash = '') => APP_URL.value().replace(/\/?$/, '/') + hash;
function dataSP(deslocDias = 0) {
  const d = new Date(Date.now() + deslocDias * 864e5);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const g = t => p.find(x => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}
function equipeAtiva(e) {
  if (e.status === 'ativa') return true;
  if (e.status !== 'teste') return false;
  const ate = e.testeAte && e.testeAte.toMillis ? e.testeAte.toMillis() : 0;
  return ate > Date.now();
}
async function membros(eid) {
  const s = await db.collection('equipes').doc(eid).collection('membros').get();
  return s.docs.map(d => d.id);
}
async function tokens(uids) {
  const out = [];
  for (const uid of [...new Set(uids)]) {
    const s = await db.collection('users').doc(uid).collection('tokens').get();
    s.forEach(d => out.push({ token: d.id, ref: d.ref }));
  }
  return out;
}
async function enviar(alvos, { titulo, texto, link, tag }) {
  let ok = 0;
  for (let i = 0; i < alvos.length; i += 500) {
    const lote = alvos.slice(i, i + 500);
    const r = await admin.messaging().sendEachForMulticast({
      tokens: lote.map(t => t.token),
      notification: { title: titulo, body: texto },
      data: { titulo, texto, link: link || url(), tag: tag || '' },
      webpush: { fcmOptions: { link: link || url() }, notification: { icon: url('icons/icon-192.png'), tag: tag || undefined } }
    });
    r.responses.forEach((x, k) => {
      if (x.success) ok++;
      else if (['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'].includes(x.error && x.error.code)) lote[k].ref.delete().catch(() => {});
    });
  }
  return ok;
}
async function paraEquipe(eid, msg, excluir = []) {
  const us = (await membros(eid)).filter(u => !excluir.includes(u));
  return enviar(await tokens(us), msg);
}

/* ---------- 1. pedido de acesso aprovado ---------- */
exports.aoAprovarPedido = onDocumentUpdated('solicitacoes/{uid}', async ev => {
  const antes = ev.data.before.data(), depois = ev.data.after.data();
  if (antes.status === 'aprovada' || depois.status !== 'aprovada') return;
  await enviar(await tokens([ev.params.uid]), { titulo: 'Equipe aprovada!', texto: `A ${depois.nomeEquipe} já está liberada. Toque para começar.`, link: url('#equipe'), tag: 'aprovacao' });
});

/* ---------- 2. nova Carta Mensal publicada pela central ---------- */
exports.aoPublicarCarta = onDocumentCreated('cartas/{id}', async ev => {
  const c = ev.data.data();
  const eqs = await db.collection('equipes').get();
  for (const e of eqs.docs) {
    const d = e.data(); if (!equipeAtiva(d) || d.usarCartaCentral === false) continue;
    await paraEquipe(e.id, { titulo: `Carta Mensal nº ${c.numero}`, texto: `Nova edição${c.periodo ? ' de ' + c.periodo : ''} disponível para ler e ouvir.`, link: url('#estudo'), tag: 'carta-' + c.numero });
  }
});

/* ---------- 3. aviso do administrador para a equipe ---------- */
exports.aoAvisoEquipe = onDocumentCreated('equipes/{eid}/avisos/{id}', async ev => {
  const a = ev.data.data(); const e = (await db.collection('equipes').doc(ev.params.eid).get()).data() || {};
  const n = await paraEquipe(ev.params.eid, { titulo: a.titulo || e.nome || 'Aviso da equipe', texto: a.texto || '', link: url('#inicio'), tag: 'aviso-' + ev.params.id }, a.autor ? [a.autor] : []);
  await ev.data.ref.update({ enviados: n });
});

/* ---------- 4. aviso da central para todas as equipes ---------- */
exports.aoAvisoGeral = onDocumentCreated('avisosGerais/{id}', async ev => {
  const a = ev.data.data(); let n = 0;
  const eqs = await db.collection('equipes').get();
  for (const e of eqs.docs) { if (!equipeAtiva(e.data())) continue; n += await paraEquipe(e.id, { titulo: a.titulo || 'Aviso', texto: a.texto || '', link: url('#inicio'), tag: 'geral-' + ev.params.id }, a.autor ? [a.autor] : []); }
  await ev.data.ref.update({ enviados: n });
});

/* ---------- 5. véspera: lembrete das reuniões e eventos de amanhã (18h) ---------- */
exports.lembreteVespera = onSchedule({ schedule: '0 18 * * *', timeZone: FUSO }, async () => {
  const amanha = dataSP(1);
  const eqs = await db.collection('equipes').get();
  for (const e of eqs.docs) {
    if (!equipeAtiva(e.data())) continue;
    const s = await e.ref.collection('eventos').where('data', '==', amanha).get();
    const evs = s.docs.map(d => d.data()).filter(x => x.tipo !== 'Aniversário' && x.tipo !== 'Data comemorativa');
    if (!evs.length) continue;
    const principal = evs.find(x => x.tipo === 'Reunião de equipe') || evs[0];
    const extra = evs.length > 1 ? ` (+${evs.length - 1})` : '';
    await paraEquipe(e.id, { titulo: `Amanhã: ${principal.titulo}${extra}`, texto: [principal.hora && 'às ' + principal.hora.replace(':', 'h'), principal.local || e.data().local, principal.resp && 'Anfitriões: ' + principal.resp].filter(Boolean).join(' · ') || 'Toque para ver a agenda.', link: url('#agenda'), tag: 'vespera-' + amanha });
  }
});

/* ---------- 6. aniversários do dia (8h) ---------- */
exports.aniversariosDoDia = onSchedule({ schedule: '0 8 * * *', timeZone: FUSO }, async () => {
  const hoje = dataSP(0), md = hoje.slice(5);
  const eqs = await db.collection('equipes').get();
  for (const e of eqs.docs) {
    if (!equipeAtiva(e.data())) continue;
    const s = await e.ref.collection('eventos').where('tipo', '==', 'Aniversário').get();
    const lista = s.docs.map(d => d.data()).filter(x => (x.data || '').slice(5) === md || (md === '02-28' && (x.data || '').slice(5) === '02-29' && !isLeap(+hoje.slice(0, 4))));
    if (!lista.length) continue;
    await paraEquipe(e.id, { titulo: lista.length === 1 ? 'Hoje tem aniversário!' : `Hoje tem ${lista.length} aniversários!`, texto: lista.map(x => x.titulo).join(' · '), link: url('#agenda'), tag: 'aniv-' + hoje });
  }
});
const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
