import { contactEmail } from "@/lib/contact";

export function ContactLink() {
  const email = contactEmail();
  return (
    <a
      href={`mailto:${email}`}
      className="font-medium break-all text-blue-700 underline underline-offset-4 dark:text-blue-400"
    >
      {email}
    </a>
  );
}
