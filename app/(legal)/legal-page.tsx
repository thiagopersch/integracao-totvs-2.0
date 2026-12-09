import { notFound } from "next/navigation"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { resolveLegalText } from "@/lib/legal"
import { listPublicLegalTexts } from "@/queries/legal-documents"

const longDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" })

/** One public legal text, from the database. Raw HTML in the Markdown is not rendered. */
export async function LegalPage({ slug }: { slug: string }) {
  const texts = await listPublicLegalTexts()
  const text = resolveLegalText(slug, texts.find((t) => t.slug === slug) ?? null)
  if (!text) notFound()
  return (
    <>
      <title>{`${text.title} — PerschTech`}</title>
      <h1>{text.title}</h1>
      <p>Última atualização: {longDate.format(new Date(text.updatedAt))}.</p>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text.content}</ReactMarkdown>
    </>
  )
}
