import { describe, expect, it } from "vitest"
import { shrinkImage } from "./shrink-image"

const file = (type: string, size: number) => new File([new Uint8Array(size)], "a", { type })

describe("shrinkImage", () => {
  it("leaves small files and vector images untouched", async () => {
    const small = file("image/jpeg", 10)
    const svg = file("image/svg+xml", 2 * 1024 * 1024)
    expect(await shrinkImage(small)).toBe(small)
    expect(await shrinkImage(svg)).toBe(svg)
  })

  it("keeps the original when the image can't be decoded", async () => {
    const big = file("image/png", 2 * 1024 * 1024)
    expect(await shrinkImage(big)).toBe(big)
  })
})
