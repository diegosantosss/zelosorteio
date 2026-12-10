# Zêlo Número da Sorte

As participantes escolhem um número de 01 a 100 e informam o nome e um código entregue pela Verônica. Após salvar a solicitação, o site oferece um link para abrir a conversa do WhatsApp com a mensagem pronta e o protocolo. A participante confirma o envio no próprio WhatsApp.

## Operação pela Verônica

1. Acesse `/admin` e entre com o e-mail e senha cadastrados no Supabase Auth.
2. Crie uma campanha. Gere até 25 códigos de uma vez e copie-os antes de sair do painel. Envie um código individual a cada pessoa autorizada. Cada código vale por 7 dias.
3. Consulte as solicitações pendentes. Use o nome, número ou protocolo da mensagem para localizar o pedido. Aprove para confirmar ou rejeite para devolver o número à lista. Uma solicitação pendente expira após 24 horas.
4. Use **Liberar número** para desfazer uma escolha aprovada. Rejeição, liberação e expiração devolvem o número à lista. Para solicitar de novo, a participante precisa de outro código.
5. **Reiniciar campanha atual** arquiva a rodada e abre outra com o mesmo título e todos os números disponíveis. **Criar campanha** abre uma nova rodada com outro título. Os códigos antigos perdem a validade. Consulte os nomes anteriores escolhendo a campanha no histórico.

## Configuração

Use Node.js 22.12 ou mais recente. Copie `.env.example` para `.env.local` e configure a URL e a chave **publishable** do projeto Supabase dedicado. Use o número oficial da Zêlo no formato internacional, apenas com dígitos. O valor no exemplo vem do site do bazar. A chave administrativa `service_role` deve ficar exclusivamente no Supabase.

```sh
npm ci
npm test
npm run build
npm run dev
```

Em um projeto Supabase novo, aplique o SQL de `supabase/migrations`. Em **Authentication → Users**, crie a conta da Verônica com o e-mail acordado e uma senha definida por ela em canal privado. Desabilite novos cadastros públicos no projeto. Adicione o UUID da usuária à lista administrativa pelo SQL Editor, substituindo o valor de exemplo.

```sql
insert into zelo.admins (user_id)
values ('00000000-0000-0000-0000-000000000000');
```

Configure a URL do site e libere a URL completa de `/admin` em **Authentication → URL Configuration**. O envio de convites e links de redefinição para endereços externos depende da configuração SMTP do Supabase.

Publique a pasta `dist` em uma hospedagem estática. Em Cloudflare Pages, use `npm run build`, pasta `dist` e as três variáveis do exemplo no ambiente de produção. A configuração Vercel incluída mapeia o acesso direto a `/admin`.

Os RPCs públicos retornam status da grade e protocolo. Nomes e hashes dos códigos ficam em esquema privado com RLS. Os testes executam a migração em PostgreSQL via PGlite e verificam o fluxo administrativo, as autorizações, o reaproveitamento de números e a privacidade.
