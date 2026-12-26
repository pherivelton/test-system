<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Convenções do projeto

- **API:** só o servidor do Next.js fala com o backend, por `src/lib/api.ts` e pela variável `API_URL`. O navegador nunca chama a API, por isso ela não libera CORS.
- **Login:** `src/lib/api.ts` repassa só o cookie `__Host-sid` entre o navegador e a API, e o endereço de quem acessa, que a API usa no limite de tentativas. Quando a API responde 401, ele leva para `/entrar`. `redirect()` funciona lançando um erro, então não o chame dentro de um `try`.
- **Página nova que exige login:** em `src/proxy.ts`, inclua o caminho no `matcher` e na mesma condição de `"/"`, `"/conta"` e `"/links/"`. Sem isso, ela aparece por um instante antes de ir para `/entrar`. Ali ele só olha se o cookie existe; quem protege os dados é a API.
- **Privacidade:** `src/app/privacidade/page.tsx` lista o que é guardado de quem abre um link e de quem tem conta. Ao guardar um dado novo, ou mudar por quanto tempo, atualize a página. O e-mail de contato vem de `contactEmail()`, em `src/lib/contact.ts`, ou do `ContactLink`: é a `PRIVACY_EMAIL`, gravada no build, que falha sem ela.
- **Cabeçalhos de segurança:** ficam em `next.config.ts`. Para carregar algo de outro site (script, imagem, fonte), inclua o endereço dele lá, ou o navegador bloqueia.
- **Apagar o cookie:** `cookies().delete()` não apaga o `__Host-sid`, porque não envia `Secure`. Use `setSessionCookie("", 0)`.
- **Páginas visitadas:** o Next.js as mantém escondidas, com os dados. Por isso "Sair" recarrega tudo, e os `id` de uma página não podem se repetir em outra (use `useId`). Feche ao sair um `<dialog>` aberto com `showModal()`, como em `delete-link.tsx`, ou ele bloqueia os cliques na página seguinte.
- **Mudanças de dados:** Server Actions em `src/app/actions.ts`, que chamam `refresh()` para atualizar a lista. O que chega nelas vem do navegador e não é confiável. Uma senha, ou o código de um link de e-mail, vai sempre em um `FormData`: em desenvolvimento, o Next.js escreve os outros argumentos no terminal.
- **Dados sem cache:** com `cacheComponents` ligado, o que busca dados fica dentro de um `<Suspense>`, ou o build falha.
- **Datas:** mostre com `LocalTime` (`src/app/local-time.tsx`), que usa o fuso do computador da pessoa. O servidor não sabe esse fuso, então quem converte uma data digitada é o navegador.
- **Validação:** quem valida é a API, e a tela mostra a mensagem dela. Só o cadastro, a troca e a recuperação de senha também conferem durante a digitação, com uma cópia das regras em `src/lib/sign-up-rules.ts`. Ao mudar uma regra, mude nos dois lados: `e2e/sign-up-rules.spec.ts` falha se eles discordarem.
- **Campos de senha:** para criar uma senha, use `NewPasswordFields`, que traz as regras, a repetição e "Mostrar senha". Todo formulário com senha usa `useClearOnLeave`, que apaga o que foi digitado quando a pessoa sai da página.
- **Avisos:** o elemento com `role="status"` fica sempre na página e só o texto muda. Para esconder o vazio, use `empty:sr-only`, e não `empty:hidden`, que faz o leitor de tela perder o aviso.
- **Testes:** `npm run test:e2e` compila tudo e sobe o backend e o frontend nas portas 3100 a 3103, com o banco `encurtador_test`. Pode rodar junto com o ambiente de desenvolvimento. Depois do build, `npx playwright test <nome>` roda um arquivo só; se o código mudou, compile de novo antes.
- **Título da página:** toda página nova precisa de um `h1` com `tabIndex={-1}`. `FocusHeading` leva o foco para ele ao trocar de página; sem isso, o Tab começa no lugar errado.
- **E-mails nos testes:** cada um vira um arquivo em `backend/var/mail`. `linkSentTo`, em `e2e/api.ts`, espera o e-mail chegar e devolve o link dele. As páginas que abrem esses links leem o código com `useLinkToken`, de `src/app/use-link-token.ts`.
- **Bloqueios nos testes:** `moderate`, em `e2e/api.ts`, roda o comando de verdade, já compilado.
- **Contas nos testes:** os testes rodam em paralelo, e cada um entra com uma conta nova e já confirmada (`signIn`, em `e2e/api.ts`). A API aceita 10 cadastros por hora de cada endereço: quem cria a conta pela tela precisa de um endereço próprio (`newAddress`). Quem usa `WEB_SEM_API` leva a marca `@sem-api`, porque divide uma porta e precisa rodar em fila.
- **Tela nova:** inclua cada estado dela em `e2e/accessibility.spec.ts`.
- **Arquivos novos:** o componente fica ao lado da página que o usa, e em `src/app/` quando mais de uma usar. Em `src/lib/` fica só código sem tela. Coloque `"use client"` no menor componente que precisar, e não na página.
