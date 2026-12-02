import type { Metadata } from "next"
import { ShareEntry } from "@/components/share/share-entry"

export const metadata: Metadata = {
  title: "Acesso compartilhado",
  robots: { index: false, follow: false, nocache: true },
}

export default function ShareEntryPage() {
  return <ShareEntry />
}
