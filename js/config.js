// Configuração do Firebase.
// 1) Crie um projeto em https://console.firebase.google.com
// 2) Adicione um "App da Web" e copie os valores abaixo.
// Enquanto apiKey estiver vazio, o app roda em MODO DEMONSTRAÇÃO (dados só neste navegador).
export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Notificações push: Firebase console → Configurações do projeto → Cloud Messaging →
// "Certificados push da Web" → gerar par de chaves → cole a chave pública aqui.
export const vapidKey = "";

export const APP = {
  nome: "Agenda da Equipe",
  diasDeTeste: 30,
  // contato exibido quando o teste termina ou para dúvidas
  suporte: "contato@seudominio.com.br",
  // WhatsApp da central (só números, com DDI e DDD) para os casais falarem com você
  whatsappCentral: ""
};
