/** Pieces shared by the TPI and TPC screens. The form (password included) lives only in memory. */
import { CodeField } from "@/components/code-field"
import { Banner, SwitchRow, TextField } from "@/components/ui"
import { Collapsible } from "@/modules/tbc/results"

export type Access = {
  portalLink: string
  login: string
  senha: string
  tipoIdentificacao: string
  codcoligada: string
  codfilial: string
  idps: string
  useSsl: boolean
}

export const initialAccess: Access = {
  portalLink: "",
  login: "",
  senha: "",
  tipoIdentificacao: "0",
  codcoligada: "1",
  codfilial: "1",
  idps: "",
  useSsl: true,
}

export const LINK_PLACEHOLDER = "https://meuportal.exemplo.edu.br/FrameHTML"

export function AccessFields<T extends Access>({ form, onChange }: { form: T; onChange: (patch: Partial<Access>) => void }) {
  return (
    <>
      <TextField label="Link do portal do aluno" value={form.portalLink} placeholder={LINK_PLACEHOLDER} keyboardType="url" autoCapitalize="none" autoCorrect={false} onChangeText={(portalLink) => onChange({ portalLink })} />
      <TextField label="Login" value={form.login} placeholder="CPF ou matrícula" autoCapitalize="none" autoCorrect={false} autoComplete="off" onChangeText={(login) => onChange({ login })} />
      <TextField label="Senha" value={form.senha} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" textContentType="oneTimeCode" onChangeText={(senha) => onChange({ senha })} />
      <TextField label="Código Coligada" value={form.codcoligada} keyboardType="number-pad" onChangeText={(codcoligada) => onChange({ codcoligada })} />
      <TextField label="Código Filial" value={form.codfilial} keyboardType="number-pad" onChangeText={(codfilial) => onChange({ codfilial })} />
      <TextField label="IDPS" value={form.idps} keyboardType="number-pad" onChangeText={(idps) => onChange({ idps })} />
      <SwitchRow label="Validar certificado SSL" value={form.useSsl} onChange={(useSsl) => onChange({ useSsl })} />
      {/^\s*http:\/\//i.test(form.portalLink) ? (
        <Banner tone="warning" message="Link sem HTTPS: a senha trafega sem criptografia." />
      ) : !form.useSsl ? (
        <Banner tone="warning" message="Certificado não será validado: use só em portais de teste." />
      ) : null}
    </>
  )
}

export function JsonBlock({ title, value, open }: { title: string; value: unknown; open?: boolean }) {
  return (
    <Collapsible title={title} defaultOpen={open}>
      {() => <CodeField readOnly language="json" value={typeof value === "string" ? value : JSON.stringify(value, null, 2)} />}
    </Collapsible>
  )
}
