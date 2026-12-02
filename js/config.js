// Configuração do Firebase.
// 1) Crie um projeto em https://console.firebase.google.com
// 2) Adicione um "App da Web" e copie os valores abaixo.
// Enquanto apiKey estiver vazio, o app roda em MODO DEMONSTRAÇÃO (dados só neste navegador).
export const firebaseConfig = {
  apiKey: "AIzaSyCIs75fc4G5XGnq7ATocGXwMFDmaTCr4s8",
  authDomain: "agenda-da-equipe-ens.firebaseapp.com",
  projectId: "agenda-da-equipe-ens",
  storageBucket: "agenda-da-equipe-ens.firebasestorage.app",
  messagingSenderId: "191663363597",
  appId: "1:191663363597:web:1e667860f1eb7482aa6744"
};

// Notificações push: Firebase console → Configurações do projeto → Cloud Messaging →
// "Certificados push da Web" → gerar par de chaves → cole a chave pública aqui.
export const vapidKey = "";

// PDFs do tema e da Carta Mensal pelo Google Drive (sem cartão de crédito):
// no Google Cloud do mesmo projeto, ative a "Google Drive API". Deixe vazio para usar a apiKey acima.
export const driveApiKey = "AIzaSyAFJ9e3uaALbm3S8BczfrtXJD4MSVSikoI"; // só Drive API, só tonysacramento.github.io

export const APP = {
  nome: "Agenda da Equipe",
  diasDeTeste: 30,
  // contato exibido quando o teste termina ou para dúvidas
  suporte: "contato@seudominio.com.br",
  // WhatsApp da central (só números, com DDI e DDD) para os casais falarem com você
  whatsappCentral: "",
  // true só se o projeto estiver no plano Blaze e você preferir enviar PDFs pelo Firebase Storage
  usarStorage: false,
  // Pasta do Google Drive com os PDFs (tema, cartas). A Central pode trocar no painel.
  pastaDrive: '148XBo-0S1-McliDBp14wfn45DKNRj_2S'
};
