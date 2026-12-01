// Camada de dados com Firebase (Auth + Firestore + Storage).
const V = '10.12.2';
const B = `https://www.gstatic.com/firebasejs/${V}/`;

export async function criar(config) {
  const { initializeApp } = await import(B + 'firebase-app.js');
  const A = await import(B + 'firebase-auth.js');
  const F = await import(B + 'firebase-firestore.js');
  const S = await import(B + 'firebase-storage.js');
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  const st = S.getStorage(app);
  const d = (...p) => F.doc(db, ...p), c = (...p) => F.collection(db, ...p);
  const lista = (q, cb) => F.onSnapshot(q, s => cb(s.docs.map(x => ({ id: x.id, ...x.data() }))), e => { console.warn(e); cb([]); });
  const um = (r, cb) => F.onSnapshot(r, s => cb(s.exists() ? { id: s.id, ...s.data() } : null), e => { console.warn(e); cb(null); });
  const ts = ms => F.Timestamp.fromMillis(ms);

  return {
    demo: false,
    onAuth: cb => A.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email, nome: u.displayName || '' } : null)),
    entrarGoogle: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    entrarEmail: (e, s) => A.signInWithEmailAndPassword(auth, e, s),
    cadastrar: async (nome, e, s) => { const r = await A.createUserWithEmailAndPassword(auth, e, s); await A.updateProfile(r.user, { displayName: nome }); return r; },
    redefinirSenha: e => A.sendPasswordResetEmail(auth, e),
    sair: () => A.signOut(auth),

    watchPerfil: (uid, cb) => um(d('users', uid), cb),
    salvarPerfil: (uid, p) => F.setDoc(d('users', uid), p, { merge: true }),
    watchSuper: (uid, cb) => F.onSnapshot(d('superadmins', uid), s => cb(s.exists()), () => cb(false)),

    solicitar: (uid, dados) => F.setDoc(d('solicitacoes', uid), { ...dados, status: 'pendente', criado: F.serverTimestamp() }),
    watchSolicitacao: (uid, cb) => um(d('solicitacoes', uid), cb),
    watchSolicitacoes: cb => lista(F.query(c('solicitacoes'), F.orderBy('criado', 'desc')), cb),
    aprovar: async (sol, dias, cod) => {
      const ref = F.doc(c('equipes'));
      const b = F.writeBatch(db);
      b.set(ref, { nome: sol.nomeEquipe, setor: sol.setor || '', cidade: sol.cidade || '', padroeira: '', adminUids: [sol.id], status: 'teste', testeAte: ts(Date.now() + dias * 864e5), codigoConvite: cod, usarTemaCentral: true, usarCartaCentral: true, criado: F.serverTimestamp() });
      b.set(F.doc(db, 'equipes', ref.id, 'membros', sol.id), { nome: sol.casal || sol.nome || '', papel: 'admin', codigo: cod, desde: F.serverTimestamp() });
      b.set(d('users', sol.id), { equipeId: ref.id, papel: 'admin' }, { merge: true });
      b.update(d('solicitacoes', sol.id), { status: 'aprovada', equipeId: ref.id });
      await b.commit(); return ref.id;
    },
    recusar: uid => F.updateDoc(d('solicitacoes', uid), { status: 'recusada' }),

    watchEquipe: (eid, cb) => um(d('equipes', eid), cb),
    atualizarEquipe: (eid, p) => F.updateDoc(d('equipes', eid), p),
    watchEquipes: cb => lista(F.query(c('equipes'), F.orderBy('criado', 'desc')), cb),
    statusEquipe: (eid, p) => F.updateDoc(d('equipes', eid), { ...p, ...(p.testeAte ? { testeAte: ts(p.testeAte) } : {}) }),

    entrarNaEquipe: async (eid, cod, uid, nome) => {
      await F.setDoc(F.doc(db, 'equipes', eid, 'membros', uid), { nome, papel: 'membro', codigo: cod, desde: F.serverTimestamp() });
      await F.setDoc(d('users', uid), { equipeId: eid, papel: 'membro' }, { merge: true });
    },
    sairDaEquipe: async (eid, uid) => { await F.deleteDoc(F.doc(db, 'equipes', eid, 'membros', uid)); await F.setDoc(d('users', uid), { equipeId: null, papel: null }, { merge: true }); },
    watchMembros: (eid, cb) => lista(c('equipes', eid, 'membros'), cb),
    papelMembro: async (eid, uid, papel) => {
      const b = F.writeBatch(db);
      b.update(F.doc(db, 'equipes', eid, 'membros', uid), { papel });
      b.update(d('equipes', eid), { adminUids: papel === 'admin' ? F.arrayUnion(uid) : F.arrayRemove(uid) });
      await b.commit();
    },
    removerMembro: (eid, uid) => F.deleteDoc(F.doc(db, 'equipes', eid, 'membros', uid)),

    watchEventos: (eid, cb) => lista(c('equipes', eid, 'eventos'), cb),
    salvarEvento: (eid, id, dados) => id ? F.setDoc(F.doc(db, 'equipes', eid, 'eventos', id), dados) : F.addDoc(c('equipes', eid, 'eventos'), dados),
    excluirEvento: (eid, id) => F.deleteDoc(F.doc(db, 'equipes', eid, 'eventos', id)),
    lote: async (eid, { apagar = [], criar = [] }, prog) => {
      const ops = [...apagar.map(id => ['d', id]), ...criar.map(x => ['c', x])];
      for (let i = 0; i < ops.length; i += 400) {
        const b = F.writeBatch(db);
        for (const [t, v] of ops.slice(i, i + 400)) t === 'd' ? b.delete(F.doc(db, 'equipes', eid, 'eventos', v)) : b.set(F.doc(c('equipes', eid, 'eventos')), v);
        await b.commit(); prog?.(Math.min(i + 400, ops.length), ops.length);
      }
    },
    watchDoc: (eid, nome, cb) => um(F.doc(db, 'equipes', eid, 'conteudo', nome), cb),
    salvarDoc: (eid, nome, dados) => F.setDoc(F.doc(db, 'equipes', eid, 'conteudo', nome), dados),

    watchTemas: cb => lista(c('temas'), cb),
    salvarTema: (ano, dados) => F.setDoc(d('temas', String(ano)), dados),
    watchCartas: cb => lista(F.query(c('cartas'), F.orderBy('mesInicio', 'desc')), cb),
    salvarCarta: (id, dados) => F.setDoc(d('cartas', id), dados),
    excluirCarta: id => F.deleteDoc(d('cartas', id)),

    enviarArquivo: async (caminho, file, tipo) => { await S.uploadBytes(S.ref(st, caminho), file, { contentType: tipo || file.type }); return caminho; },
    urlArquivo: caminho => S.getDownloadURL(S.ref(st, caminho)),

    getCaderno: async (uid, ym) => { const s = await F.getDoc(F.doc(db, 'users', uid, 'caderno', ym)); return s.exists() ? s.data() : {}; },
    salvarCaderno: (uid, ym, dados) => F.setDoc(F.doc(db, 'users', uid, 'caderno', ym), dados),
    ms: v => v?.toMillis ? v.toMillis() : (+v || 0)
  };
}
