import Link from "next/link";
import { listLinks, shortUrl } from "@/lib/api";
import { clicksLabel } from "@/lib/clicks-label";
import { ContactLink } from "./contact-link";
import { CopyButton } from "./copy-button";
import { DeleteButton } from "./delete-link";
import { EditButton } from "./edit-link";
import { LocalTime } from "./local-time";

export async function LinkList() {
  const links = await listLinks();

  if (links.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        Você ainda não tem links. Cole uma URL no campo acima para criar o
        primeiro.
      </p>
    );
  }

  return (
    // O Safari ignora a lista sem marcadores; o role a devolve ao VoiceOver.
    <ul role="list" className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {links.map((link) => (
        <li key={link.id} className="flex flex-col gap-1 py-4">
          <a
            href={shortUrl(link.code)}
            target="_blank"
            rel="noreferrer"
            className="self-start font-medium break-all text-blue-700 underline-offset-4 hover:underline dark:text-blue-400"
          >
            {shortUrl(link.code)}
          </a>
          <p className="text-sm break-all text-zinc-700 dark:text-zinc-300">
            {link.url}
          </p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {clicksLabel(link.clicks)} · criado em{" "}
            <LocalTime date={link.createdAt} />
          </p>
          {link.urlChangedAt && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              URL trocada em <LocalTime date={link.urlChangedAt} />
            </p>
          )}
          {link.expiresAt && <Expiry date={link.expiresAt} />}
          {link.disabledAt && (
            <p className="text-sm font-medium text-red-700 dark:text-red-400">
              Desativado em <LocalTime date={link.disabledAt} /> por quem
              administra o linkurto. O link não abre mais. Para contestar, escreva
              para <ContactLink />.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <CopyButton text={shortUrl(link.code)} />
            <Link
              href={`/links/${link.id}`}
              aria-label={`Estatísticas de ${shortUrl(link.code)}`}
              className="rounded-lg border border-zinc-400 px-3 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
            >
              Estatísticas
            </Link>
            {/* A API os recusaria: excluir liberaria o código. */}
            {!link.disabledAt && (
              <>
                <EditButton
                  link={{
                    id: link.id,
                    shortUrl: shortUrl(link.code),
                    url: link.url,
                    expiresAt: link.expiresAt,
                  }}
                />
                <DeleteButton
                  link={{
                    id: link.id,
                    shortUrl: shortUrl(link.code),
                    url: link.url,
                  }}
                />
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Expiry({ date }: { date: string }) {
  return new Date(date) <= new Date() ? (
    <p className="text-sm font-medium text-red-700 dark:text-red-400">
      Expirado em <LocalTime date={date} />
    </p>
  ) : (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      Vale até <LocalTime date={date} />
    </p>
  );
}
