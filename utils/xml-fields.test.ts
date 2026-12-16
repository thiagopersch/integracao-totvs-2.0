import { describe, expect, it } from "vitest"
import { getProcessPrimaryKey, listXmlLeafGroups, setXmlLeafValue } from "./xml-fields"

const PROCESS_XML = `<EduMatricPSData xmlns:i="http://www.w3.org/2001/XMLSchema-instance">
  <CodColigada>1</CodColigada>
  <IdPS i:nil="true" />
  <Context>
    <_params>
      <KeyValueOfanyTypeanyType>
        <Key>$CODCOLIGADA</Key>
        <Value i:type="d2p1:int" xmlns:d2p1="http://www.w3.org/2001/XMLSchema">1</Value>
      </KeyValueOfanyTypeanyType>
      <KeyValueOfanyTypeanyType>
        <Key>$CODUSUARIO</Key>
        <Value>mestre</Value>
      </KeyValueOfanyTypeanyType>
    </_params>
  </Context>
</EduMatricPSData>`

describe("listXmlLeafGroups", () => {
  it("groups leaves by parent element in document order", () => {
    const groups = listXmlLeafGroups(PROCESS_XML)
    expect(groups.map((g) => g.name)).toEqual(["EduMatricPSData", "_params"])
    expect(groups[0].fields.map((f) => [f.label, f.value])).toEqual([
      ["CodColigada", "1"],
      ["IdPS", ""],
    ])
  })

  it("labels KeyValue pairs by their Key and edits their Value", () => {
    const params = listXmlLeafGroups(PROCESS_XML)[1]
    expect(params.fields.map((f) => [f.label, f.value])).toEqual([
      ["$CODCOLIGADA", "1"],
      ["$CODUSUARIO", "mestre"],
    ])
  })

  it("returns nothing for invalid XML", () => {
    expect(listXmlLeafGroups("<a><b></a>")).toEqual([])
  })
})

describe("leaf types", () => {
  it("reads i:type, else infers from the sample value", () => {
    const [root, params] = listXmlLeafGroups(PROCESS_XML)
    expect(root.fields.map((f) => f.type)).toEqual(["int", "string"])
    expect(params.fields.map((f) => f.type)).toEqual(["int", "string"])
  })
})

describe("setXmlLeafValue", () => {
  it("writes a value back and keeps the rest of the document", () => {
    const field = listXmlLeafGroups(PROCESS_XML)[1].fields[1]
    const next = setXmlLeafValue(PROCESS_XML, field.path, "joao & cia")
    const params = listXmlLeafGroups(next)[1]
    expect(params.fields.map((f) => f.value)).toEqual(["1", "joao & cia"])
    expect(next).toContain("joao &amp; cia")
    expect(next).toContain("<CodColigada>1</CodColigada>")
  })

  it("drops the nil attribute once a value is filled", () => {
    const field = listXmlLeafGroups(PROCESS_XML)[0].fields[1]
    const next = setXmlLeafValue(PROCESS_XML, field.path, "42")
    expect(next).toContain("<IdPS>42</IdPS>")
    expect(next).not.toContain('i:nil="true"')
  })
})

describe("getProcessPrimaryKey", () => {
  const XML = `<P xmlns:i="http://www.w3.org/2001/XMLSchema-instance" xmlns:d="http://schemas.microsoft.com/2003/10/Serialization/Arrays">
  <PrimaryKeyList><d:ArrayOfanyType><d:anyType i:type="d:short">1</d:anyType><d:anyType>007</d:anyType></d:ArrayOfanyType></PrimaryKeyList>
  <PrimaryKeyNames><d:string>CODCOLIGADA</d:string><d:string>RA</d:string></PrimaryKeyNames>
  <PrimaryKeyTableName>SALUNO</PrimaryKeyTableName>
</P>`

  it("pairs names with values and writes back through the path", () => {
    const key = getProcessPrimaryKey(XML)
    expect(key?.tableName).toBe("SALUNO")
    expect(key?.fields.map((f) => [f.name, f.value])).toEqual([
      ["CODCOLIGADA", "1"],
      ["RA", "007"],
    ])
    const next = setXmlLeafValue(XML, key!.fields[1].path!, "123")
    expect(getProcessPrimaryKey(next)?.fields[1].value).toBe("123")
  })

  it("keeps the names when there are no values, and is null without names", () => {
    const noValues = "<P><PrimaryKeyList /><PrimaryKeyNames><string>ID</string></PrimaryKeyNames></P>"
    expect(getProcessPrimaryKey(noValues)?.fields).toEqual([{ name: "ID", value: "", path: null }])
    expect(getProcessPrimaryKey(PROCESS_XML)).toBeNull()
  })
})
