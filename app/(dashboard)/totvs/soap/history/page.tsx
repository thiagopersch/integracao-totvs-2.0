import { redirect } from "next/navigation"

export default function SoapHistoryPage() {
  redirect("/admin/settings?tab=audit&source=SOAP")
}
