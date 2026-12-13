/** Contas Rubeus (rubeus-account-table of the web). The saved password never comes to the app. */
import { formatDateTime } from "@/lib/format"

import type { CrudConfig } from "./types"

const text = (value: unknown) => (typeof value === "string" ? value : "")

export const rubeusAccounts: CrudConfig = {
  key: "rubeus-accounts",
  title: "Contas Rubeus",
  singular: "conta Rubeus",
  icon: "key-outline",
  resource: "rubeus_credentials",
  rpc: {
    list: "rubeusAccounts.list",
    create: "rubeusAccounts.create",
    update: "rubeusAccounts.update",
    remove: "rubeusAccounts.delete",
    setStatus: "rubeusAccounts.setStatus",
  },
  paramFilters: ["status"],
  sorts: [
    ["name", "Nome"],
    ["email", "E-mail"],
    ["isActive", "Status"],
    ["lastCheckedAt", "Último teste"],
  ].flatMap(([field, label]) => [
    { id: `${field}:asc`, name: `${label} (crescente)` },
    { id: `${field}:desc`, name: `${label} (decrescente)` },
  ]),
  filters: [
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [
        { id: "active", name: "Ativas" },
        { id: "inactive", name: "Inativas" },
      ],
    },
  ],
  fields: [
    { key: "isActive", label: "Ativa", type: "switch", defaultValue: true },
    { key: "name", label: "Nome", type: "text", required: true },
    { key: "email", label: "E-mail da Rubeus", type: "email", required: true },
    { key: "password", label: "Senha da Rubeus", type: "password", required: true, only: "create" },
    {
      key: "password",
      label: "Nova senha",
      type: "password",
      only: "edit",
      hint: "Deixe em branco para manter.",
    },
  ],
  toValues: (item) => ({ ...item, password: "" }),
  actions: (item, can) =>
    can("rubeus_credentials", "update")
      ? [{ label: "Testar login", rpc: { name: "rubeusAccounts.test", args: [item.id] }, success: () => "Login confirmado" }]
      : [],
  row: {
    title: (item) => text(item.name),
    subtitle: (item) => text(item.email),
    active: (item) => item.isActive === true,
    lines: (item) => [
      item.lastCheckedAt ? `Último teste: ${formatDateTime(text(item.lastCheckedAt))}` : "Nunca testada",
      ...(item.lastError ? [text(item.lastError)] : []),
    ],
    badges: (item) =>
      item.lastCheckedAt
        ? [item.lastError ? { label: "Falhou", color: "#ef4444" } : { label: "OK", color: "#22c55e" }]
        : [],
  },
}
