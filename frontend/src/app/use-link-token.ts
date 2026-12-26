import { useSyncExternalStore } from "react";

/**
 * O código de um link enviado por e-mail. Ele vem depois de "#", que só o
 * navegador conhece: no servidor, é null.
 */
export function useLinkToken(): string | null {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("hashchange", onChange);
      return () => window.removeEventListener("hashchange", onChange);
    },
    () => window.location.hash.slice(1),
    () => null,
  );
}
