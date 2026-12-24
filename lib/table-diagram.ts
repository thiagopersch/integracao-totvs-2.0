type Link = { masterTable: string; childTable: string; masterField: string; childField: string }

const GAP_X = 380
const GAP_Y = 80

/** One table in the middle, the tables it depends on to the left and the ones depending on it to the right. */
export function tableDiagram(table: string, links: Link[]) {
  const masters = [...new Set(links.filter((l) => l.childTable === table && l.masterTable !== table).map((l) => l.masterTable))]
  const children = [...new Set(links.filter((l) => l.masterTable === table && l.childTable !== table && !masters.includes(l.childTable)).map((l) => l.childTable))]
  const column = (names: string[], x: number) =>
    names.map((id, index) => ({ id, data: { label: id }, position: { x, y: (index - (names.length - 1) / 2) * GAP_Y }, sourcePosition: "right", targetPosition: "left" }))
  const edges = links
    .filter((l) => l.masterTable !== l.childTable)
    .map((l) => ({
      id: `${l.masterTable}.${l.masterField}>${l.childTable}.${l.childField}`,
      source: l.masterTable,
      target: l.childTable,
      label: l.masterField === l.childField ? l.childField : `${l.masterField} = ${l.childField}`,
    }))
  return { nodes: [...column([table], 0), ...column(masters, -GAP_X), ...column(children, GAP_X)], edges }
}
