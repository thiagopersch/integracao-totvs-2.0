import Link from "next/link"
import { LEGAL_DEFAULTS, PINNED_SLUGS, publicLegalPath } from "@/lib/legal"
import { listPublicLegalTexts } from "@/queries/legal-documents"

const PROSE = [
  "space-y-4 text-sm leading-relaxed break-words",
  "[&_h1]:text-2xl [&_h1]:font-bold [&_h2]:pt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:pt-2 [&_h3]:font-semibold",
  "[&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-primary [&_a]:underline",
  "[&_table]:block [&_table]:overflow-x-auto [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_td]:border [&_td]:px-2 [&_td]:py-1",
].join(" ")

/** Public pages (see proxy.ts): the Google consent screen links here. */
export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  const texts = await listPublicLegalTexts()
  const others = texts.filter((text) => !(PINNED_SLUGS as readonly string[]).includes(text.slug))
  const links = [...PINNED_SLUGS.map((slug) => texts.find((t) => t.slug === slug) ?? LEGAL_DEFAULTS[slug]), ...others]

  return (
    <main className="mx-auto w-full max-w-3xl p-4 py-10 md:p-6 md:py-14">
      <article className={PROSE}>{children}</article>
      <nav className="mt-10 flex flex-wrap gap-4 border-t pt-4 text-sm text-muted-foreground">
        {links.map((text) => (
          <Link key={text.slug} href={publicLegalPath(text.slug)}>
            {text.title}
          </Link>
        ))}
        <Link href="/login">Entrar</Link>
      </nav>
    </main>
  )
}
