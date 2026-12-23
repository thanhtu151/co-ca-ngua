let glOk: boolean | null = null

/** Trình duyệt có hỗ trợ WebGL không (kết quả được lưu lại). Không phụ thuộc three.js nên có thể import sớm. */
export function webglAvailable(): boolean {
  if (glOk !== null) return glOk
  try {
    const c = document.createElement('canvas')
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null
    glOk = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    glOk = false
  }
  return glOk
}
