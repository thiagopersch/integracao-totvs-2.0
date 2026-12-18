import { CrmContactView } from "@/components/rubeus-crm/crm-contact-view"

export default async function CrmContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string; id: string }>
  searchParams: Promise<{ channel?: string }>
}) {
  const [{ clientId, id }, { channel }] = await Promise.all([params, searchParams])
  return (
    <div className="p-4 md:p-6">
      <CrmContactView clientId={clientId} contactId={id} channelId={channel ?? null} />
    </div>
  )
}
