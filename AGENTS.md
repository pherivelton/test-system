# AGENTS.md

Encurtador de links, feito para aprender NestJS e Next.js. Como rodar: [README.md](README.md).

Leia o [CONSTRAINTS.md](CONSTRAINTS.md) antes de codar. Não afrouxe a régua para fazer uma mudança passar.

- `backend/`: API em NestJS. Leia também [backend/AGENTS.md](backend/AGENTS.md).
- `frontend/`: tela em Next.js. Leia também [frontend/AGENTS.md](frontend/AGENTS.md).
- `docs/prd/`: um PRD por funcionalidade, com o contexto e as decisões.
- `tasks/`: plano e tarefas do ciclo atual. Marque a tarefa em `todo.md` ao concluir.

## Funcionalidade nova

1. Leia os PRDs relacionados em [docs/prd/](docs/prd/README.md).
2. Escreva o PRD da funcionalidade a partir do modelo. Se ela cria ou muda uma rota, descreva nele o método, o caminho, a entrada, a resposta e os erros. Carregue antes a `api-and-interface-design` se a rota for nova ou se a mudança quebrar quem já a usa.
3. No mesmo PRD, liste as ameaças em até 5 linhas, ou escreva por que não há nenhuma. Carregue a `security-and-hardening` só se a mudança for sensível; aí a lista pode ser maior. Espere a aprovação do PRD antes de codar.
4. Implemente com testes para cada requisito.
5. Antes de cada commit, rode os testes afetados e leia o diff uma vez, sem skill de revisão nem agente. No fim de cada tarefa, rode a skill `verificar`.
6. Marque o PRD como entregue e atualize o que mudou no README e nos `AGENTS.md`.
7. Abra o PR com a `verificar` passando. Na descrição, escreva o que mudou, como testar e o resultado das verificações.
8. Com o PR completo e a CI verde, chame os agentes da tabela abaixo, uma vez.
9. Na resposta final, diga quais skills carregou, quais agentes rodaram e quantas vezes, e o que ficou sem corrigir.

**Mudança sensível** é a que mexe com login, senha, sessão, permissão, segredos, dados pessoais, criação ou validação de URL, redirecionamento, geração de código, limite de requisições ou rota pública, ou que tem um risco relevante na lista do passo 3. Mudar só a aparência de uma tela dessas não conta.

Correções de bugs, dependências e ajustes de configuração não precisam de PRD. Siga os passos 4 a 9. Se a mudança for sensível, liste as ameaças na conversa antes de codar.

## Quando chamar agentes

Agentes gastam muitos tokens. Use só os da tabela, a não ser que a pessoa responsável peça outro. Para pesquisar, planejar ou codar, não chame nenhum; a exceção é ler uma página da internet, quando só um agente conseguir.

| Mudança no PR | Agentes |
| --- | --- |
| Só documentos, textos ou testes | Nenhum |
| Configuração ou dependência, sem mudar código que roda e sem ser sensível | Nenhum. Em dependência, leia o changelog |
| Funcionalidade ou correção de bug | `code-reviewer` |
| Mudança sensível, inclusive em configuração ou dependência | `code-reviewer` e `security-auditor` |
| Tela nova, ou mudança em formulário, navegação, foco ou aviso | Acrescente o `accessibility-auditor`. Nas outras mudanças de tela, basta o axe |
| Bug que passou pelos testes | Acrescente o `test-engineer`, só para a parte afetada |
| Tela lenta, com relatório do Lighthouse feito nela, com login se ela exigir | Acrescente o `web-performance-auditor` |

Ao chamar:

- Rode os do mesmo PR ao mesmo tempo, espere todos e junte as correções em uma leva. Não chame de novo a cada push.
- Passe só o comando do diff em relação à `main`, o caminho do PRD e as regras do projeto que se aplicam. Não cole arquivos nem o histórico da conversa.
- Peça só o relatório: até 10 achados, por gravidade, com arquivo, linha, problema e correção. Os graves entram todos, mesmo que passem de 10.
- Eles não mudam arquivos nem rodam os testes, que dividem um banco.

Ao receber os achados (**grave** é Critical, High ou Required):

- Confira cada um no código. Corrija os graves e os Medium que procederem. Os demais, corrija só se for simples e não mexer em uma regra de segurança; senão, liste na resposta final.
- Rode a `verificar` antes do push das correções. Se uma delas mudar um comportamento definido no PRD, pare e pergunte.
- Repita um agente só se a correção de um achado grave dele mudar código que roda. Passe apenas o diff da correção, e no máximo uma vez. Se ainda sobrar algo grave, pare e mostre à pessoa responsável.
- Se o `code-reviewer` apontar uma falha de segurança grave e o `security-auditor` não tiver rodado, chame-o só para aquele trecho.
- Não publique o relatório nem falhas ainda abertas no GitHub.

## Quando usar cada skill

As skills e os agentes citados aqui são do plugin `agent-skills`. No backend, use também as `nestjs-*`, de `backend/.claude/skills/`. As skills do plugin que não aparecem neste arquivo não são necessárias.

Carregue a skill quando a situação aparecer, uma vez por PR. Se a sessão já a leu em outro PR, carregue de novo: a conversa longa é resumida, e as instruções se perdem.

Se uma skill discordar dos `AGENTS.md` ou do `CONSTRAINTS.md`, valem estes arquivos. Isso inclui as pastas e os formatos que elas sugerem, como `SPEC.md` e `docs/ideas/`, e os pedidos para chamar outras skills ou agentes.

| Situação | Skill |
| --- | --- |
| Pedido vago: não dá para dizer para quem é, ou como saber que deu certo | `interview-me` |
| O objetivo está claro, mas há vários caminhos possíveis | `idea-refine` |
| Escrever o PRD (passo 2) | `spec-driven-development` |
| Rota da API nova, ou mudança que quebra quem já a usa: tirar ou renomear um campo, mudar o tipo dele ou o que uma resposta significa | `api-and-interface-design`, no PRD ou, sem PRD, antes de codar. Use os códigos e o formato de erro que a API já usa. Para só acrescentar um campo, um limite ou um código de erro, siga o padrão atual, sem a skill |
| Mudança sensível (passo 3), dependência nova ou alerta do `npm audit` | `security-and-hardening` |
| Trabalho que não cabe em um PR só | `planning-and-task-breakdown`, com o plano em `tasks/` |
| Codar (passo 4) | `test-driven-development`, e `incremental-implementation` se a mudança tiver várias etapas |
| Tela nova ou alterada | `frontend-ui-engineering` para construir, e o axe de `frontend/e2e/accessibility.spec.ts` para conferir |
| Problema de acessibilidade que o axe ou o agente achou | `accessibility-engineering`. Os comandos dela não fazem login e só veriam a página de entrar |
| Biblioteca, ou recurso do Nest ou do Next.js, que o projeto ainda não usa, ou troca de versão principal | `source-driven-development` |
| Bug, teste falhando ou build quebrado, sem causa evidente | `debugging-and-error-recovery` |
| Remover uma rota ou funcionalidade, trocar uma biblioteca por outra, ou renomear ou apagar uma coluna do banco | `deprecation-and-migration` |
| Melhorar código que já está na `main`, sem mudar o que ele faz | `code-simplification`, em um PR separado e sem PRD |
| Lentidão, ou requisito de tempo no PRD | `performance-optimization`: meça antes e depois |
| Mudar a CI, ou falha que só acontece nela | `ci-cd-and-automation` |
| Mudar a régua | `constraint-driven-development`, com a aprovação que o `CONSTRAINTS.md` pede |
| Reestruturar um `AGENTS.md` ou uma skill do projeto, ou o agente repetir o mesmo erro | `context-engineering` |
| Conferir se o README, os `AGENTS.md` ou os PRDs ainda batem com o código | `documentation-and-adrs`. As decisões ficam no PRD, e não em `docs/decisions/` |

Só use a pedido da pessoa responsável pelo projeto:

- `code-review-and-quality`, ou outra skill de revisão: o agente `code-reviewer` já revisa o PR.
- `doubt-driven-development`: chama um agente a cada decisão e oferece enviar o código para outra IA.
- `shipping-and-launch` e `observability-and-instrumentation`: são para a etapa de publicação na internet. Hoje o uso é local.
- `browser-testing-with-devtools`: precisa de um MCP que não está configurado. Aqui, quem testa no navegador é o Playwright.
- `security-audit`, da [Cloudflare](https://github.com/cloudflare/security-audit-skill): só para auditar o projeto inteiro, por exemplo antes de publicar na internet. Não é do plugin: cada pessoa instala no próprio computador. Uma auditoria usa dezenas de agentes, então mostre antes a estimativa do `advise.cjs` e espere o OK. Guarde o relatório fora do repositório. Nos PRs, quem revisa a segurança continua sendo o `security-auditor`.

## Sessões

- Prefira uma sessão por PR: menos conversa acumulada gasta menos e evita esquecer regras.
- Ao terminar um PR de um plano, deixe em `tasks/` o que foi feito, a próxima tarefa e o que ainda depende de resposta. Depois, sugira continuar em uma sessão nova.
- Ao começar, leia só o PRD, a tarefa e os arquivos que vai mudar, com os testes deles e um exemplo parecido do projeto.

## Testes

- Escreva o teste antes do código e veja ele falhar. Em um bug, comece pelo teste que reproduz o erro.
- Use o teste mais simples que pegaria o erro: regra sem banco nem rede em `*.spec.ts`, ao lado do código do backend; rota, banco ou sessão em `backend/test/`; o que a pessoa vê e faz em `frontend/e2e/`.
- Complete o arquivo que já trata do assunto. Crie outro só para um assunto novo.
- Prefira o banco e a API de verdade. Simule só o que é difícil de provocar, como o sorteio de um código repetido.
- Confira o resultado, e não quais funções foram chamadas, a não ser que o número de chamadas seja a regra, como um limite de tentativas. Não teste o que o framework já garante.
- No navegador, espere pelo que deve aparecer, nunca por um tempo fixo.
- No fim da tarefa, use a skill `verificar`, de `.claude/skills/`: ela roda as verificações da régua na ordem certa. Se nada mudou desde a última vez, não rode de novo. Se só documentos mudaram, rode apenas o piso: `node scripts/floor-guard.mjs`.
- Rode os testes do backend e os da tela um de cada vez: os dois usam o banco `encurtador_test`, e os do backend esvaziam as tabelas.

## Arquivos novos

- Antes de criar um arquivo ou uma função, procure no projeto algo que já resolva.
- Siga a pasta e o nome dos arquivos vizinhos. No código, em geral, é minúsculas com hífen, em inglês; só as pastas que viram endereço na tela ficam em português, como `criar-conta/`.
- Não crie pastas genéricas, como `utils/` e `helpers/`, nem um `index.ts` que só reexporta outros arquivos.
- Dependência nova só com aprovação, no PRD ou na conversa. Explique por que o que já está instalado não resolve.

## Branches e PRs

- A `main` só recebe código por PR, com a CI verde. Crie a branch a partir da `main` atualizada: `feat/`, `fix/`, `chore/` ou `docs/`.
- Quem faz o merge é a pessoa responsável pelo projeto, nunca um agente.
- O hook `.githooks/pre-push` procura segredos antes do push. Se ele barrar, tire o segredo do commit; um agente nunca usa `--no-verify`. A versão do gitleaks dele e a de `.github/workflows/ci.yml` mudam juntas. Cada clone usa uma cópia, em `.git/hooks/`: não ligue o `core.hooksPath`, que rodaria os hooks do PR de outra pessoa.
- Um agente só faz commit, push ou abre PR depois do OK dessa pessoa. A aprovação do PRD, ou o pedido de correção ou ajuste, vale como OK para os commits na branch. Push e abertura do PR pedem outro OK, um só para os dois. As correções dos achados dos agentes não precisam de OK: aplique, faça o commit e o push no mesmo PR e depois conte o que mudou. Afrouxar a régua, instalar dependência nova e mudar um comportamento definido no PRD continuam precisando de aprovação.
- Textos, comentários, commits e PRs em português; nomes no código em inglês.
- PR de outra pessoa, ou do Dependabot, precisa da aprovação de quem está em `.github/CODEOWNERS`.
- A CI roda nos PRs e na `main`. Em uma branch sem PR, ela não roda sozinha: abra o PR ou use "Run workflow" na aba Actions.
- As regras da `main` ficam no GitHub e apontam para os nomes dos jobs em `.github/workflows/ci.yml`. Ao renomear um job, a regra precisa mudar junto, ou o merge fica travado.

## Manter este arquivo

Atualize o `AGENTS.md` da pasta certa quando mudar algo que não dá para perceber lendo o código: uma convenção, um comando ou uma armadilha. Decisões de uma funcionalidade vão no PRD, e não aqui.
