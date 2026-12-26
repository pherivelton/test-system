import type { Metadata } from "next";
import { ContactLink } from "../contact-link";

export const metadata: Metadata = { title: "Denunciar um link" };

export default function ReportPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10 sm:py-16 [&_h2]:text-lg [&_h2]:font-semibold [&_section]:flex [&_section]:flex-col [&_section]:gap-2 [&_ul]:list-disc [&_ul]:pl-5">
      <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight">
        Denunciar um link
      </h1>
      <p>
        Veja como avisar de um link perigoso e, no fim da página, como contestar
        um bloqueio.
      </p>
      <section>
        <h2>Se você digitou uma senha</h2>
        <p>Troque-a agora, no site verdadeiro.</p>
      </section>
      <section>
        <h2>O que pode ser denunciado</h2>
        <p>Um link curto do linkurto que leva a:</p>
        <ul>
          <li>
            um golpe, como uma página que imita um banco ou uma loja para pegar
            senhas ou dinheiro;
          </li>
          <li>um vírus ou outro programa perigoso;</li>
          <li>conteúdo ilegal;</li>
          <li>propaganda enviada sem ninguém pedir.</li>
        </ul>
      </section>
      <section>
        <h2>O que enviar</h2>
        <p>
          Escreva para <ContactLink /> e diga:
        </p>
        <ul>
          <li>o link curto, por inteiro;</li>
          <li>
            para onde ele levou: o endereço que apareceu no navegador. Não abra o
            link de novo só para copiá-lo;
          </li>
          <li>por que você o está denunciando.</li>
        </ul>
        <p>Não envie senhas, documentos nem dados do seu cartão.</p>
      </section>
      <section>
        <h2>O que acontece depois</h2>
        <p>
          Uma pessoa lê a denúncia e, se for um abuso, tira o link do ar.
        </p>
      </section>
      <section>
        <h2>Se bloqueamos o seu link ou a sua conta</h2>
        <p>
          Para contestar, escreva para <ContactLink /> a partir do e-mail da sua
          conta. Diga qual é o link curto e por que ele não é um abuso.
        </p>
      </section>
    </main>
  );
}
