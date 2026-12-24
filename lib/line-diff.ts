export type DiffRow = {
  type: "same" | "changed" | "added" | "removed"
  left?: { line: number; text: string }
  right?: { line: number; text: string }
}

/** Above this product of line counts the table would not fit in memory; see `lineDiff`. */
const MAX_CELLS = 4_000_000

/** Side-by-side line diff (longest common subsequence). Returns null when the texts are too large. */
export function lineDiff(before: string, after: string): DiffRow[] | null {
  const a = before.replace(/\r\n/g, "\n").split("\n")
  const b = after.replace(/\r\n/g, "\n").split("\n")
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++

  const n = a.length - start - end
  const m = b.length - start - end
  if (n * m > MAX_CELLS) return null
  // lcs[i][j] = common lines of the two middles from i and j on.
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[start + i] === b[start + j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }

  const rows: DiffRow[] = []
  const same = (i: number, j: number) => rows.push({ type: "same", left: { line: i + 1, text: a[i] }, right: { line: j + 1, text: b[j] } })
  let removed: number[] = []
  let added: number[] = []
  // A run of removals next to a run of additions reads as changed lines.
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) {
      const i = removed[k]
      const j = added[k]
      rows.push({
        type: i === undefined ? "added" : j === undefined ? "removed" : "changed",
        ...(i === undefined ? {} : { left: { line: i + 1, text: a[i] } }),
        ...(j === undefined ? {} : { right: { line: j + 1, text: b[j] } }),
      })
    }
    removed = []
    added = []
  }

  for (let i = 0; i < start; i++) same(i, i)
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) {
      flush()
      same(start + i++, start + j++)
    } else if (j >= m || (i < n && lcs[i + 1][j] >= lcs[i][j + 1])) removed.push(start + i++)
    else added.push(start + j++)
  }
  flush()
  for (let k = end; k > 0; k--) same(a.length - k, b.length - k)
  return rows
}
