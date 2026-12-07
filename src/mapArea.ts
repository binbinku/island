export const span = 7500

function dryFraction(first: number, second: number, third: number): number {
  if (first <= 0 && second <= 0 && third <= 0) return 0
  if (first > 0 && second > 0 && third > 0) return 1
  const low = Math.min(first, second, third), high = Math.max(first, second, third)
  const middle = first + second + third - low - high
  return middle <= 0
    ? (high / (high - low)) * (high / (high - middle))
    : 1 - (low / (low - high)) * (low / (low - middle))
}

export function landArea(heights: Float32Array, cells: number, step: number, seaLevel: number) {
  const stride = cells + 1
  let count = 0
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const start = row * stride + col
      const west = heights[start + stride] - seaLevel, east = heights[start + 1] - seaLevel
      count += dryFraction(heights[start] - seaLevel, west, east)
        + dryFraction(heights[start + stride + 1] - seaLevel, west, east)
    }
  }
  return count * step * step / 2
}

