import { redirect } from "next/navigation"

export default function DeletionLogsPage() {
  redirect("/admin/settings?tab=audit&source=DELETION")
}
