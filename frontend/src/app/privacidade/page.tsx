import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacidade" };

// Fica gravado na página durante o build. Sem ele, ninguém teria como pedir a
// exclusão dos próprios dados.
const EMAIL = process.env.PRIVACY_EMAIL;
if (!EMAIL) {
  throw new Error("Defina PRIVACY_EMAIL (veja frontend/.env.example)");
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10 sm:py-16 [&_h2]:text-lg [&_h2]:font-semibold [&_section]:flex [&_section]:flex-col [&_section]:gap-2 [&_ul]:list-disc [&_ul]:pl-5">
      <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight">
        Privacidade
      </h1>
      <section>
        <h2>O que é guardado quando você abre um link curto</h2>
        <ul>
          <li>o seu endereço IP;</li>
          <li>
            o tipo e o modelo do aparelho, o sistema e o navegador, quando o
            navegador informa;
          </li>
          <li>
            a cidade, o estado e a posição aproximada, estimados pelo IP. A
            busca é feita aqui mesmo, sem enviar o IP a outra empresa;
          </li>
          <li>quantas vezes você abriu o link, e quando;</li>
          <li>o domínio do site em que o link estava, como exemplo.com.</li>
        </ul>
        <p>
          Um cookie com um código aleatório, chamado <code>__Host-device</code>,
          fica guardado junto desses dados. Ele permite reconhecer o mesmo
          aparelho quando ele abre de novo este ou outro link do linkurto.
        </p>
      </section>
      <section>
        <h2>O que é guardado de quem tem conta</h2>
        <p>
          O e-mail, os links criados e a senha, de uma forma que não permite
          lê-la. Um cookie, chamado <code>__Host-sid</code>, mantém você na
          conta. O e-mail também serve para enviar mensagens: ao criar a conta,
          para confirmar que ele é seu, e quando alguém pede para criar outra
          senha.
        </p>
      </section>
      <section>
        <h2>Para quê</h2>
        <p>
          Para mostrar a quem criou o link de que aparelhos e lugares ele foi
          aberto, e para impedir abusos.
        </p>
      </section>
      <section>
        <h2>Por quanto tempo</h2>
        <p>
          Os dados do aparelho são apagados em até 31 dias depois do seu último
          acesso ao link, e o registro de cada clique, em até 31 dias. Depois
          disso, fica só o total de cliques. O cookie do aparelho dura 30 dias.
          Os dados da conta ficam até você a excluir.
        </p>
        <p>
          Se ninguém confirmar o e-mail, a conta é apagada em até 8 dias depois
          de criada, ou em até 2 dias depois do último link enviado, o que vier
          por último.
        </p>
      </section>
      <section>
        <h2>Quem vê</h2>
        <p>
          A pessoa que criou o link, depois de entrar na conta dela, e quem
          administra o linkurto.
        </p>
      </section>
      <section>
        <h2>Como excluir os seus dados</h2>
        <p>
          Se você tem conta, exclua-a em{" "}
          <Link
            href="/conta"
            className="font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400"
          >
            Minha conta
          </Link>
          : os dados dela, os links e os registros de quem os abriu são apagados
          na hora.
        </p>
        <p>
          Se você abriu um link de outra pessoa, ou não consegue entrar na sua
          conta, escreva para{" "}
          <a
            href={`mailto:${EMAIL}`}
            className="font-medium break-all text-blue-700 underline underline-offset-4 dark:text-blue-400"
          >
            {EMAIL}
          </a>
          . Diga qual foi o link curto e quando você o abriu, para ser possível
          achar os seus dados. Se for sobre a sua conta, escreva do e-mail dela.
        </p>
      </section>
    </main>
  );
}
