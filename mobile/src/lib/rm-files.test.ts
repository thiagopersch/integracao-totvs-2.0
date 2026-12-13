import assert from "node:assert/strict"
import { test } from "node:test"

import { parseRmFile } from "./rm-files.ts"

const csv = (text: string) => new TextEncoder().encode("﻿" + text)

test("dictionary: keeps accents, skips incomplete rows and lets the last duplicate win", () => {
  const data = csv("TABELA,COLUNA,DESCRIÇÃO\nppessoa,#,Pessoas\nPPESSOA,NOME,Antigo\nPPESSOA,NOME,Nome do aluno é\n,X,sem tabela\n")
  assert.deepEqual(parseRmFile("dictionary", data), {
    rows: [
      { table: "PPESSOA", column: "#", description: "Pessoas" },
      { table: "PPESSOA", column: "NOME", description: "Nome do aluno é" },
    ],
    read: 4,
    skipped: 1,
  })
})

test("table links: normalizes field lists and skips lists that don't pair up", () => {
  const data = csv('MASTERTABLE,CHILDTABLE,MASTERFIELD,CHILDFIELD\nPFUNC,PPESSOA,"codcoligada, chapa","CODCOLIGADA,CHAPA"\nA,B,"X,Y",X\n')
  assert.deepEqual(parseRmFile("table-links", data), {
    rows: [{ masterTable: "PFUNC", childTable: "PPESSOA", masterField: "CODCOLIGADA,CHAPA", childField: "CODCOLIGADA,CHAPA" }],
    read: 2,
    skipped: 1,
  })
})
