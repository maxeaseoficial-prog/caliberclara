# Zernio: referência da API usada pelo canal

Consultada em 2026-09-07 pela ferramenta `docs_search` do MCP da Zernio (a doc é a da "Late API", produto de marca branca). Cada seção traz os trechos **literais** da documentação (em inglês, como estão lá) e, marcado como **suposição**, o que o kit decide por conta própria ou aprendeu em código de produção de outros projetos da Vertex (mia_vertex, vertex-crm, flow-core-crm, provedoria).

## 1. Base, autenticação e limites

Literal (tabela de migração Kapso → Zernio):
> | Base URL | `api.kapso.ai/meta/whatsapp/v24.0` + `api.kapso.ai/platform/v1` | `zernio.com/api/v1` |
> | Auth | `X-API-Key: KEY` (default) | `Authorization: Bearer KEY` |
> | Request shape | Meta Cloud API envelope (`messaging_product`, `type`) | Flat JSON fields (`message`, `attachmentUrl`, `template`) |
> | Send target | `{phone_number_id}/messages` + `to` | `accountId` + `conversationId` |
> | Business-initiated send | `POST .../messages` with `type: "template"` | `POST /v1/inbox/conversations` |
> | Templates | `POST /{waba_id}/message_templates` | `POST /v1/whatsapp/templates` |
> | Webhook signature | `X-Webhook-Signature` (HMAC-SHA256 hex) | `X-Zernio-Signature` (same algorithm) |

> Get your API key from [zernio.com/dashboard/api-keys](https://zernio.com/dashboard/api-keys). Make sure the key has **read-write** permissions.

> Rate limits are based on your team's total connected social accounts [...]
> | Connected accounts | Requests per Minute |
> | 0–2 (free tier) | 60 |
> | 3–2,000 | 600 |
> | 2,001+ | 1,200 |

> Only platforms whose messages are stored by Zernio are searchable: WhatsApp, SMS, Telegram, Facebook, Instagram, Twitter/X and Reddit.

Kit: `ZERNIO_BASE = "https://zernio.com/api/v1"`, header `Authorization: Bearer <chave do cofre>`. **Suposição** (comprovada em produção, 10/08/2026): rota inexistente devolve a landing page em HTML com HTTP 200; o cliente trata corpo sem JSON como erro 502.

## 2. Modelo: conversa, não destinatário

Literal:
> Kapso is recipient-centric: every send goes to `POST /{phone_number_id}/messages` with a `to` phone number. Zernio is conversation-centric:
> - **Business-initiated (template) messages** create or reuse a conversation: `POST /v1/inbox/conversations` with `participantId` (the recipient's phone number).
> - **Free-form messages inside the 24-hour window** go into an existing conversation: `POST /v1/inbox/conversations/{conversationId}/messages`.
> You get the `conversationId` from the create call's response, from every webhook, or from `GET /v1/inbox/conversations`. It's stable per participant and account, so store it alongside your contact records.

Kit: `leads.zernio_conversation_id` guarda o `message.conversationId` do webhook (ou o `conversationId` devolvido pelo envio de template). **Suposição / divergência conhecida:** a nota interna da skill `zernio` (julho/2026) diz que a rota de envio recusava o `_id` e queria o `participantId`. A doc atual (acima e na seção 3) diz o contrário. O kit segue a doc e, se a Zernio responder "não encontrado", procura a conversa pelo telefone em `GET /v1/inbox/conversations` e tenta uma vez.

## 3. `POST /v1/inbox/conversations` (template: primeiro contato ou fora da janela)

Literal:
> Initiate a new direct message conversation with a specified user. If a conversation already exists with the recipient, the message is added to the existing thread.
> WhatsApp: this is the endpoint for sending an approved template message to a phone number. Provide templateName, templateLanguage, and templateParams (variable values for the text header, body and dynamic URL buttons, in that order), with the recipient phone in participantId. A template is required because WhatsApp does not permit freeform messages to open a conversation; a missing template returns TEMPLATE_REQUIRED. Templates with media headers (image, video, document) are handled automatically: Zernio reads the approved template definition and fills the header at send time with the template's approved sample asset. To send a DIFFERENT asset per message (e.g. a distinct invoice PDF for each recipient), pass the headerMedia field with a public link (or a Meta media id); it overrides the sample for that send.

Exemplo literal:
```bash
curl -X POST https://zernio.com/api/v1/inbox/conversations \
  -H "Authorization: Bearer YOUR_ZERNIO_API_KEY" \
  -d '{
    "accountId": "abc123",
    "participantId": "15551234567",
    "templateName": "order_update",
    "templateLanguage": "en_US",
    "templateParams": ["John", "ORD-123"]
  }'
```
> The response includes the `conversationId`; store it for replies. Sending again to the same participant reuses the same conversation.

Resposta 201, literal:
> - **data** `object`:
>   - **messageId** `string`: Platform message ID (dm_event_id)
>   - **conversationId** `string`: Platform conversation ID (dm_conversation_id). For WhatsApp, this is Zernio's internal conversation id (24-character hex) which matches the id returned by the list-conversations endpoint and the conversationId in the message.received and conversation.started webhooks; use it to correlate the created thread with inbound events.

Erros 400, literal:
> Validation error, platform not supported, an attachment the platform does not accept (PLATFORM_LIMITATION), template required to start a WhatsApp conversation (TEMPLATE_REQUIRED), template variables that do not match the approved definition (INVALID_TEMPLATE_PARAMS, INVALID_TEMPLATE_BUTTON_PARAM), category combined with templateName or used on a non-WhatsApp account, or the WhatsApp Business Account is not eligible for Direct Send: DIRECT_SEND_NOT_ELIGIBLE and DIRECT_SEND_BLOCKED require Meta to grant or restore Direct Send access, while DIRECT_SEND_LIMITED is temporary and lifts on its own

Exemplo literal em Node (mostra a leitura da resposta):
```javascript
const { data } = await res.json();
return data; // { messageId, conversationId, ... }
```

Kit: `Zernio.enviarTemplate(e164, nome, idioma, params)` manda `participantId` só com dígitos e devolve `{messageId, conversationId}`. `zernio_templates.parametros` define a ordem dos valores (`nome_lead`, `nome_loja`, `produto` ou literal). **Suposição:** o exemplo do sandbox lê `data.data.id`; o cliente aceita `data.conversationId ?? data.id ?? data.conversation.id`.

## 4. `POST /v1/inbox/conversations/{conversationId}/messages` (texto e mídia dentro da janela)

Literal:
> Send a message in a conversation. Supports text, attachments, quick replies, buttons, templates, and message tags. Attachment and interactive message support varies by platform.
> WhatsApp per-recipient rate limit: WhatsApp caps how many messages you may send to the same recipient in a short window and rejects the excess with error code `131056` ("Too many messages sent to this recipient"). Pace sends to a single recipient at roughly 10 per minute; bursts above that return a `400` with code `131056`.
> WhatsApp template messages: to send an approved template into this conversation (required when the 24-hour customer-service window is closed), use the `template` field with a single element carrying the template reference: `{ "elements": [{ "name": ..., "language": ..., "components": [...] }] }`. [...] To send a template to a phone number you have no conversation with yet, use the create-conversation endpoint (POST /v1/inbox/conversations) instead.
> **Idempotency:** send an `Idempotency-Key` header to make ret[ries safe]

Corpo, literal:
> - **accountId** (required) `string`: Social account ID
> - **message** `string`: Message text
> - **attachmentUrl** `string`: URL of the attachment to send (image, video, audio, or file). The URL must be publicly accessible. For binary file uploads, use multipart/form-data instead. On WhatsApp, combining an image, video, or file with `buttons` renders the media as the header of one interactive reply-button message; audio cannot be combined with buttons.
> - **category** `string`: WhatsApp only (Meta Direct Send). Sends this message as a business-initiated UTILITY message without an approved template, for example outside the 24-hour customer service window; Meta matches or auto-creates a template asynchronously. The WhatsApp Business Account must be eligible for Direct Send [...] Utility messages only; marketing content is not allowed under this category. [...] one of: utility
> - **linkPreview** `boolean`: WhatsApp only. Set false to send the message without a link-preview thumbnail for the first URL in the text. Defaults to true

Exemplo literal:
```bash
curl -X POST "https://zernio.com/api/v1/inbox/conversations/CONVERSATION_ID/messages" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "accountId": "YOUR_ACCOUNT_ID", "message": "Hello team!" }'
```

Resposta 200, literal:
> - **messageId** `string`: Platform id of the sent message (not returned for Reddit). For WhatsApp this is the raw Meta wamid, the same id delivered as message.platformMessageId on webhooks and delivery-status updates, and the value to pass as replyTo to quote-reply.
> - **conversationId** `string`: Zernio conversation id, echoed so the thread can be read back or replied to. It equals the id the list-conversations endpoint returns for Telegram, WhatsApp, SMS and Slack [...]
> - **attachments** `array[object]`: Echo of the sent attachment with its resolved public URL, when one is available (Facebook, Instagram, Telegram, WhatsApp).

Sobre URLs de mídia para envio, literal:
> Media URLs must be: Publicly accessible (no authentication required); Returning actual media bytes with the correct `Content-Type` header; Not behind redirects that resolve to HTML pages; Hosted on a fast, reliable CDN.
> **Supabase URLs:** Zernio auto-proxies Supabase storage URLs, so they work without additional configuration.

Kit: `enviarTexto(conversationId, texto)` manda `{accountId, message, linkPreview:true}`; `enviarMidia(conversationId, url, legenda)` manda `attachmentUrl`. `mensagens.whatsapp_id` recebe o `messageId` (wamid). O kit não usa `category: utility` (a régua é marketing); fica disponível para confirmação de pedido.

## 5. `GET /v1/inbox/conversations` (procurar a conversa pelo telefone)

Parâmetros, literal:
> - **profileId** (optional) in query: Filter by profile ID
> - **platform** (optional) in query: Filter by platform
> - **status** (optional) in query: Filter by conversation status
> - **sortOrder** (optional) in query: Sort order by updated time
> - **limit** (optional) in query: Maximum number of conversations to return
> - **cursor** (optional) in query: Pagination cursor for next page
> - **accountId** (optional) in query: Filter by specific social account ID

Resposta, literal:
> - **data** `array[object]`:
>   - **id** `string`: Opaque conversation identifier. Pass it back verbatim to any /v1/inbox/conversations/{conversationId} route; do not assume a fixed format.
>   - **platform**, **accountId**, **accountUsername**, **participantId**, **participantName**, **participantPicture** `string,null`, **lastMessage**, **updatedTime** (date-time), **status** (active, archived), **unreadCount**, **url**
>   - **metadata** `object,null`: Click attribution for a conversation that started from a Meta ad or a ref-tagged ig.me / m.me link. Absent when the conversation did not originate from an attributable click.

> `GET /v1/inbox/conversations/{conversationId}`: Retrieve details and metadata for a specific conversation. Requires accountId query parameter.

**Suposição:** a descrição da rota lista "Supported platforms: Facebook, Instagram, Twitter/X, Bluesky, Reddit, Telegram" (texto antigo), mas outras páginas dizem que conversas de WhatsApp são armazenadas e listadas; o kit filtra `platform=whatsapp` + `accountId` e compara `participantId` só por dígitos, paginando por `pagination.nextCursor` (nome do cursor visto na rota de mensagens). No WhatsApp não há criação sem template, então `conversaPorParticipante` só lista.

## 6. Mídia recebida: `GET /v1/whatsapp/media/{mediaId}`

Literal:
> Streams the binary for a WhatsApp attachment. This is the endpoint the `url` on a WhatsApp `attachments[]` entry points at, in both the `message.received` webhook and the List messages response.
> **This is an authenticated endpoint, not a public link.** Send `Authorization: Bearer <your API key>` exactly as you would for any other call. Passing the URL straight to a browser, an LLM vision API, or a no-code "download file" step without the header returns `401`. [...] it differs from Instagram, Facebook and Telegram, whose `attachments[].url` is a direct CDN link that needs no header.
> **Fetch on receipt, not lazily.** WhatsApp media lives in Meta's media store, not ours, and it is removed after a limited retention window (currently 7 days, and Meta has been dropping some inbound media sooner). Once Meta drops it the media is unrecoverable and this endpoint answers `400` permanently, so retrying will never succeed. Download and store the bytes when the webhook arrives.

Sobre `accountId` na rota (dito na rota irmã de resolver anexo): "Note that **`accountId` is a required query parameter**; omitting it returns `400` `missing_required_field`, which is the same requirement `GET /v1/whatsapp/media/{mediaId}` has."

Kit: `Zernio.baixarAnexo(url)` manda o Bearer quando o host é zernio.com e acrescenta `accountId` se a URL de `/whatsapp/media/` vier sem ele; `zernio-entrada` chama a `midia-processar` (ramo `url_anexo`) no mesmo instante do webhook.

## 7. Webhook `message.received`

Literal (a doc corta a listagem no meio, por isso o que segue é parcial):
> **Payload for `message.received`:**
> - **id** (required) `string`: Stable webhook event ID
> - **event** (required) `string`: one of: message.received
> - **message** (required) `object`:
>   - **id** (required) `string`: Internal message ID
>   - **conversationId** (required) `string`: Internal conversation ID
>   - **platform** (required) `string`: one of: instagram, facebook, telegram, whatsapp, sms
>   - **platformMessageId** (required) `string`: Platform's message ID
>   - **direction** (required) `string`: one of: incoming, outgoing
>   - **text** (required) `string,null`: Message text content
>   - **attachments** (required) `array[object]`:
>     - **type** (required) `string`: Attachment type (image, video, file, sticker, audio, share)
>     - **url** (required) `string`: Where to fetch the attachment. [...]

Literal (página de migração da Kapso, descreve o resto):
> Payloads are Zernio-shaped rather than Meta-shaped: the message text is at `message.text`, the wamid at `message.platformMessageId`, the sender at `message.sender` (with `phoneNumber`, and `businessScopedUserId` as the durable identity anchor), and WhatsApp extras (button taps, flow responses, CTWA `referral` with `ctwa_clid`) under `metadata`.

Literal (rota de envio): "Tap events are delivered through the `message.received` webhook with WhatsApp-specific `metadata` fields (`interactiveType`, `interactiveId`, `flowResponseJson`, `flowResponseData`)."

Literal (`message.failed`, que mostra os blocos irmãos): "**message** (required): `InboxWebhookMessage`; **conversation** (required): `InboxWebhookConversation`; **account** (required): `InboxWebhookAccount`; **timestamp** (required) `string` (date-time): UTC time at which Zernio generated this event". "The payload `error` object includes `code`, `title`, and `message` from the platform".

Literal (roteamento multi-tenant): "| Inbox events (`message.received`, …) | `account.id` |".

**Suposição** (forma completa, tirada do tipo TypeScript usado em produção no vertex-crm e do handler do mia_vertex):
```ts
{
  id, event: "message.received", timestamp,
  message: { id, conversationId, platform, platformMessageId, direction, text, attachments: [{ type, url, mimeType?, fileName? }],
             sender: { id, name?, username?, picture?, phoneNumber?, businessScopedUserId? }, sentAt, isRead, metadata? },
  conversation: { id, platform, participantId?, participantName?, participantPicture?, metadata? },
  account: { id, platform, username, displayName?, platformUserId? }
}
```
O kit lê telefone em `message.sender.phoneNumber` → `conversation.participantId` → `sender.id`; nome em `sender.name` → `conversation.participantName` → `sender.username`; `mimeType`/`fileName` nos anexos são opcionais e têm padrão por tipo. Foto de contato **não existe** no WhatsApp (comprovado 6 vezes em produção: `participantPicture` vem null). Localização e contato compartilhado: forma não documentada; o kit procura `metadata.location`/`metadata.contacts` e anexos `type: location|contacts`.

## 8. Outros eventos que o kit assina

Literal (lista de eventos de inbox): `message.received`, `message.sent`, `conversation.started` ("Fired once when a new conversation begins between an account and a contact, on any DM platform"), `message.edited`, `message.deleted`, `message.delivered`, `message.read`, `message.failed` ("Fired when an outgoing message fails to deliver (WhatsApp only)"), `reaction.received`, `comment.received`, `review.new`, `review.updated`. Eventos de conta e template citados na doc: `account.connected`, `account.disconnected`, `whatsapp.template.status_updated`, `whatsapp.number.*`. Teste: `POST /v1/webhooks/test` manda `event: "webhook.test"`.

Kit assina `message.received`, `message.failed`, `conversation.started`, `whatsapp.template.status_updated`, `account.disconnected`. **Suposição:** forma do payload de `whatsapp.template.status_updated` (o kit lê `template.name|templateName`, `language`, `status` de forma defensiva).

## 9. Registro do webhook e assinatura

Literal (`POST /v1/webhooks/settings`):
> Create a new webhook configuration. Maximum 50 webhooks per user. `name`, `url` and `events` are required. `url` must be a valid URL and `events` must contain at least one event. Whitespace is trimmed from `url` before validation. Webhooks are automatically disabled after 10 consecutive delivery failures.

Literal (`PUT /v1/webhooks/settings`): "Update an existing webhook configuration. All fields except `_id` are optional; only provided fields will be updated."

Exemplo literal de registro:
```bash
curl -X POST https://zernio.com/api/v1/webhooks/settings \
  -H "Authorization: Bearer YOUR_ZERNIO_API_KEY" \
  -d '{
    "name": "messaging-events",
    "url": "https://yourapp.com/webhooks/zernio",
    "events": ["message.received", "message.sent", "message.delivered", "message.read", "message.failed", "conversation.started", "whatsapp.template.status_updated", "call.received", "call.ended"],
    "secret": "your-signing-secret"
  }'
```

Assinatura, literal:
> If the webhook has a secret configured, every delivery includes an `X-Zernio-Signature` header. The signature is the lowercase hex `HMAC-SHA256` of the raw request body keyed by your webhook secret.
> - `X-Zernio-Signature`, the signature.
> - `X-Late-Signature`, legacy alias of the above, kept for backward compatibility.
> Read the raw body, compute the HMAC, and compare it to the header value

Entrega e retentativas, literal:
> A delivery is considered successful when your endpoint returns a `2xx` response within 5 seconds. Any other outcome (non-`2xx` status, request timeout, connection error) triggers a retry on an exponential backoff schedule capped at 24 hours. Up to 7 attempts are made per event. [...] After the 7th attempt fails the event is moved to a dead-letter queue and is no longer retried automatically.
> Delivery is at-least-once, so dedupe on the event ID. [...] Dedup key: `payload.id` (also `X-Zernio-Event-Id` header).

Contradição na própria doc: a rota de criação diz "automatically disabled after 10 consecutive delivery failures"; a página de retentativas diz "Webhooks are never auto-disabled based on failure count". Em produção (14/07/2026) o webhook **foi** desligado com `disabledReason: auto:sustained_failure`. O kit assume que desliga, e `?instalar=1` reativa por PUT. **Suposição** também: a assinatura pode vir com prefixo `sha256=` (visto em produção); o kit aceita os dois. O kit gera o segredo (32 bytes hex), grava em `zernio:webhook_secret` e passa em `secret`; a URL registrada leva `?token=<ambiente.token_interno>`, validado sempre. Dedupe no kit é pelo `whatsapp_id` único em `mensagens` (o `platformMessageId`), não pelo id do evento.

## 10. Anúncios Click-to-WhatsApp (`ctwa_clid`)

Literal:
> When a user reaches your WhatsApp business via a CTWA ad, Meta attaches a `referral` object, including `ctwa_clid` (Meta's click ID for WhatsApp), to the **first inbound message** of the conversation. Zernio's webhook handler captures it automatically and persists it on the Conversation record's `metadata`:
> ```json
> { "metadata": { "ctwa_clid": "AbCdEfGhIjKlMn0pQrStUvWxYz", "ctwa_captured_at": "2026-04-27T09:18:44.991Z", "ctwa_source_id": "120000000000000000", "ctwa_source_url": "https://fb.me/...", "ctwa_headline": "Chat with us on WhatsApp", "ctwa_source_type": "ad" } }
> ```
> The capture is one-shot: once `ctwa_clid` is set, later messages from the same user never overwrite it (Meta only emits `referral` on the first message after a click).

Kit: procura `message.metadata.referral.ctwa_clid`, `message.metadata.ctwa_clid` e `conversation.metadata.ctwa_clid`; grava um `lead_eventos` tipo `origem_anuncio` por `ctwa_clid` (não repete) e cria o lead com `origem='anuncio'`. Conversões de volta para a Meta (`LeadSubmitted`, `Purchase`) existem na API (`accountId`, `eventName`, `eventId`, `conversationId` ou `phoneE164`) e ficam para a etapa 5.

## 11. Conexão do número (Embedded Signup e coexistência)

Literal (Option 1: Redirect Flow):
> 1. Your app calls the connect endpoint to get an auth URL
> 2. You redirect the user to Meta's WhatsApp signup page
> 3. User selects or creates a WhatsApp Business Account and picks a phone number
> 4. User is redirected back to your app with the connection details
> `GET /v1/connect/whatsapp?profileId=...&redirect_url=...` → `authUrl`

Literal (`POST /v1/connect/whatsapp/embedded-signup`): "Exchange the authorization code Meta Embedded Signup returns to your browser SDK. This is the headless completion path for WhatsApp".

Literal (`POST /v1/connect/whatsapp/credentials`, aviso): "connecting subscribes your own Meta app to this WABA with an override callback that redirects its webhook delivery to Zernio. This WABA's events stop reaching any callback URL you had configured before, immediately and with no overlap window."

Literal (coexistência):
> Businesses that already use the **WhatsApp Business app** can connect their existing number to Cloud API without giving up the app. During the Embedded Signup flow (Option 1), they will see an option to connect their existing WhatsApp Business app account and phone number.
> - Their phone number works with **both** the WhatsApp Business app and Cloud API simultaneously
> - Messages sent and received are **mirrored** between both apps (up to 6 months of history is synced)
> - Contacts from the WhatsApp Business app are imported automatically
> | Throughput | Fixed at 20 messages per second |
> | Group chats (app-side) | Not synced. WA Business app groups are not visible via API |
> | Groups API | Not supported. [...] you need a non-coexistence number (Cloud API only) |
> | Voice/video calls | Not supported via API |
> | Disappearing messages | Turned off for all 1:1 chats |
> | View once messages | Disabled for all 1:1 chats |
> | Broadcast lists | Disabled in the WA Business app |
> **Disconnection:** The business disconnects from the WhatsApp Business app (Settings > Account > Business Platform > Disconnect). This cannot be done via API. Meta notifies Zernio when this happens, so the account is deactivated

Kit: a conexão é feita no painel da Zernio (Accounts › Connect › WhatsApp), não pelo app do cliente; `account_id` vem de `GET /v1/accounts` (o `?instalar=1` lista as contas `platform: whatsapp`). Health: `GET /v1/accounts/{accountId}/health` inclui `platformConnection` ("The OAuth token can be perfectly valid while Meta refuses to serve the phone-number object").

## 12. Templates

Literal: `GET /v1/whatsapp/templates`: "List message templates for the WhatsApp Business Account (WABA) associated with the given account. Templates are fetched directly from the WhatsApp Cloud API. One entry per **name + language**". `POST /v1/whatsapp/templates`: "Custom template: Provide components with your own content. Submitted to Meta for review (can take up to 24h). Library template: Provide library_template_name instead of components [...] pre-approved (no review wait)."

Erros comuns, literal:
> | "Template not found" (132001) | Template name or language code doesn't match | Verify the exact template name and language code (e.g., "en" not "en_US") |
> | "Re-engagement required" (131026) | 24-hour conversation window expired | Send an approved template message to re-initiate |
> | "Rate limit hit" (131047) | Too many messages sent too quickly | Reduce sending frequency |
> | "Media download failed" (131052) | WhatsApp can't fetch media from the URL | Ensure URL is publicly accessible |

Kit: `zernio_templates` é o espelho local (nome, idioma, corpo, aprovado, uso, parametros). `Zernio.listarTemplates()` existe para conferir o status na Meta. **Suposição:** o idioma do template brasileiro é `pt_BR` (a Meta aceita `pt_BR`; a doc alerta que o código tem de bater exatamente com o cadastrado).

## 13. Sandbox (teste sem WABA)

Literal: `POST /v1/whatsapp/sandbox/sessions`: "Creates (or refreshes) a pending sandbox session for the given phone and immediately fires the verified sandbox template from the shared sandbox number to that phone. The session activates when the phone owner replies to that WhatsApp message". Depois, `POST /v1/inbox/conversations` com `accountId` do sandbox e `templateName: "sandbox_start"`. Útil para testar o kit antes da WABA do cliente existir; não é usado pelas funções.

## 14. Resumo do que o kit assume sem confirmação literal

1. Forma completa de `message.sender`, `conversation` e `account` no webhook (seção 7): vem de código em produção, não da doc.
2. `mimeType` e `fileName` nos anexos: opcionais; padrão por tipo quando faltam.
3. Localização e contato compartilhado: forma desconhecida; leitura defensiva.
4. `GET /v1/inbox/conversations` inclui WhatsApp e pagina por `pagination.nextCursor`.
5. Payload de `whatsapp.template.status_updated`.
6. Webhook auto-desativa por falhas seguidas (a doc se contradiz; produção confirma que sim).
7. Assinatura pode vir com `sha256=`.
8. O id de envio é o `message.conversationId` (a doc atual) e não o `participantId` (nota interna antiga); há fallback por telefone.
9. Resposta de `POST /v1/webhooks/settings` traz o webhook em `webhook`, `data` ou na raiz (o kit lê os três).
10. Mensagem com mais de 24 h entregue pelo webhook (espelho da coexistência) é tratada como histórico e não acorda o agente.
