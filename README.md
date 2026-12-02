# Aplicação do restaurante

A aplicação usa React com Vite e uma API Node.js/Express na pasta `restaurante/`. Os pedidos agora são armazenados no PostgreSQL. Ao iniciar a API, o esquema de `restaurante/server/schema.sql` é aplicado automaticamente; se o banco estiver vazio, os pedidos existentes em `server/db.json` são importados uma vez e o arquivo original é mantido.

## Configuração do PostgreSQL

1. Instale e inicie o PostgreSQL no computador (ou escolha um serviço PostgreSQL gerenciado).
2. Crie um banco chamado `restaurante` usando o pgAdmin ou o comando `createdb restaurante`.
3. Copie `restaurante/server/.env.example` para `restaurante/server/.env` e configure `PANEL_USER`, `PANEL_PASSWORD`, `SESSION_SECRET` e `DATABASE_URL` com seus valores. Exemplo local: `postgresql://postgres:SUA_SENHA@localhost:5432/restaurante`. Mantenha `.env` privado. Para serviços gerenciados que exigem SSL, configure `DATABASE_SSL=true`.
4. Na pasta `restaurante`, instale as dependências e inicie API e frontend em terminais separados:

```powershell
npm install
npm run server
```

```powershell
npm run dev
```

O painel fica na rota `/painel`. Os pedidos em andamento atualizam automaticamente e podem ser movidos para a aba **Pedidos prontos**. Os pedidos são arquivados no próprio PostgreSQL ao fechar o dia. A geração e impressão dos QR Codes fica em `/painel/mesas`. Em desenvolvimento local, computador e celulares precisam estar na mesma rede Wi-Fi; acesse o painel pelo IP do computador, não por `localhost`. O cliente precisa escanear o QR da mesa para abrir o cardápio, e a mesa fica bloqueada no checkout.

Os arquivos de imagem da aplicação ficam em `restaurante/public/img/`.
