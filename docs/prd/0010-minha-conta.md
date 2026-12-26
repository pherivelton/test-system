# 0010 - Minha conta

**Status:** Entregue ([PR #30](https://github.com/pherivelton/linkurto/pull/30))

## Problema

Quem tem a senha descoberta não consegue expulsar o invasor: não há como trocar a senha nem encerrar as outras sessões. E a conta só é excluída por pedido em e-mail, feito à mão. O [PRD 0007](0007-protecao-do-login.md#antes-de-publicar-na-internet) lista os dois pontos como obrigatórios antes de publicar.

## Objetivo

Em uma página própria, a pessoa troca a senha, o que encerra as sessões em todos os outros aparelhos, e exclui a conta com tudo o que é dela.

## Requisitos

Trocar a senha:

- [x] `POST /auth/change-password` recebe `currentPassword` e `newPassword` e responde 204.
- [x] A senha nova segue as mesmas regras do cadastro, inclusive não ter partes do e-mail e não ser muito comum. Fora disso, responde 400 com tudo o que falta.
- [x] Senha atual errada responde 400, no campo `currentPassword`, e nada muda. Senha nova igual à atual também responde 400.
- [x] Depois da troca, a senha antiga não entra mais, e as sessões dos outros aparelhos deixam de funcionar.
- [x] Quem trocou continua logado, com um cookie novo. O cookie antigo deixa de funcionar, mesmo que alguém o tenha copiado.
- [x] Se a senha mudar por outro caminho enquanto a troca confere a atual, a troca responde 400 e não grava nada.

Excluir a conta:

- [x] `POST /auth/delete-account` recebe `password` e responde 204. Senha errada responde 400, e nada é apagado.
- [x] A exclusão apaga a conta, as sessões em todos os aparelhos, os links e os cliques, falhas e aparelhos deles. Se uma parte falhar, nada é apagado.
- [x] Um link criado ao mesmo tempo que a exclusão não sobra no banco, e esse pedido responde 401.
- [x] Os links curtos da conta passam a responder 404, e o mesmo e-mail pode criar uma conta nova, vazia.
- [x] Nada muda nas contas e nos links das outras pessoas, nem nos links antigos sem dono.

Nas duas rotas:

- [x] Sem login, respondem 401.
- [x] Depois de 10 tentativas da mesma conta em 15 minutos, somando as duas rotas, a próxima responde 429, mesmo com a senha certa. O resto do sistema continua funcionando para ela.
- [x] As senhas nunca aparecem em respostas nem em logs.

Tela:

- [x] O e-mail no topo da lista leva a `/conta`, que exige login.
- [x] A troca pede a senha atual, a nova e a repetição da nova, com a mesma lista de regras do cadastro. Ao dar certo, a tela avisa que os outros aparelhos saíram da conta.
- [x] A exclusão explica o que será apagado, que os links param de funcionar e que não dá para desfazer. Só depois ela pede a senha e a confirmação.
- [x] Depois de excluir, a pessoa vai para `/entrar`, e o botão "voltar" não mostra os dados dela.
- [x] Os erros aparecem junto do campo certo. As senhas digitadas são apagadas ao sair da página.
- [x] A página funciona em 360 px de largura, só com o teclado e com leitor de tela.
- [x] `/privacidade` passa a dizer que a própria pessoa pode excluir a conta.

## Fora do escopo

- Trocar o e-mail da conta: depende de confirmar o e-mail novo, e pode vir depois do [PRD 0012](0012-confirmar-email-e-recuperar-senha.md).
- Recuperar a senha esquecida, que é do PRD 0012. Até lá, quem não lembra a senha pede a exclusão por e-mail.
- Lista de aparelhos conectados, com a saída de um por um.
- Baixar os próprios dados e um prazo para se arrepender da exclusão.
- Layout: a página usa os componentes e o estilo de hoje. O visual é uma etapa própria, depois das funcionalidades.

## Banco de dados

Nenhuma mudança. A exclusão apaga os links antes da conta, em uma transação, e os cliques e aparelhos somem junto com os links, como hoje.

## Decisões

| Decisão | Motivo |
| --- | --- |
| Pedir a senha atual nas duas ações | uma sessão aberta em um computador emprestado não basta para tomar ou apagar a conta |
| 400 para a senha atual errada, e não 401 | a tela trata 401 como sessão encerrada e levaria a pessoa para `/entrar` |
| Trocar também o cookie de quem fez a troca | se o invasor copiou esse cookie, encerrar só as outras sessões não o expulsaria |
| Apagar as sessões na mesma transação que grava a senha, e não com `SessionService.revokeAll()` | se apagar as sessões falhasse depois, a senha já teria mudado e o invasor continuaria na conta. Quem trocou recebe em seguida uma sessão nova, com `SignInService.signIn()` |
| `POST` para excluir, e não `DELETE` | a senha vai no corpo, e alguns servidores no caminho descartam o corpo de um `DELETE` |
| Excluir a conta apaga também os links | é o que se espera de "excluir meus dados". Sem dono, eles continuariam abrindo sem ninguém para corrigi-los. Depois, o [PRD 0013](0013-controle-de-abuso.md) passou a manter os desativados por abuso, sem dono |
| Apagar os links explicitamente, sem mudar a chave estrangeira | o [PRD 0013](0013-controle-de-abuso.md) precisa que um link desativado por abuso continue existindo sem dono |
| Travar a linha da conta no começo da exclusão | sem isso, um link criado no mesmo instante ficaria no ar sem dono |

## Ameaças

Levantadas com a skill `security-and-hardening`. O que há de valor é o acesso à conta e a permanência dos dados dela.

| Ameaça | Resposta |
| --- | --- |
| Quem pegou uma sessão aberta troca a senha ou apaga tudo | as duas ações pedem a senha atual |
| Usar a sessão aberta para adivinhar a senha atual | limite de 10 tentativas por conta em 15 minutos |
| Outro site enviar o pedido no lugar da pessoa | a API já recusa com 403 os pedidos feitos a partir de outro site, e a senha atual também é exigida |
| O invasor continuar conectado depois da troca | todas as sessões acabam, e a atual ganha um cookie novo |
| O invasor trocar a senha no mesmo instante em que a pessoa a troca ou recupera | a troca só grava se a senha conferida ainda for a que está no banco |
| Trocar a senha ou excluir a conta de outra pessoa | a conta vem sempre da sessão, e nunca do pedido |
| A exclusão deixar dados para trás | tudo acontece em uma transação, e um teste confere cada tabela |
| Senha gigante feita para travar a API | a nova e a atual têm um limite de tamanho, conferido antes da parte demorada |
| Repetir pedidos só para conferir as regras da senha nova, que pesam no servidor | limite de 100 por conta em 15 minutos, separado do limite de 10 da senha atual |

## Limites conhecidos

- Excluir a conta libera os códigos dos links, e outra pessoa pode usá-los, como já acontece ao excluir um link.
- Alguém com a sessão aberta pode gastar as 10 tentativas e impedir a troca por 15 minutos, quantas vezes quiser. A saída é recuperar a senha, com o PRD 0012.
- Uma entrada com a senha antiga que esteja em andamento no instante da troca pode criar uma sessão. Trocar a senha de novo a encerra.
- Se a conta for excluída no instante em que alguém entra nela ou troca a senha, pode sobrar no banco uma sessão sem dono, que não dá acesso a nada e some quando vence.
- Quem abre duas contas com a mesma senha no mesmo navegador exclui a última em que entrou, mesmo que a aba mostre a outra.
- As falhas de clique de um link excluído antes da conta, ou gravadas durante a exclusão, ficam até a limpeza de 30 dias. Elas têm só o código do link e o erro.
- Se o banco cair entre a troca da senha e a criação da sessão nova, a tela diz que não deu para trocar, mas a senha já é a nova e todos saíram da conta.
- A página foi conferida com testes automáticos e só com o teclado, mas não com um leitor de tela de verdade.
- A exclusão não alcança cópias de segurança do banco. Hoje não há nenhuma; ao publicar, elas precisam de um prazo.

## Testes

| O quê | Onde |
| --- | --- |
| Troca, sessões encerradas, exclusão em cada tabela, exclusão simultânea, limite e permissões | `backend/test/`, com banco de verdade |
| Página, foco, erros, "voltar" depois de excluir e acessibilidade | `frontend/e2e/` |
