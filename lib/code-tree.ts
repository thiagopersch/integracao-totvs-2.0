/**
 * Groups items by the common start of their dotted codes (RB › RB.FV › RB.FV.003 › RB.FV.003.0001),
 * flattened in display order. An item whose code is the prefix of others is itself the group row; a
 * prefix with no item of its own gets a "virtual" row when it holds two or more branches.
 */
export interface CodeTreeItem {
  value: string
  label: string
  code: string
}

export interface CodeTreeRow {
  value: string
  label: string
  depth: number
  virtual: boolean
  /** Real values selected by ticking this row: its own plus every descendant's. */
  leaves: string[]
  /** Values of the rows above this one, outermost first. */
  parents: string[]
}

interface Node {
  prefix: string
  items: CodeTreeItem[]
  children: Map<string, Node>
}

const compare = new Intl.Collator("pt-BR", { numeric: true }).compare

const leavesOf = (node: Node): string[] => [...node.items.map((i) => i.value), ...[...node.children.values()].flatMap(leavesOf)]

export function buildCodeTree(items: CodeTreeItem[]): CodeTreeRow[] {
  const root: Node = { prefix: "", items: [], children: new Map() }
  for (const item of items) {
    let node = root
    for (const part of item.code.split(".").filter(Boolean)) {
      let child = node.children.get(part)
      if (!child) node.children.set(part, (child = { prefix: node.prefix ? `${node.prefix}.${part}` : part, items: [], children: new Map() }))
      node = child
    }
    node.items.push(item)
  }

  const rows: CodeTreeRow[] = []
  const leafRow = (item: CodeTreeItem, parents: string[]): CodeTreeRow => ({ value: item.value, label: item.label, depth: parents.length, virtual: false, leaves: [item.value], parents })

  function visit(node: Node, parents: string[]) {
    const children = [...node.children.entries()].sort(([a], [b]) => compare(a, b)).map(([, child]) => child)
    let below = parents
    const [first, ...others] = node.items
    if (first && children.length > 0) {
      rows.push({ ...leafRow(first, parents), leaves: leavesOf(node) })
      below = [...parents, first.value]
      // Same code under another coligada/sistema: listed inside the group.
      others.forEach((item) => rows.push(leafRow(item, below)))
    } else if (first) {
      node.items.forEach((item) => rows.push(leafRow(item, parents)))
    } else if (children.length > 1) {
      const value = `__group__:${node.prefix}`
      rows.push({ value, label: node.prefix, depth: parents.length, virtual: true, leaves: leavesOf(node), parents })
      below = [...parents, value]
    }
    children.forEach((child) => visit(child, below))
  }

  root.items.forEach((item) => rows.push(leafRow(item, [])))
  ;[...root.children.entries()].sort(([a], [b]) => compare(a, b)).forEach(([, child]) => visit(child, []))
  return rows
}
