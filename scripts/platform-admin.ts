/**
 * The general administrator of the app is one account (lib/platform-admin-email.ts), in every
 * environment. This marks it, and with --create also creates it when it doesn't exist yet:
 *   npx tsx scripts/platform-admin.ts
 *   npx tsx scripts/platform-admin.ts --create
 */
import "dotenv/config"
import { randomBytes } from "node:crypto"
import bcrypt from "bcryptjs"
import { prisma } from "../lib/prisma"
import { createOrganizationRoles } from "../lib/organization-setup"
import { PLATFORM_ADMIN_EMAIL } from "../lib/platform-admin-email"

async function main() {
  const email = { equals: PLATFORM_ADMIN_EMAIL, mode: "insensitive" as const }
  let account = await prisma.user.findFirst({ where: { email, deletedAt: null }, select: { id: true } })

  if (!account) {
    if (!process.argv.includes("--create")) throw new Error(`Não há conta ${PLATFORM_ADMIN_EMAIL}. Rode com --create.`)
    const organization = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } })
    if (!organization) throw new Error("Não há organização. Rode as migrações primeiro.")
    await createOrganizationRoles(prisma as unknown as Parameters<typeof createOrganizationRoles>[0], organization.id)
    const role = await prisma.role.findFirstOrThrow({ where: { organizationId: organization.id, isSystem: true, name: "admin" } })
    // Printed once, to whoever runs the script; it has to be changed at the first login.
    const password = `Rm#${randomBytes(9).toString("base64url")}9a`
    account = await prisma.user.create({
      data: {
        organizationId: organization.id,
        name: "Administrador geral",
        email: PLATFORM_ADMIN_EMAIL,
        password: await bcrypt.hash(password, 12),
        role: "ADMIN",
        changePassword: true,
        userRoles: { create: { roleId: role.id } },
      },
      select: { id: true },
    })
    console.log(`Conta criada. Senha provisória: ${password}`)
  }

  await prisma.user.update({ where: { id: account.id }, data: { isPlatformAdmin: true } })
  console.log(`${PLATFORM_ADMIN_EMAIL}: administrador geral ATIVADO`)
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
