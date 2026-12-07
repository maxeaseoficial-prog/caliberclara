# Ponte de teste do WhatsApp (QR code)

Conecta um chip de teste como "aparelho conectado" e responde com a Clara (que roda na Vercel).

**Use só um chip descartável.** É uma conexão não oficial e o número pode ser bloqueado.

## Rodar
```bash
cd bridge-whatsapp
npm install
node index.mjs
```
Escaneie o QR que aparece no terminal. Depois, de outro celular (o número precisa estar em `NUMEROS_PERMITIDOS`), mande uma mensagem para o chip.

A pasta `sessao/` guarda o login. Para trocar de chip, apague-a.
