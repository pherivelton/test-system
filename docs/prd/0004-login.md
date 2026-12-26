# 0004 - Login

**Status:** Entregue ([PR #16](https://github.com/pherivelton/linkurto/pull/16))

## Problema

Qualquer pessoa com acesso à API vê e exclui os links de todo mundo. O [PRD 0001](0001-api-de-links.md) deixou o login de fora de propósito.

## Objetivo

Cada pessoa tem uma conta e só vê e exclui os próprios links. Os links curtos continuam abrindo para qualquer um.

## Requisitos

Conta e sessão:

- [x] Dá para criar conta com e-mail e senha. A conta criada já entra logada. Depois, o [PRD 0012](0012-confirmar-email-e-recuperar-senha.md) passou a exigir a confirmação do e-mail antes de entrar.
- [x] E-mail inválido ou senha com menos de 8 ou mais de 128 caracteres é recusado (400). Depois, o [PRD 0007](0007-protecao-do-login.md) subiu o mínimo para 12 e criou outras regras, e o [PRD 0008](0008-validacao-no-cadastro.md) passou a exigir um número.
- [x] E-mail já cadastrado é recusado (409), mesmo com duas requisições simultâneas ou com maiúsculas diferentes. Depois, o [PRD 0012](0012-confirmar-email-e-recuperar-senha.md) trocou o 409 por uma resposta igual com ou sem conta.
- [x] Entrar com e-mail inexistente ou com senha errada dá a mesma resposta (401).
- [x] Sair encerra a sessão no servidor: o cookie antigo deixa de funcionar.
- [x] A sessão dura 7 dias e continua válida quando o backend reinicia.
- [x] A senha nunca aparece em respostas ou logs, e o banco guarda só o hash.

Links:

- [x] Sem login, `GET /links`, `POST /links` e `DELETE /links/:id` respondem 401.
- [x] `GET /links` devolve só os links de quem está logado.
- [x] Excluir o link de outra pessoa responde 404, igual a um link que não existe, e não apaga nada.
- [x] `GET /:code` e `HEAD /:code` continuam públicos.
- [x] Links criados antes do login continuam redirecionando, mas não aparecem na lista de ninguém.

Tela:

- [x] Há páginas para entrar e para criar conta. Os erros aparecem junto do formulário, sem apagar o e-mail digitado.
- [x] Quem não está logado e abre a lista vai para a página de entrar. Se a sessão expirar, acontece o mesmo.
- [x] A tela mostra o e-mail de quem está logado e um botão para sair.

## Fora do escopo

- Recuperar ou trocar a senha, e confirmar o e-mail. Exigem enviar e-mails. A troca foi feita depois, no [PRD 0010](0010-minha-conta.md).
- Entrar com Google ou GitHub, e segundo fator.
- Papéis, como administrador, e links compartilhados entre contas.
- Excluir a conta. Feito depois, no [PRD 0010](0010-minha-conta.md).
- Limite de tentativas de login. É aceitável no uso local, mas **obrigatório antes de publicar na internet**. Feito depois, no [PRD 0007](0007-protecao-do-login.md).

## Decisões

| Decisão | Motivo |
| --- | --- |
| Pacote oficial `@nestjs/authentication` | já traz hash de senha, sessão e proteção das rotas; escrever isso à mão é arriscado |
| Sessão em cookie `HttpOnly`, e não JWT | o JavaScript da página não lê o cookie, e sair vale na hora |
| Sessões guardadas no PostgreSQL | por padrão ficam na memória e se perdem a cada reinício |
| Toda rota nasce fechada, e as públicas são marcadas | esquecer a marcação bloqueia a rota, em vez de expor dados |
| Filtrar pela conta na própria consulta, sem `@nestjs/authorization` | a única regra é "o link é meu"; um pacote de permissões seria exagero |
| 404, e não 403, para o link de outra pessoa | os ids são sequenciais, e o 403 confirmaria que o link existe |
| Coluna da conta aceita vazio | links antigos não têm dono, e apagá-los quebraria endereços já compartilhados |
| O cadastro avisa que o e-mail já existe | é mais claro para a pessoa; revela quem tem conta, o que é aceitável no uso local. Mudou no [PRD 0012](0012-confirmar-email-e-recuperar-senha.md) |
| Sem recuperação de senha neste ciclo | exige enviar e-mails; quem esquecer a senha perde o acesso aos próprios links, o que é aceitável no uso local. Mudou no [PRD 0012](0012-confirmar-email-e-recuperar-senha.md) |

## Riscos

- As receitas da skill `nestjs-auth` foram conferidas na versão 0.1.6 do pacote, e a atual é a 1.1.0. A primeira tarefa precisa provar que o login funciona nela.
- O navegador fala com o Next.js, e o Next.js fala com a API. O cookie precisa passar pelos dois sem se perder, e isso também entra na primeira tarefa.
