# Zêlo Número da Sorte

As participantes escolhem um número de 01 a 100, informam o nome e descrevem o que compraram. O envio coloca o pedido diretamente no painel da Zêlo. A mensagem opcional no WhatsApp inclui o protocolo.

## Painel da Zêlo

1. Acesse `/admin` e entre com o e-mail e senha cadastrados no Supabase Auth.
2. Confira o nome e a compra informada. Use **Aprovar** para confirmar o número ou **Rejeitar** para devolvê-lo à lista. Uma solicitação pendente expira após 24 horas.
3. Use **Desfazer aprovação** para devolver o pedido à fila de análise por 24 horas. Use **Liberar número** para remover o pedido e disponibilizar o número.
4. Para abrir outro sorteio, use **Apagar campanha** e confirme a exclusão. Isso apaga as solicitações e os números da campanha. **Criar campanha** fica disponível em seguida.

## Configuração

Use Node.js 22.12 ou mais recente. Copie `.env.example` para `.env.local` e configure a URL e a chave **publishable** do projeto Supabase dedicado. Use o número oficial da Zêlo no formato internacional, apenas com dígitos. O valor no exemplo vem do site do bazar. A chave administrativa `service_role` deve ficar exclusivamente no Supabase.

```sh
npm ci
npm test
npm run build
npm run dev
```

Em um projeto Supabase novo, aplique o SQL de `supabase/migrations`. Em **Authentication → Users**, crie a conta administrativa da Zêlo com o e-mail acordado e uma senha definida pela responsável em canal privado. Desabilite novos cadastros públicos no projeto. Adicione o UUID da usuária à lista administrativa pelo SQL Editor, substituindo o valor de exemplo.

```sql
insert into zelo.admins (user_id)
values ('00000000-0000-0000-0000-000000000000');
```

Configure a URL do site e libere a URL completa de `/admin` em **Authentication → URL Configuration**. O envio de convites e links de redefinição para endereços externos depende da configuração SMTP do Supabase.

Publique a pasta `dist` em uma hospedagem estática. Em Cloudflare Pages, use `npm run build`, pasta `dist` e as três variáveis do exemplo no ambiente de produção. A configuração Vercel incluída mapeia o acesso direto a `/admin`.

Os RPCs públicos retornam status da grade e protocolo. Nomes e descrições de compras ficam em esquema privado com RLS. O banco permite uma campanha e até 100 solicitações armazenadas por vez. A expiração devolve o número à grade e os registros expirados são removidos no próximo envio ou ao apagar a campanha.
