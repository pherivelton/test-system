# Tarefas do ciclo 4

Plano, decisões e riscos: [plan.md](plan.md).

Toda tarefa começa pelos testes e só termina quando a skill `verificar` passa nas pastas que mudaram. Os critérios abaixo resumem; os requisitos completos estão em cada PRD.

## PR 1: Minha conta (PRD 0010)

### [x] 1. Trocar a senha na API (M)

- [x] `POST /auth/change-password` troca a senha, encerra as outras sessões e dá um cookie novo a quem trocou. O cookie antigo deixa de funcionar.
- [x] Senha atual errada, senha nova fora das regras ou igual à atual respondem 400, e nada muda.
- [x] A 11ª tentativa da conta em 15 minutos responde 429, mesmo com a senha certa.
- [x] De duas trocas simultâneas com a mesma senha atual, só uma vale. A outra responde 400.

Depende de: PR dos PRDs na `main`. Arquivos: `auth.controller.ts`, `auth.schemas.ts`, `users.service.ts` e `rate-limit.ts`, em `backend/src/auth/`, e `backend/test/auth.e2e-spec.ts`.

### [x] 2. Excluir a conta na API (M)

- [x] `POST /auth/delete-account` apaga a conta, as sessões, os links, os cliques e os aparelhos. Uma falha no meio desfaz tudo.
- [x] Um link criado ao mesmo tempo não sobra no banco, e quem o criava recebe 401.
- [x] Outras contas e links sem dono não mudam. As tentativas somam com as da troca de senha.

Depende de: 1. Arquivos: `auth.controller.ts`, `auth.schemas.ts` e `users.service.ts`, `backend/src/links/links.service.ts`, `backend/test/`.

### [x] 3. Página da conta, com a troca de senha (M)

- [x] O e-mail no topo leva a `/conta`, que exige login.
- [x] O formulário mostra as regras do cadastro, os erros junto do campo e o aviso de que os outros aparelhos saíram.
- [x] As senhas digitadas somem ao sair da página, que passa no axe, no teclado e em 360 px.

Depende de: 1. Arquivos: `frontend/src/app/conta/`, `account-bar.tsx`, `actions.ts`, `frontend/src/lib/api.ts`, `frontend/src/proxy.ts`, `frontend/e2e/`.

### [x] 4. Excluir a conta na tela (S)

- [x] A tela diz o que será apagado e que não dá para desfazer, e só então pede a senha.
- [x] Depois, a pessoa vai para `/entrar`, e o "voltar" não mostra os dados dela.
- [x] `/privacidade` diz que a própria pessoa pode excluir a conta.

Depende de: 2 e 3. Arquivos: `frontend/src/app/conta/`, `actions.ts`, `frontend/src/lib/api.ts`, `privacidade/page.tsx`, `frontend/e2e/`.

### [x] 5. Entrega (S)

- [x] README, `AGENTS.md` e as pendências do PRD 0007 atualizados. PRD 0010 entregue, índice dos PRDs apontando para este plano, e PR aberto.

Depende de: 1 a 4.

**Checagem:** `code-reviewer`, `security-auditor` e `accessibility-auditor`. Você revisa e faz o merge.

## PR 2: Editar link (PRD 0011)

### [x] 6. Editar na API (M)

- [x] `PATCH /links/:id` muda só o que foi enviado. `expiresAt: null` tira a validade; pedido vazio ou com `code` responde 400.
- [x] O próximo acesso vai para a URL nova, e o total, os cliques e os aparelhos não mudam.
- [x] `urlChangedAt` só muda quando a URL fica diferente. O link de outra pessoa responde 404.

Depende de: PR 1. Arquivos: `link.entity.ts`, `links.schemas.ts`, `links.service.ts` e `links.controller.ts`, em `backend/src/links/`, migration, `backend/test/links.e2e-spec.ts`.

### [x] 7. Editar na tela (M)

- [x] "Editar" abre um diálogo com a URL e a validade, no horário da pessoa. Só o que mudou é enviado, então dá para corrigir a URL de um link expirado.
- [x] Erros ficam junto do campo sem perder o que foi digitado, e o foco volta ao botão ao salvar ou cancelar.
- [x] A lista mostra a data da troca de URL. Um link excluído em outra aba avisa e some da lista.

Depende de: 6. Arquivos: `edit-link.tsx` (novo), `link-list.tsx` e `actions.ts`, em `frontend/src/app/`, `frontend/src/lib/api.ts`, `frontend/e2e/`.

### [x] 8. Entrega (S)

- [x] README atualizado, o PRD 0005 aponta para o 0011, que fica como entregue, e PR aberto.

Depende de: 6 e 7.

**Checagem:** os mesmos três agentes, porque a edição mexe com permissão. Você revisa e faz o merge.

## PR 3: Recuperar a senha (PRD 0012, primeira parte)

### [x] 9. Provar o `@nestjs/mail` (S)

- [x] Um e-mail com acentos, em texto e HTML, é gravado em arquivo e chega a um servidor SMTP de mentira neste computador.
- [x] `npm audit` não aponta nada, e o pacote não roda scripts ao instalar.

Depende de: PR 2. A prova é descartável; só o pacote fica no projeto. **Se não funcionar, o trabalho para aqui.**

### [x] 10. Envio de e-mails (M)

- [x] `MAIL_TRANSPORT` e `WEB_URL` são obrigatórias, e com `smtp` também `SMTP_URL` e `MAIL_FROM`. Se algo faltar, a API não inicia e diz o quê.
- [x] Cada e-mail recebe no máximo 3 mensagens de recuperação por hora e, à parte, 3 de cadastro. Cada IP provoca no máximo 10, somando tudo.
- [x] Uma falha no envio sai no log, sem o e-mail da pessoa nem o link. `backend/var/` fica fora do git.

Depende de: 9. Arquivos: `backend/src/mail/`, `backend/src/config/env.ts` e `env.spec.ts`, `backend/.env.example`, `.gitignore`, variáveis na CI e no Playwright.

### [x] 11. Recuperar a senha na API (M)

- [x] `POST /auth/forgot-password` responde 202 igual, com ou sem conta. O link vale 1 hora e uma vez só, mesmo com dois usos simultâneos.
- [x] `POST /auth/reset-password` grava a senha, encerra todas as sessões e responde 204. Senha fora das regras não gasta o link.
- [x] No banco fica só o hash do código, e no e-mail ele vem depois de `#`. Trocar a senha invalida os links antigos, e excluir a conta os apaga.

Depende de: 10. Arquivos: entidade, armazenamento e regras da recuperação em `backend/src/auth/`, migration, `auth.controller.ts`, `auth.module.ts`, `backend/test/`.

### [x] 12. Recuperar a senha na tela, e entrega (M)

- [x] `/entrar` leva a `/esqueci-a-senha`, e o link do e-mail abre `/nova-senha`, com as regras do cadastro, sendo a das partes do e-mail só um texto. O fluxo inteiro passa lendo o arquivo do e-mail.
- [x] Um link que não serve mais oferece pedir outro. O código do link não chega aos logs do Next.js.
- [x] Os nomes das páginas são reservados, `/privacidade` cita os e-mails, o README explica as variáveis, e PR aberto.

Depende de: 11. Arquivos: `esqueci-a-senha/` e `nova-senha/`, em `frontend/src/app/`, `actions.ts`, `frontend/src/lib/api.ts`, `backend/src/links/links.schemas.ts`, `frontend/e2e/`.

**Checagem:** os mesmos três agentes. Você revisa e faz o merge.

## PR 4: Confirmar o e-mail (PRD 0012, segunda parte)

### [x] 13. Criação de contas nos testes em um lugar só (S)

- [x] No backend, os arquivos de teste usam a mesma função para criar conta e entrar. Na tela, tudo passa por `frontend/e2e/api.ts`.
- [x] Os cadastros feitos pela tela e os de `sign-up-rules.spec.ts` cabem nos limites de envio.
- [x] Nenhum teste muda o que confere, e todos passam.

Depende de: PR 3. Arquivos: `backend/test/`, `frontend/e2e/api.ts`.

### [x] 14. Confirmar na API (M)

- [x] O cadastro envia um link de 24 horas, mas ainda entra direto. As contas que já existem ficam confirmadas.
- [x] `POST /auth/confirm-email` pede e-mail, senha e link, confirma e entra. Sem um link válido daquela conta, a resposta é sempre 400. Com ele, senha errada responde 401 sem gastar o link.
- [x] Recuperar a senha também confirma o e-mail, na mesma gravação. Um cadastro no mesmo instante da confirmação ou da recuperação não deixa valendo outra senha.

Depende de: 13. Arquivos: `user.entity.ts`, `users.service.ts`, `auth.controller.ts` e o envio da confirmação, em `backend/src/auth/`, migration, `backend/test/`.

### [x] 15. Página de confirmação (S)

- [x] `/confirmar-email` pede o e-mail e a senha, confirma e abre a lista. Só abrir o link não confirma nada.
- [x] Link inválido ou vencido diz como receber outro. A página passa no axe, no teclado e em 360 px.

Depende de: 14. Arquivos: `frontend/src/app/confirmar-email/`, `actions.ts`, `frontend/src/lib/api.ts`, `frontend/e2e/`.

### [x] 16. O cadastro deixa de entrar direto (M)

- [x] O cadastro responde 202 igual, com conta nova, confirmada ou não confirmada, e o e-mail certo chega em cada caso.
- [x] Entrar com a senha errada, sem ter conta ou sem ter confirmado responde o mesmo 401, com a mensagem única do PRD, e não envia e-mail.
- [x] A tela manda olhar o e-mail e o spam, sem revelar se a conta existe.

Depende de: 15. Arquivos: `users.service.ts` e `auth.controller.ts`, `frontend/src/app/criar-conta/`, `frontend/src/lib/api.ts`, as funções da tarefa 13 e os testes de login.

### [x] 17. Limpeza e entrega (S)

- [x] Contas criadas há mais de 7 dias, sem confirmação e sem link válido, e links de e-mail vencidos são apagados todo dia. As contas confirmadas nunca são.
- [x] README, `AGENTS.md`, `/privacidade`, PRD 0004 e pendências do PRD 0007 atualizados. PRD 0012 entregue, e PR aberto.

Depende de: 16.

**Checagem:** os mesmos três agentes. Você revisa e faz o merge.

## PR 5: Controle de abuso (PRD 0013)

### [ ] 18. Limites por conta (S)

- [ ] O 31º link criado em 1 hora responde 429, e a tela mantém o que foi digitado. Dados inválidos não contam, e 40 pedidos simultâneos criam exatamente 30.
- [ ] A 61ª consulta de estatísticas e aparelhos em 1 minuto responde 429, e a tela diz para esperar.
- [ ] Uma conta não gasta o limite da outra.

Depende de: PR 4. Arquivos: `backend/src/links/links.controller.ts`, `backend/test/`, `frontend/src/lib/api.ts`, páginas de `frontend/src/app/links/`, `frontend/e2e/`.

### [ ] 19. Link desativado na API (M)

- [ ] O link responde 410, não conta nem registra nada. Editar e excluir respondem 409.
- [ ] Ninguém consegue usar o código de novo, nem depois de a conta ser excluída. Aí sobram só o código, a URL e as datas.
- [ ] Reativar devolve o link com os números de antes. Um link sem dono não pode ser reativado.

Depende de: 18. Arquivos: `link.entity.ts`, `links.service.ts` e `link-unavailable.filter.ts`, em `backend/src/links/`, `users.service.ts`, migration, `backend/test/`.

### [ ] 20. Conta bloqueada na API (M)

- [ ] As sessões são apagadas e não voltam no desbloqueio, e entrar com a senha certa responde 403. Todos os links da conta respondem 410.
- [ ] Confirmar o e-mail e recuperar a senha não dão acesso, e a limpeza não apaga a conta. Uma exclusão em andamento também não.
- [ ] Desbloquear devolve tudo, menos os links desativados um a um.

Depende de: 19. Arquivos: `user.entity.ts`, `users.service.ts` e `auth.controller.ts`, em `backend/src/auth/`, `links.service.ts`, migration, `backend/test/`.

### [ ] 21. Comandos (M)

- [ ] `npm run moderate --` com `show-link`, `disable-link`, `enable-link`, `disable-account` e `enable-account` faz o que o PRD diz.
- [ ] Argumento errado ou inexistente mostra uma mensagem clara, não muda nada e termina com erro. Repetir não muda a data, e caracteres de controle na URL aparecem escritos.

Depende de: 20. Arquivos: `backend/src/moderate.ts`, `backend/package.json`, `backend/test/`.

### [ ] 22. Telas (M)

- [ ] A lista mostra o link desativado com o contato, sem "Editar" nem "Excluir". Quem entra em uma conta bloqueada vê o contato.
- [ ] `/denunciar` abre sem login, diz o que enviar, e o rodapé e a página de link desativado levam a ela. `denunciar` e `privacidade` ficam reservados.
- [ ] As telas passam no axe, no teclado e em 360 px.

Depende de: 20. Arquivos: `frontend/src/app/denunciar/`, `link-list.tsx`, `layout.tsx`, `frontend/src/lib/api.ts`, `frontend/e2e/`.

### [ ] 23. Entrega (S)

- [ ] README com os comandos, `AGENTS.md`, `/privacidade`, PRD 0010 e pendências do PRD 0007 atualizados. PRD 0013 entregue, e PR aberto.

Depende de: 18 a 22.

**Checagem final:** os mesmos três agentes. Você revisa e faz o merge.
