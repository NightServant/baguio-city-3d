// The 3D runtime, imported once after the map's first idle (ModelLayer loadKit). Named exports, not the whole three
// namespace, so the bundler drops the parts of three the layer never uses (contract C6: 3D runtime <= 180 KiB gzip;
// the namespace import measured about 205 KiB, M7 2026-10-06).
export {
  ACESFilmicToneMapping, AdditiveBlending, BatchedMesh, Box3, BufferAttribute, BufferGeometry, Camera, CanvasTexture, ClampToEdgeWrapping, Color, CustomBlending, DataArrayTexture, DepthTexture, DirectionalLight,
  DoubleSide, FloatType, FrontSide, Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, NearestFilter, NoBlending, OneFactor, Quaternion, RedFormat, RepeatWrapping, RGFormat, Scene, ShaderChunk, ShaderMaterial, SRGBColorSpace,
  Texture, Vector3, WebGLRenderer, WebGLRenderTarget, ZeroFactor,
} from "three";
export { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
