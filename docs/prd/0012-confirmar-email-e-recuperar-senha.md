# 0012 - Confirmar o e-mail e recuperar a senha

**Status:** Entregue ([PR #32](https://github.com/pherivelton/linkurto/pull/32) e [PR #33](https://github.com/pherivelton/linkurto/pull/33))

## Problema

Quem esquece a senha perde a conta e os links. Além disso, dá para criar conta com o e-mail de outra pessoa, e o cadastro revela quem já tem conta, porque responde "Já existe uma conta com este e-mail". Com o cadastro aberto na internet, os três precisam ser resolvidos antes de publicar.

## Objetivo

Uma conta só funciona depois que a pessoa prova que o e-mail é dela, e quem esquece a senha cria outra por um link enviado ao e-mail. As telas de cadastro, de entrada e de recuperação não revelam quem tem conta.

## Como o e-mail é enviado

| Onde | Como | Custo |
| --- | --- | --- |
| Neste computador e nos testes da tela | cada e-mail vira um arquivo em `backend/var/mail`, e nada é enviado | nenhum |
| Na internet, mais tarde | por SMTP, com um serviço como o Brevo ou o Resend | os dois têm plano gratuito; em 25/12/2026, 300 e 100 e-mails por dia |

Tudo pode ser feito e testado agora, sem domínio nem conta em um serviço. A escolha do serviço fica para a publicação, e a troca é só de configuração.

## Requisitos

Cadastro:

- [x] `POST /auth/sign-up` com dados válidos responde sempre 202, sem corpo e sem entrar na conta. A resposta é a mesma, e no mesmo tempo, com ou sem conta naquele e-mail.
- [x] E-mail novo: a conta é criada sem confirmação, e chega um link que vale 24 horas e uma vez só.
- [x] E-mail de uma conta já confirmada: nada muda na conta, e chega um aviso de que ela já existe, com os caminhos para entrar e recuperar a senha.
- [x] E-mail de uma conta ainda não confirmada: a senha passa a ser a do último cadastro, e chega um link novo. Se a conta for confirmada no mesmo instante, a senha dela não muda.
- [x] Senha ou e-mail fora das regras continuam respondendo 400.

Confirmação:

- [x] O link abre `/confirmar-email`, que pede o e-mail e a senha. `POST /auth/confirm-email` confirma a conta e já entra.
- [x] O link é conferido antes da senha. Inválido, usado, vencido ou de outra conta, a resposta é sempre 400, com a senha certa ou não.
- [x] Com o link certo, senha errada responde 401, com "E-mail ou senha incorretos", e o link continua valendo. O mesmo acontece se a senha mudar enquanto é conferida.
- [x] Confirmar tem limite de tentativas por e-mail e por IP, com os números da entrada. Gravar a senha nova tem o limite por IP.
- [x] Só abrir o link não confirma nada.
- [x] Entrar com a senha errada, em uma conta que não existe ou em uma não confirmada, mesmo com a senha certa, responde o mesmo 401, com a mesma mensagem e no mesmo tempo.
- [x] Tentar entrar não envia e-mail. Quem perdeu o link repete o cadastro, que envia outro, ou recupera a senha, o que também confirma o e-mail.
- [x] Contas criadas há mais de 7 dias, sem confirmação e sem um link ainda válido, são apagadas pela limpeza diária.
- [x] As contas que já existem no banco passam a valer como confirmadas e continuam entrando.

Recuperar a senha:

- [x] `/entrar` leva a `/esqueci-a-senha`. `POST /auth/forgot-password` responde sempre 202, com ou sem conta, no mesmo tempo.
- [x] Se a conta existir, chega um link que vale 1 hora e uma vez só.
- [x] O link abre `/nova-senha`, com as regras do cadastro e a repetição da senha. A página não sabe o e-mail, então a regra das partes do e-mail aparece só como texto, e quem a confere é a API. `POST /auth/reset-password` grava a senha nova e responde 204.
- [x] A senha nova segue as regras do cadastro. Se for recusada, responde 400, e o link continua valendo.
- [x] Link inválido, usado ou vencido responde 400, e a tela oferece pedir outro. Trocar a senha por qualquer caminho invalida os links pedidos antes, menos ao repetir o cadastro de uma conta não confirmada.
- [x] A troca encerra todas as sessões e também confirma o e-mail, gravado junto com a senha. Depois, a pessoa entra com a senha nova.

Envio:

- [x] A resposta não espera o envio. Se ele falhar, o motivo sai no log, sem o e-mail da pessoa nem o link.
- [x] Cada e-mail recebe no máximo 3 mensagens de recuperação por hora e, em outra contagem, 3 de cadastro. Cada endereço IP provoca no máximo 10 por hora, somando tudo.
- [x] Passar do limite responde 429, igual com ou sem conta. Esgotar os cadastros de um e-mail não impede a recuperação da senha dele.
- [x] Os e-mails são em português, têm versão em texto e em HTML e não mostram nada digitado por quem fez o pedido.
- [x] `MAIL_TRANSPORT` aceita `file` ou `smtp` e é obrigatória, sem valor padrão. Com `smtp`, `SMTP_URL` e `MAIL_FROM` também são. Se algo faltar, a API não inicia e diz o quê.
- [x] `WEB_URL` diz o endereço da tela usado nos links, que nunca vem do pedido. Também é obrigatória, sem valor padrão.
- [x] O código do link vem depois de `#`, e não na parte do endereço que chega ao servidor.

Tela:

- [x] Depois do cadastro e do pedido de recuperação, a tela mostra os textos abaixo, iguais com ou sem conta. A mensagem "Já existe uma conta com este e-mail" deixa de aparecer na tela e passa a chegar só por e-mail.
- [x] As três páginas novas funcionam em 360 px de largura, só com o teclado e com leitor de tela.
- [x] `/privacidade` passa a citar o envio de e-mails e o prazo das contas não confirmadas.
- [x] Os nomes das páginas novas não podem ser códigos de link.

Textos, com o e-mail que a pessoa digitou:

| Onde | Texto |
| --- | --- |
| Tela, depois do cadastro | Enviamos uma mensagem para ana@exemplo.com. Abra-a para continuar. Se ela não chegar em alguns minutos, olhe o spam e confira se o endereço está certo. |
| E-mail, conta nova | Confirme seu e-mail para começar a usar o linkurto. O link vale por 24 horas. |
| E-mail, conta que já existe | Você já tem uma conta no linkurto. Entre com a sua senha ou crie outra, se a esqueceu. Se não foi você que tentou se cadastrar, ignore esta mensagem. |
| Tela, ao não conseguir entrar, por qualquer um dos três motivos | Não foi possível entrar. Confira o e-mail e a senha. Se você acabou de criar a conta, abra antes o link que enviamos para o seu e-mail. |
| Tela, depois do pedido de recuperação | Se ana@exemplo.com tiver uma conta, você vai receber um e-mail com o link para criar outra senha. Ele vale por 1 hora. Se não chegar, olhe o spam. |

## Fora do escopo

- Escolher e contratar o serviço de e-mail, e configurar o domínio: fica para a publicação.
- Trocar o e-mail da conta.
- Avisar por e-mail que a senha foi trocada ou que houve uma entrada nova.
- Entrar só com um link, sem senha, segundo fator, e entrar com Google ou GitHub.
- Captcha.
- Layout das páginas e dos e-mails: eles saem simples, e o visual é uma etapa própria, depois das funcionalidades.

## Banco de dados

- `users` ganha `emailVerifiedAt` (`timestamptz`, pode ficar vazia). A migration preenche as contas existentes.
- Uma tabela nova, `email_tokens`, guarda os links pendentes. Do código de cada link fica só o hash. Os vencidos são apagados pela limpeza diária. Os de uma conta somem com ela, por uma chave estrangeira, mesmo que o pedido chegue no instante da exclusão.

## Decisões

| Decisão | Motivo |
| --- | --- |
| Usar `EmailVerificationService` e `PasswordResetService`, do `@nestjs/authentication` | já estão instalados e resolvem uso único, validade e hash. Fica por nossa conta conferir de quem é o link antes de gastá-lo, não esperar o envio no cadastro e trocar o `?token=` do pacote por `#` |
| Pedir a senha ao confirmar | sem isso, alguém cadastraria o e-mail da vítima com a própria senha, esperaria ela clicar no link e entraria na conta |
| Uma mensagem só para senha errada, conta que não existe e conta não confirmada | um aviso próprio revelaria quem tem conta: bastaria cadastrar o e-mail da pessoa e tentar entrar com a mesma senha. A mensagem única ainda diz o que fazer a quem acabou de se cadastrar |
| Não enviar outro link ao tentar entrar | a tela não poderia avisar do envio sem revelar a conta, e o envio poderia mudar o tempo de resposta |
| Contar a recuperação separada do cadastro | com uma contagem só, três cadastros por hora com o e-mail de alguém impediriam essa pessoa de recuperar a senha |
| O cadastro deixa de entrar na conta na hora | é o que permite responder igual para todo mundo. Muda o [PRD 0004](0004-login.md) |
| O código vai depois de `#` no link | essa parte do endereço não é enviada ao servidor, então não fica em logs nem vai para outro site |
| Páginas que enviam o código por `POST` | antivírus e prévias de link abrem os endereços dos e-mails e gastariam um link que funcionasse só de abrir |
| `MAIL_TRANSPORT` sem valor padrão | com `file` como padrão, seria fácil publicar gravando links de senha em arquivo sem perceber |
| SMTP, e não a integração de um serviço | funciona com qualquer serviço, e a escolha fica para depois |
| Sem fila de envio | com o volume do plano gratuito, as 3 tentativas do pacote bastam; se falhar, a pessoa pede outro |

### Dependência nova

Aprovada junto com este PRD, no backend:

| Pacote | Para quê | Por que não fazer à mão |
| --- | --- | --- |
| `@nestjs/mail` (MIT, 1.0.1 em 25/12/2026, sem outras dependências) | montar e enviar os e-mails | codificação de acentos, anexos de texto e HTML, TLS e novas tentativas são fáceis de errar. O que está instalado não envia e-mail |

O pacote aceita o NestJS 12, que usamos, mas ainda não foi testado aqui. A primeira tarefa precisa provar que ele grava e envia um e-mail.

## Ameaças

Levantadas com a skill `security-and-hardening`. Quem controla um link destes controla a conta.

| Ameaça | Resposta |
| --- | --- |
| Descobrir quem tem conta pelo cadastro, pela confirmação ou pela recuperação | mesma resposta e mesmo tempo, e o limite conta antes de procurar a conta |
| Descobrir quem tem conta cadastrando o e-mail da pessoa e tentando entrar | a entrada responde igual para senha errada, conta que não existe e conta não confirmada |
| Cadastrar o e-mail de outra pessoa e esperar que ela confirme | a confirmação exige também a senha do cadastro, e recuperar a senha a substitui |
| Usar a confirmação para adivinhar a senha de alguém | sem um link válido daquela conta, a senha nem é conferida |
| Repetir o cadastro no instante da confirmação ou da recuperação, para deixar valendo outra senha | a confirmação só vale se a senha conferida ainda for a do banco, a recuperação grava senha e confirmação juntas, e o cadastro só troca a senha de uma conta não confirmada |
| Adivinhar ou reaproveitar um link | código aleatório de 256 bits, com validade e uso único, garantido pelo banco |
| Ler o banco e usar os links pendentes | só o hash é guardado |
| Fazer o link apontar para outro site, forjando o endereço do pedido | o endereço vem de `WEB_URL` |
| Encher a caixa de entrada de alguém | no máximo 6 mensagens por hora para cada e-mail, 3 de cada contagem |
| Gastar a cota diária do serviço com e-mails inventados | 10 por hora para cada IP. Com muitos IPs, o risco permanece |
| O invasor continuar conectado depois da recuperação | todas as sessões acabam |
| Links nos logs ou no git | o log não os mostra, e `backend/var/` fica fora do git |
| A senha do SMTP vazar | fica só no `.env`, e o gitleaks já procura segredos |

## Limites conhecidos

- Quem não consegue entrar não sabe qual dos três motivos foi. É o preço de não revelar quem tem conta.
- Alguém pode gastar as 3 mensagens de recuperação por hora de um e-mail. A pessoa recebe esses e-mails e pode usar o último link. Para isso valer também em uma conta não confirmada, repetir o cadastro não invalida os links de recuperação dela. Se isso acontecer no instante em que ela cria a senha nova, a tela diz que o link não serve mais, mas basta abri-lo de novo.
- Alguém pode repetir o cadastro de uma pessoa que ainda não confirmou, e a senha que ela escolheu deixa de valer. Recuperar a senha resolve, e `/confirmar-email` diz isso.
- Endereços diferentes que chegam à mesma caixa, como `ana+1@` e `ana@`, contam separado, então a caixa pode receber mais do que 6 mensagens por hora. Contar junto seria pior: daria para esgotar os pedidos de `ana@` sem que ela recebesse nenhum link. O limite de cada IP continua valendo.
- Se a limpeza diária rodar no instante em que alguém confirma, recupera ou repete o cadastro de uma conta não confirmada há mais de 7 dias, ela pode apagar a conta. Repetir o cadastro resolve.
- Quem já sabe a senha pode trocá-la e gastar essa cota, o que invalida os links e atrasa a recuperação. A saída é bloquear a conta, com o [PRD 0013](0013-controle-de-abuso.md).
- Os limites ficam na memória, como os do login, e zeram quando a API reinicia.
- Uma entrada com a senha antiga que esteja em andamento no instante da recuperação pode criar uma sessão, como na troca do [PRD 0010](0010-minha-conta.md#limites-conhecidos). Trocar a senha de novo a encerra.
- O link de recuperação fica no histórico do navegador e, até ser usado ou vencer, serve para quem mais usar o mesmo navegador. Tirá-lo do endereço faria a página perder o link ao recarregar, o que o celular faz sozinho quando a pessoa troca de aplicativo.
- Ao parar, a API espera os cadastros e os envios que já tinham começado. Os que chegam durante a parada, ou quando ela cai, se perdem, e a pessoa precisa repetir o pedido. No modo de desenvolvimento, no Windows, ela para na hora. O mesmo acontece com um cadastro se o banco falhar, e o motivo sai no log.
- Contas criadas antes deste PRD valem como confirmadas sem prova. Por isso, a publicação deve começar com o banco vazio.

## Riscos

- Quase todos os testes criam conta e já entram. Eles passam a precisar confirmar a conta, e a mudança precisa ficar em um lugar só: `createAccount` e `signIn`, em `frontend/e2e/api.ts`, e o equivalente no backend.
- A maioria dos testes da tela cria cada conta a partir de um IP diferente e não deve bater no limite. Os que fazem o cadastro pela própria tela dividem um IP, e `sign-up-rules.spec.ts` repete o e-mail e o IP: esses precisam ser adaptados.

## Testes

| O quê | Onde |
| --- | --- |
| Variáveis de e-mail e `WEB_URL` | `backend/src/config/env.spec.ts` |
| Cadastro, confirmação, recuperação, limites, limpeza, uso único, mudanças de senha simultâneas e respostas iguais | `backend/test/`, com banco de verdade e os e-mails na memória |
| Os fluxos inteiros, lendo o link no arquivo do e-mail, e acessibilidade | `frontend/e2e/` |
