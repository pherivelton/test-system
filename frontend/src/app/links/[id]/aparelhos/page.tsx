import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getLinkDevices, shortUrl } from "@/lib/api";
import { clicksLabel } from "@/lib/clicks-label";
import { BackLink } from "../../../back-link";
import { DeviceList } from "./device-list";

export const metadata: Metadata = { title: "Aparelhos" };

type DevicesPageProps = PageProps<"/links/[id]/aparelhos">;

export default function DevicesPage({ params }: DevicesPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:py-16">
      {/* O endereço só é conhecido na visita; o espaço evita que a página pule. */}
      <Suspense fallback={<div className="h-5" />}>
        <BackToStats params={params} />
      </Suspense>
      <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight">
        Aparelhos
      </h1>
      <Suspense
        fallback={
          <p className="text-zinc-600 dark:text-zinc-400">
            Carregando aparelhos…
          </p>
        }
      >
        <Devices params={params} />
      </Suspense>
    </main>
  );
}

async function BackToStats({ params }: Pick<DevicesPageProps, "params">) {
  const { id } = await params;
  return <BackLink href={`/links/${id}`}>Voltar para as estatísticas</BackLink>;
}

async function Devices({ params }: Pick<DevicesPageProps, "params">) {
  const { id } = await params;
  const result = await getLinkDevices(id);
  if (!result) notFound();
  if ("error" in result) {
    return (
      <p role="alert" className="text-red-700 dark:text-red-400">
        {result.error}
      </p>
    );
  }
  const link = result.data;
  const { deviceCount, devices } = link;

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="font-medium break-all">{shortUrl(link.code)}</p>
        <p className="text-sm break-all text-zinc-700 dark:text-zinc-300">
          {link.url}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {clicksLabel(link.total)} no total
        </p>
      </div>
      {devices.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          {link.total === 0
            ? "Nenhum aparelho abriu este link ainda."
            : "Nenhum aparelho para mostrar. Os cliques deste link são de antes deste registro ou de mais de 30 dias atrás."}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <p className="text-lg font-semibold">
              {deviceCount.toLocaleString("pt-BR")}{" "}
              {deviceCount === 1 ? "aparelho" : "aparelhos"} nos últimos 30 dias
            </p>
            {deviceCount > devices.length && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Aqui estão os {devices.length} vistos por último.
              </p>
            )}
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              A cidade, o estado e a localização são estimados pelo IP e podem
              estar errados, principalmente no celular ou com VPN. Fonte:{" "}
              <a
                href="https://db-ip.com"
                lang="en"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400"
              >
                IP Geolocation by DB-IP
              </a>
              .
            </p>
          </div>
          <DeviceList devices={devices} />
        </>
      )}
    </>
  );
}
