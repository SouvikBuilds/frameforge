import type { Look } from '../../types/project'

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`
// Works on display values, in the order of the sliders.
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D picture;
uniform float brightness, contrast, saturation, warmth, fade, vignette;
void main() {
  vec4 source = texture(picture, uv);
  vec3 c = source.rgb * exp2(brightness);
  c = (c - 0.5) * (1.0 + contrast) + 0.5;
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.0 + saturation);
  c *= vec3(1.0 + 0.2 * warmth, 1.0, 1.0 - 0.2 * warmth);
  c = clamp(c, 0.0, 1.0) * (1.0 - 0.25 * fade) + 0.15 * fade;
  c *= 1.0 - vignette * smoothstep(0.4, 1.0, length(uv - 0.5) * 1.41421356);
  color = vec4(c, source.a);
}`
const names = ['brightness', 'contrast', 'saturation', 'warmth', 'fade', 'vignette'] as const
type Grader = {
  gl: WebGL2RenderingContext
  canvas: OffscreenCanvas
  uniforms: Record<(typeof names)[number], WebGLUniformLocation | null>
}
let grader: Grader | null = null
function create(): Grader {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, depth: false, antialias: false })
  if (!gl) throw Error('Color adjustments need WebGL 2, which is unavailable in this browser.')
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error('Color adjustments could not start. ' + (gl.getProgramInfoLog(program) ?? ''))
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  const uniforms = Object.fromEntries(
    names.map((name) => [name, gl.getUniformLocation(program, name)]),
  ) as Grader['uniforms']
  return { gl, canvas, uniforms }
}
export const isPlain = (look: Look) => names.every((name) => look[name] === 0)
/** Returns the adjusted picture on a shared surface. Draw it before the next call. */
export function grade(image: TexImageSource, width: number, height: number, look: Look) {
  // A lost context cannot be used again.
  if (!grader || grader.gl.isContextLost()) grader = create()
  const { gl, canvas, uniforms } = grader
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
    gl.viewport(0, 0, width, height)
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  for (const name of names) gl.uniform1f(uniforms[name], look[name])
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  if (gl.isContextLost()) throw Error('The graphics processor was reset. Try again.')
  return canvas
}
