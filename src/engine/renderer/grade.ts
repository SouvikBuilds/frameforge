import type { Look, VideoEffect } from '../../types/project'
import { tableOf, type Table } from './resources'

const effectCodes: Record<VideoEffect['kind'], number> = {
  pixelate: 1,
  'split-rgb': 2,
  grain: 3,
  mirror: 4,
  'soft-focus': 5,
}
const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`
// Works on display values, in the order of the sliders.
const fragment = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 color;
uniform sampler2D picture;
uniform sampler3D lut;
uniform float lutSize, lutAmount;
uniform float brightness, contrast, saturation, warmth, fade, vignette;
uniform int effect;
uniform float strength;
// Scale spatial offsets with the picture, including when the preview uses a light copy.
vec4 samplePicture() {
  vec2 size = vec2(textureSize(picture, 0));
  vec2 unit = min(size.x, size.y) / size;
  if (effect == 1) {
    vec2 cell = unit * (0.003 + 0.08 * strength);
    return texture(picture, (floor(uv / cell) + 0.5) * cell);
  }
  vec4 base = texture(picture, uv);
  if (effect == 2) {
    vec2 offset = vec2(0.04 * strength * unit.x, 0.0);
    base.r = texture(picture, uv - offset).r;
    base.b = texture(picture, uv + offset).b;
  } else if (effect == 3) {
    vec2 pos = floor(uv / unit * 720.0);
    float grain = fract(52.982 * fract(dot(pos, vec2(0.06711, 0.00584)))) - 0.5;
    base.rgb += vec3(grain * strength * 0.42);
  } else if (effect == 4) {
    base = mix(base, texture(picture, vec2(0.5 - abs(uv.x - 0.5), uv.y)), strength);
  } else if (effect == 5) {
    vec3 sum = base.rgb * 4.0;
    vec2 d = unit * strength * 0.012;
    for (int i = 0; i < 16; i++) {
      float angle = 2.4 * float(i);
      vec2 delta = vec2(cos(angle), sin(angle)) * sqrt(float(i+1) / 16.0);
      sum += texture(picture, uv + d * delta).rgb;
    }
    base.rgb = sum / 20.0;
  }
  return base;
}
void main() {
  vec4 source = samplePicture();
  vec3 c = source.rgb * exp2(brightness);
  c = (c - 0.5) * (1.0 + contrast) + 0.5;
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.0 + saturation);
  c *= vec3(1.0 + 0.2 * warmth, 1.0, 1.0 - 0.2 * warmth);
  c = clamp(c, 0.0, 1.0);
  if (lutAmount > 0.0) c = mix(c, texture(lut, (c * (lutSize - 1.0) + 0.5) / lutSize).rgb, lutAmount);
  c = c * (1.0 - 0.25 * fade) + 0.15 * fade;
  c *= 1.0 - vignette * smoothstep(0.4, 1.0, length(uv - 0.5) * 1.41421356);
  color = vec4(c, source.a);
}`
const names = ['brightness', 'contrast', 'saturation', 'warmth', 'fade', 'vignette'] as const
type Grader = {
  gl: WebGL2RenderingContext
  canvas: OffscreenCanvas
  uniforms: Record<
    (typeof names)[number] | 'lutSize' | 'lutAmount' | 'effect' | 'strength',
    WebGLUniformLocation | null
  >
  table: Table | null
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
  gl.uniform1i(gl.getUniformLocation(program, 'lut'), 1)
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_3D, gl.createTexture())
  for (const [key, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE],
  ] as const)
    gl.texParameteri(gl.TEXTURE_3D, key, value)
  gl.activeTexture(gl.TEXTURE0)
  const uniforms = Object.fromEntries(
    [...names, 'lutSize', 'lutAmount', 'effect', 'strength'].map((name) => [
      name,
      gl.getUniformLocation(program, name),
    ]),
  ) as Grader['uniforms']
  return { gl, canvas, uniforms, table: null }
}
export const isPlain = (look: Look) => !look.lut && names.every((name) => look[name] === 0)
/** Returns the adjusted picture on a shared surface. Draw it before the next call. */
export function grade(
  image: TexImageSource,
  width: number,
  height: number,
  look: Look,
  effect: VideoEffect | null = null,
) {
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
  gl.uniform1i(uniforms.effect, effect?.strength ? effectCodes[effect.kind] : 0)
  gl.uniform1f(uniforms.strength, effect?.strength ?? 0)
  const table = look.lut ? tableOf(look.lut) : undefined
  if (look.lut && !table) throw Error('A color table is missing. Relink it in the media library.')
  if (table && grader.table !== table) {
    gl.activeTexture(gl.TEXTURE1)
    // The picture is flipped on upload. The table must not be.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    const { size, data } = table
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, size, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.activeTexture(gl.TEXTURE0)
    grader.table = table
  }
  gl.uniform1f(uniforms.lutSize, table?.size ?? 2)
  gl.uniform1f(uniforms.lutAmount, table ? look.lutAmount : 0)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  if (gl.isContextLost()) throw Error('The graphics processor was reset. Try again.')
  return canvas
}
