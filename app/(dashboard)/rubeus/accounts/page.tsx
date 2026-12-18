import { redirect } from "next/navigation"

/** Moved to Administração › Gerais › Rubeus; the route stays so old links keep working. */
export default function RubeusAccountsPage() {
  redirect("/admin/settings?tab=rubeus&section=accounts")
}
