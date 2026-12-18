import { redirect } from "next/navigation"

/** Moved to Administração › Gerais › Rubeus; the route stays so old links and notifications keep working. */
export default function RubeusRoutinePage() {
  redirect("/admin/settings?tab=rubeus&section=routine")
}
