/** Calibrated to the existing speaking.webp artwork (820×1025 reference).
 * This is a 2D image deformation rig, not a 3D mesh or a phoneme grader.
 * Azure IDs are mapped to approximate width/opening poses; no audio analysis.
 */
export const JULIE_SPEAKING_ASSET = '/miss-julie/speaking.webp'
export const RIG_WIDTH = 820
export const RIG_HEIGHT = 1025
export const MOUTH_PATCH = { x: 342, y: 122, width: 112, height: 90 } as const
const CX = 398 - MOUTH_PATCH.x, CY = 166 - MOUTH_PATCH.y
const COS = Math.cos(-22 * Math.PI / 180), SIN = Math.sin(-22 * Math.PI / 180)

export type MouthPose = readonly [width: number, opening: number]
// Azure's 0–21 viseme IDs. Hand-tuned, approximate 2D poses, not locale-specific
// blend shapes. Silence and bilabial closure compress the original lip region.
const POSES: readonly MouthPose[] = [
  [.89,.10], [1.00,1.05], [.93,1.30], [.79,1.13], [1.06,.82], [.87,.65],
  [1.10,.40], [.58,.58], [.65,.90], [.80,1.19], [.75,.82], [1.01,1.05],
  [.94,.90], [.83,.58], [.99,.65], [1.04,.30], [.76,.49], [1.00,.36],
  [.94,.23], [1.02,.34], [.91,.67], [.88,.08],
]
export function mouthPose(id: unknown): MouthPose | null {
  return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < POSES.length ? POSES[id] : null
}

// Inverse piecewise-linear deformation. At the outer support edge the
// original pixel is returned, so the patch cannot leave a rectangular seam.
function axisSource(value: number, scale: number, core: number, outer: number): number {
  const magnitude = Math.abs(value)
  if (magnitude >= outer) return value
  const target = core * scale
  const mapped = magnitude <= target ? magnitude / scale
    : core + (magnitude - target) * (outer - core) / (outer - target)
  return Math.sign(value) * mapped
}
function envelope(distance: number, inner: number, outer: number): number {
  const t = Math.max(0, Math.min(1, (outer - Math.abs(distance)) / (outer - inner)))
  return t * t * (3 - 2 * t)
}

export function sourceMouthPixel(x: number, y: number, pose: MouthPose): readonly [number, number] {
  const dx = x - CX, dy = y - CY
  const u = dx * COS + dy * SIN, v = -dx * SIN + dy * COS
  if (Math.abs(u) >= 45 || Math.abs(v) >= 25) return [x, y]
  const su = u + (axisSource(u, pose[0], 27, 45) - u) * envelope(v, 10, 25)
  const sv = v + (axisSource(v, pose[1], 11, 25) - v) * envelope(u, 28, 45)
  return [CX + su * COS - sv * SIN, CY + su * SIN + sv * COS]
}

/** Render from the immutable original each time, never cumulative distortion. */
export function deformMouthPatch(source: Uint8ClampedArray, pose: MouthPose): Uint8ClampedArray {
  const { width, height } = MOUTH_PATCH
  if (source.length !== width * height * 4) throw new Error('Invalid mouth patch')
  if (!Number.isFinite(pose[0]) || !Number.isFinite(pose[1]) ||
      pose[0] < .5 || pose[0] > 1.2 || pose[1] < .05 || pose[1] > 1.4) throw new Error('Invalid mouth pose')
  const result = new Uint8ClampedArray(source.length)
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const [sx,sy] = sourceMouthPixel(x,y,pose)
    const bx = Math.max(0, Math.min(width-1,sx)), by = Math.max(0, Math.min(height-1,sy))
    const x0=Math.floor(bx), y0=Math.floor(by), x1=Math.min(width-1,x0+1), y1=Math.min(height-1,y0+1)
    const fx=bx-x0, fy=by-y0
    for (let ch=0; ch<4; ch++) {
      const a=source[(y0*width+x0)*4+ch]*(1-fx)+source[(y0*width+x1)*4+ch]*fx
      const b=source[(y1*width+x0)*4+ch]*(1-fx)+source[(y1*width+x1)*4+ch]*fx
      result[(y*width+x)*4+ch]=a*(1-fy)+b*fy
    }
  }
  return result
}
