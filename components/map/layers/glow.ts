// The soft glow round the lights after dark, full quality only. What shines has marked itself in the picture's alpha
// (finish.ts), so a white wall under the moon, a place name or the ground never glows. Raw WebGL2: three's own composer
// and bloom would cost several times the bytes (contract C6).
const VERTEX = `#version 300 es
out vec2 at;
void main() { at = vec2(gl_VertexID == 1 ? 2 : 0, gl_VertexID == 2 ? 2 : 0); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D from;
uniform sampler2D wide;
uniform vec2 along; // a blur's step; zero: pick out the lights; x below zero: put the two halos over the picture
in vec2 at;
out vec4 to;
void main() {
  vec4 c = texture(from, at);
  if (along.x < 0.0) c = c * 0.45 + texture(wide, at) * 0.6; // the tight halo and the wide one: ESTIMATES tuned by eye
  else if (along.y == along.x) c.rgb *= clamp((1.0 - c.a) * 2.0, 0.0, 1.0);
  else c = c * 0.227 + (texture(from, at + along * 1.385) + texture(from, at - along * 1.385)) * 0.3162
    + (texture(from, at + along * 3.231) + texture(from, at - along * 3.231)) * 0.0703;
  to = vec4(c.rgb, 1.0);
}`;

interface Picture { texture: WebGLTexture; into: WebGLFramebuffer; w: number; h: number }

export function createGlow(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!, points = gl.createVertexArray();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(program);
  const along = gl.getUniformLocation(program, "along"), wide = gl.getUniformLocation(program, "wide");
  let pictures: Picture[] = [], size = "";

  const free = () => {
    for (const p of pictures) {
      gl.deleteTexture(p.texture);
      gl.deleteFramebuffer(p.into);
    }
    pictures = [];
  };
  function resize(w: number, h: number) {
    if (size === `${w}x${h}`) return;
    size = `${w}x${h}`;
    free();
    pictures = [1, 2, 4, 4, 8, 8].map((n) => { // the frame itself, its lights at half size, two at a quarter, two at an eighth
      const p = { texture: gl.createTexture()!, into: gl.createFramebuffer()!, w: Math.ceil(w / n), h: Math.ceil(h / n) };
      gl.bindTexture(gl.TEXTURE_2D, p.texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, p.w, p.h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, p.into);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.texture, 0);
      return p;
    });
  }

  return {
    /** Before the models are drawn: nothing is marked. */
    clear() {
      gl.colorMask(false, false, false, true);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.colorMask(true, true, true, true);
    },
    /** After: the lights' glow over the picture, `width` by `height` pixels. Leaves the GL state changed. */
    run(width: number, height: number) {
      gl.bindSampler(0, null);
      gl.bindSampler(1, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      resize(width, height);
      const [frame, lights, a, b, c, d] = pictures;
      gl.activeTexture(gl.TEXTURE1); // `wide` is read only at the end, but a picture of whole numbers left here by the models gets every draw refused
      gl.bindTexture(gl.TEXTURE_2D, frame.texture);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, frame.texture);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
      gl.useProgram(program);
      gl.uniform1i(wide, 1);
      gl.bindVertexArray(points);
      for (const off of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.BLEND, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(off);
      const draw = (from: Picture, to: Picture | null, x: number, y: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to?.into ?? null);
        gl.viewport(0, 0, to?.w ?? width, to?.h ?? height);
        gl.bindTexture(gl.TEXTURE_2D, from.texture);
        gl.uniform2f(along, x, y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      draw(frame, lights, 0, 0);
      draw(lights, a, 1 / a.w, 0);
      draw(a, b, 0, 1 / a.h);
      draw(b, c, 1 / c.w, 0);
      draw(c, d, 0, 1 / c.h);
      draw(d, c, 1 / c.w, 0);
      draw(c, d, 0, 1 / c.h);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); // lights over lights never burn out
      gl.colorMask(true, true, true, false);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, d.texture);
      gl.activeTexture(gl.TEXTURE0);
      draw(b, null, -1, 0);
      this.clear();
    },
    dispose() {
      free();
      size = "";
      gl.deleteProgram(program);
      gl.deleteVertexArray(points);
    },
  };
}
