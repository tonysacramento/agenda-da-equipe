# Agenda da Equipe — app profissional (PWA)

App instalável no celular para equipes de casais: agenda da equipe e do setor, aniversários que se repetem todo ano, cardápio, gerador de reuniões, caderno do mês do casal, orações e leitor do **tema de estudo** e da **Carta Mensal** (texto passando para o lado, imagens no texto e leitura em voz alta com a voz do celular).

Sem configurar nada, o app abre em **modo demonstração**: os dados ficam só no navegador e uma faixa amarela permite ver o app como visitante, casal novo, controlador central, administrador ou membro.

## Papéis

| Papel | Quem é | O que faz |
|---|---|---|
| **Controlador central** | você | aprova pedidos de equipes, controla teste/assinatura, publica o **tema do ano** e a **Carta Mensal** para todas as equipes |
| **Administrador da equipe** | casal responsável | convida os casais, importa a agenda (.docx ou planilha), gera reuniões, edita eventos, cardápio, orações, capa |
| **Membro** | casais da equipe | vê agenda, tema e carta, usa o caderno do mês (privado) |

Fluxo de entrada: o casal responsável cria a conta → **solicita acesso** → você aprova → a equipe nasce com **30 dias de teste** (`APP.diasDeTeste` em `js/config.js`) → depois você marca **Ativar assinatura**. Equipe com teste vencido ou suspensa fica **só leitura** (garantido também pelas regras do Firestore).

O tema e a Carta Mensal vêm **ligados por padrão** em toda equipe (`usarTemaCentral`, `usarCartaCentral`). Quando a central publica uma carta nova, ela aparece na hora para todas as equipes. O sumário e a diferença entre a página impressa e a do PDF são lidos automaticamente.

## Estrutura

```
index.html, css/app.css        interface
js/app.js                      telas e regras de uso
js/data-firebase.js            dados com Firebase (Auth, Firestore, Storage)
js/data-demo.js                dados de demonstração (navegador)
js/reader.js                   leitor de PDF + voz
js/importar.js                 leitura da agenda .docx e planilhas
js/config.js                   chaves do Firebase e nome do app
firestore.rules, storage.rules regras de segurança
sw.js, manifest.webmanifest    instalação (PWA) e funcionamento offline
```

Não há etapa de build: é só publicar os arquivos.

## Colocar no ar (≈ 30 minutos)

1. **Firebase** — em https://console.firebase.google.com crie um projeto.
   - *Authentication* → ative **Google** e **E-mail/senha**.
   - *Firestore Database* → criar no modo produção (região `southamerica-east1`).
   - *Storage* → ativar (o plano Blaze pode ser exigido para Storage em projetos novos; o uso de uma equipe pequena fica na faixa gratuita).
   - *Configurações do projeto → Seus apps → Web* → copie o `firebaseConfig` para `js/config.js`.
2. **Regras** — com o Firebase CLI: `npm i -g firebase-tools && firebase login && firebase use --add && firebase deploy --only firestore:rules,storage`. (Ou cole `firestore.rules` e `storage.rules` no console.)
3. **CORS do Storage** (para o leitor abrir os PDFs) — edite `storage-cors.json` com o seu domínio e rode `gsutil cors set storage-cors.json gs://SEU-BUCKET`.
4. **Publicar** — GitHub Pages (Settings → Pages → branch `main`, pasta `/`) ou `firebase deploy --only hosting`. Adicione o domínio em *Authentication → Settings → Domínios autorizados*.
5. **Virar controlador central** — entre no app uma vez, copie seu UID em *Authentication → Users* e crie no Firestore o documento `superadmins/{SEU_UID}` (qualquer campo, ex. `ok: true`). Recarregue: aparece a aba **Central**.
6. A cada nova versão publicada, troque `V` em `sw.js` para os celulares baixarem a atualização.

## Próximos passos sugeridos

- **Cobrança**: Mercado Pago ou Stripe (assinatura mensal/anual por equipe) com uma Cloud Function que, no pagamento confirmado, grava `status: 'ativa'` na equipe.
- **Notificações**: Firebase Cloud Messaging para avisar reunião no dia anterior e carta nova.
- **Lojas**: empacotar o PWA como app Android (Trusted Web Activity / Bubblewrap) e iOS (Capacitor) se quiser presença nas lojas.

## Atenção antes de vender

- **Marca**: o manual de identidade das ENS restringe o uso do nome “Equipes de Nossa Senhora” a grupos admitidos no Movimento. Para um produto comercial, use um nome próprio e peça autorização à Super-Região Brasil para citar o Movimento.
- **Conteúdo**: o Tema de Estudo e a Carta Mensal são publicações de distribuição interna. Republicar os PDFs para várias equipes num app pago exige autorização da ENS — ou um acordo para o app ser o canal oficial.
- **LGPD**: o app guarda nomes, e-mails e datas de aniversário. Publique termos de uso e política de privacidade e ofereça exclusão de conta.
