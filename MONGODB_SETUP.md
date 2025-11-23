# Configuração do MongoDB

## Problema Atual

O servidor está apresentando um erro de SSL ao tentar conectar ao MongoDB Atlas:
```
error:0A000438:SSL routines:ssl3_read_bytes:tlsv1 alert internal error
```

## Soluções Possíveis

### 1. Verificar a String de Conexão

Certifique-se de que sua MONGODB_URI está no formato correto:
```
mongodb+srv://usuario:senha@cluster.mongodb.net/nome-do-banco?retryWrites=true&w=majority
```

### 2. Configurar Acesso no MongoDB Atlas

1. Acesse [MongoDB Atlas](https://cloud.mongodb.com/)
2. Vá em **Database Access** e verifique se o usuário existe
3. Vá em **Network Access** e adicione seu IP ou `0.0.0.0/0` (todos os IPs)
4. Certifique-se de que o cluster está ativo

### 3. Atualizar a String de Conexão

No painel do MongoDB Atlas:
1. Clique em **Connect** no seu cluster
2. Escolha **Connect your application**
3. Copie a nova string de conexão
4. Substitua `<password>` pela senha real
5. Atualize o secret `MONGODB_URI` no Replit

### 4. Verificar Versão do Cluster

Se você está usando MongoDB 4.2 ou superior, a string deve usar `mongodb+srv://`.
Para versões antigas, use `mongodb://`.

## Status do Servidor

Atualmente, o servidor está rodando **SEM MongoDB**. Isso significa:
- ✅ O servidor web funciona
- ✅ As funcionalidades de IA funcionam
- ❌ Os dados **NÃO** estão sendo salvos no MongoDB
- ❌ Os dados estão sendo perdidos ao recarregar a página

## Como Testar se o MongoDB Está Funcionando

Após corrigir a string de conexão:
1. Reinicie o servidor
2. Verifique os logs por: `✓ MongoDB conectado com sucesso`
3. Tente salvar um documento no editor
4. Recarregue a página e veja se o documento foi mantido
