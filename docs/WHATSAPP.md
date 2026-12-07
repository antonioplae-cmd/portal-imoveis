# WhatsApp oficial (Passo 2)

O site usa a **API oficial do WhatsApp (Cloud API da Meta)** para duas coisas:

1. **Código de confirmação do celular**: quem pede contato ou cadastra o celular recebe o código pelo WhatsApp. A tela mostra se a mensagem foi entregue ou se o número não tem WhatsApp.
2. **Avisos ao anunciante**: contato novo, pedido de visita e anúncio perto de sair do ar. Só vão para quem liga os avisos em **Painel → Meu cadastro → Avisos pelo WhatsApp**. A autorização fica registrada (LGPD) e a pessoa para quando quiser, no painel ou respondendo **SAIR**.

Sem a configuração abaixo, a versão de teste simula as mensagens (aparecem no registro do servidor). **Em modo produção, sem WhatsApp configurado, o código não é enviado**, e por isso este passo é obrigatório para lançar.

Tempo estimado: 1 hora de configuração, mais a análise da Meta (verificação da empresa e aprovação dos modelos, de algumas horas a alguns dias).

---

## 1. Contas

1. **Meta Business** (business.facebook.com): crie o portfólio da empresa com a razão social e o CNPJ. Em **Configurações → Central de segurança**, faça a **verificação da empresa** (pede documento da empresa e um domínio ou telefone para conferência). Sem ela, o envio fica limitado a poucos números.
2. **App da Meta** (developers.facebook.com → Meus apps → Criar app): tipo **Empresa**, ligado ao portfólio. Adicione o produto **WhatsApp**.
3. **Número de telefone**: em **WhatsApp → Configuração da API**, adicione o número da empresa. Ele não pode estar em uso no aplicativo do WhatsApp comum ou no WhatsApp Business do celular (se estiver, apague a conta do app antes). Confirme por SMS ou ligação.
4. Anote o **ID do número de telefone** (Phone number ID). Ele vai em `WHATSAPP_PHONE_NUMBER_ID`.
5. Preencha o **perfil** do número (nome de exibição igual à marca, foto, site). O nome de exibição passa por aprovação da Meta.

## 2. Token permanente

O token temporário da tela de teste vence em 24 horas. Para produção:

1. Em **Configurações do negócio → Usuários → Usuários do sistema**, crie um usuário do sistema **Administrador**.
2. Clique em **Atribuir ativos**: o app (controle total) e a conta do WhatsApp (controle total).
3. **Gerar novo token**: escolha o app, validade **Nunca** e as permissões `whatsapp_business_messaging` e `whatsapp_business_management`.
4. Guarde o token só em **Vercel → Settings → Environment Variables** como `WHATSAPP_ACCESS_TOKEN`. Nunca em código, chat ou print.

## 3. Modelos de mensagem

Em **WhatsApp Manager → Modelos de mensagem → Criar modelo**, cadastre os 4 modelos abaixo, idioma **Português (BR)**. Os nomes e textos precisam ser **exatamente** estes (estão também em `src/config/whatsapp.ts`; se mudar lá, cadastre de novo aqui).

### `codigo_verificacao` (categoria **Autenticação**)

- Tipo de entrega do código: **Copiar código**.
- Marque "Adicionar recomendação de segurança" e "Adicionar prazo de validade" com **10 minutos** (o código do site vale 10 minutos).
- O texto é fixo da Meta: "*123456* é seu código de verificação. Para sua segurança, não o compartilhe."

Se usar outro nome, defina `WHATSAPP_OTP_TEMPLATE`.

### `novo_contato` (categoria **Utilidade**)

```
Novo contato: {{1}} quer falar sobre o imóvel "{{2}}". O telefone foi confirmado por código. Veja o contato em {{3}}

Para não receber mais avisos aqui, responda SAIR.
```

Exemplos para a análise: `Maria Souza`, `Apartamento de 2 quartos em Pinheiros`, `https://SEU-DOMINIO/painel/leads`.

### `pedido_de_visita` (categoria **Utilidade**)

```
Pedido de visita: {{1}} (identidade confirmada) quer visitar o imóvel "{{2}}" em {{3}}. Confirme ou recuse em {{4}}

Para não receber mais avisos aqui, responda SAIR.
```

Exemplos: `Maria Souza`, `Apartamento de 2 quartos em Pinheiros`, `ter., 8 de dez. às 10:00`, `https://SEU-DOMINIO/painel/visitas`.

### `anuncio_expirando` (categoria **Utilidade**)

```
O anúncio "{{1}}" sai do ar em {{2}} se não for confirmado. Confirme que ainda está disponível em {{3}}

Para não receber mais avisos aqui, responda SAIR.
```

Exemplos: `Apartamento de 2 quartos em Pinheiros`, `10/12/2026`, `https://SEU-DOMINIO/painel/imoveis`.

Espere o status **Ativo** dos quatro. A Meta pode reclassificar um modelo de utilidade como marketing; se acontecer, ajuste o texto para ficar só informativo e cadastre de novo.

## 4. Webhook (entrega e "SAIR")

1. Escolha um texto aleatório para `WHATSAPP_VERIFY_TOKEN` (por exemplo `openssl rand -hex 24`).
2. Em **Configurações do app → Básico**, copie a **Chave secreta do aplicativo** para `WHATSAPP_APP_SECRET`.
3. Coloque as duas variáveis na Vercel e faça o deploy **antes** do próximo passo (a Meta testa o endereço na hora).
4. Em **WhatsApp → Configuração**, em Webhook:
   - URL de callback: `https://SEU-DOMINIO/api/webhooks/whatsapp`
   - Token de verificação: o mesmo `WHATSAPP_VERIFY_TOKEN`
   - Clique em **Verificar e salvar** e assine o campo **messages**.

O site confere a assinatura de cada aviso (`X-Hub-Signature-256`) e recusa o que não veio da Meta.

## 5. Variáveis na Vercel

| Variável | Valor |
|---|---|
| `OTP_PROVIDER` | `whatsapp` |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número (passo 1) |
| `WHATSAPP_ACCESS_TOKEN` | token permanente (passo 2) |
| `WHATSAPP_APP_SECRET` | chave secreta do app (passo 4) |
| `WHATSAPP_VERIFY_TOKEN` | texto aleatório (passo 4) |
| `WHATSAPP_OTP_TEMPLATE` | `codigo_verificacao` (só se usou outro nome) |
| `WHATSAPP_API_VERSION` | `v26.0` (troque quando a Meta descontinuar a versão) |

Faça novo deploy.

## 6. Teste

1. Em uma janela anônima, abra um anúncio, clique em "Falar com o corretor" e use o seu celular. O código chega no WhatsApp e a tela mostra "Código entregue no seu WhatsApp".
2. Teste com um número sem WhatsApp: a tela avisa "Este número não recebe mensagens no WhatsApp".
3. Como anunciante, ligue os avisos em **Meu cadastro**, peça um contato em outro anúncio seu e confira a mensagem `novo_contato`.
4. Responda **SAIR** na conversa: chega a confirmação e os avisos aparecem como desligados no painel.

Para acompanhar: a tabela `notifications_log` (canal `whatsapp`) guarda cada aviso com o status de entrega; `otp_challenges` guarda o status de cada código.

## Custos e limites

- A Meta cobra por mensagem de modelo entregue, com preço por categoria e país (autenticação e utilidade têm preços diferentes; veja a tabela de preços da Meta para o Brasil). Respostas dentro das 24 horas depois de a pessoa escrever (como a confirmação do SAIR) não são cobradas.
- Números novos começam com limite diário de conversas iniciadas pela empresa, que sobe sozinho com o volume e a qualidade. Acompanhe a **classificação de qualidade** no WhatsApp Manager: muitos bloqueios ou denúncias derrubam o limite.
- O site já limita os pedidos de código (por número e por conexão), o que também protege a conta contra abuso.

## Erros comuns

| Código | O que significa | O que fazer |
|---|---|---|
| 131026 | O número não tem WhatsApp ou não pode receber | A pessoa corrige o número |
| 132001 | Modelo não existe nesse idioma | Confira o nome e o idioma pt_BR do modelo |
| 132000 / 132012 | Quantidade ou formato dos parâmetros errado | Compare o texto cadastrado com `src/config/whatsapp.ts` |
| 190 | Token inválido ou vencido | Gere um token permanente (passo 2) |
| 130429 / 131056 | Limite de envio | Espere alguns minutos; se for constante, veja o limite do número |
