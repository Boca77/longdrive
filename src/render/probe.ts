/**
 * What the car sees all round it. Its paint, chrome and glass used to mirror a sky over an invented street; here
 * the real one is drawn from where the car stands into the six sides of a small cube, one side in each frame.
 */
import {
  CubeCamera,
  type CubeTexture,
  HalfFloatType,
  LinearMipmapLinearFilter,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  ShaderChunk,
  type Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
} from 'three';

/** Further off than this only the sky is mirrored, in metres. */
const FAR = 220;

export const SEEN = {
  uSeenBefore: { value: null as CubeTexture | null },
  uSeenNow: { value: null as CubeTexture | null },
  /** How far the one has given way to the other, and whether there is anything to see at all. */
  uSeenBlend: { value: 0 },
  uSeenOn: { value: 0 },
  uSeenSteps: { value: 6 },
};

const GLSL = /* glsl */ `
uniform samplerCube uSeenBefore;
uniform samplerCube uSeenNow;
uniform float uSeenBlend;
uniform float uSeenOn;
uniform float uSeenSteps;
vec3 surroundings(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
  if (uSeenOn < 0.5) return getIBLRadiance(viewDir, normal, roughness);
  vec3 way = normalize(mix(reflect(-viewDir, normal), normal, pow4(roughness)));
  way = transformDirectionByInverseViewMatrix(way, viewMatrix);
  // Rough things mirror a blurred world, and that is what the smaller copies of the picture hold.
  float blur = clamp(uSeenSteps + 0.4 + 2.0 * log2(max(roughness, 0.03)), 0.0, uSeenSteps - 1.0);
  vec3 seen = mix(textureLod(uSeenBefore, way, blur).rgb, textureLod(uSeenNow, way, blur).rgb, uSeenBlend);
  return min(seen, vec3(12.0));
}
`;

/** Lets a shiny material mirror what is round the car. To be called on its shader before it is compiled. */
export function mirrorSurroundings(shader: Parameters<Material['onBeforeCompile']>[0]): void {
  Object.assign(shader.uniforms, SEEN);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>\n${GLSL}`)
    .replace('#include <lights_fragment_maps>', MIRRORED);
}

/** What is mirrored is on the shine only: light from all round comes from the sky and the ground as on anything else. */
const MIRRORED = ShaderChunk.lights_fragment_maps
  .replace('irradiance += getIBLIrradiance( geometryNormal );', '')
  .replaceAll('getIBLRadiance(', 'surroundings(');

export class Probe {
  /** Two that are shown, one giving way to the other, and one that is being drawn. */
  private targets: WebGLCubeRenderTarget[] = [];
  private camera: CubeCamera | null = null;
  private size = 0;
  private side = 0;
  /** How many whole pictures there have been. */
  private made = 0;

  /** `size` is the number of dots along each side of the cube; none, and the car mirrors the invented street. */
  set(size: number): void {
    if (size === this.size) return;
    this.dispose();
    this.size = size;
    if (!size) return;
    this.targets = [0, 1, 2].map(
      () =>
        new WebGLCubeRenderTarget(size, {
          type: HalfFloatType,
          generateMipmaps: true,
          minFilter: LinearMipmapLinearFilter,
        }),
    );
    this.camera = new CubeCamera(0.4, FAR, this.targets[0]!);
    SEEN.uSeenSteps.value = Math.log2(size);
  }

  /**
   * Draws the next side, or all of them `sudden`ly, as after a jump to somewhere else. `hidden` is what must not be
   * in the picture: the car itself, and small things that would only cost time.
   */
  update(
    renderer: WebGLRenderer,
    scene: Scene,
    at: Vector3,
    hidden: readonly (Object3D | null | undefined)[],
    sudden = false,
  ): void {
    const { camera } = this;
    if (!camera) return;
    if (camera.coordinateSystem !== renderer.coordinateSystem) {
      camera.coordinateSystem = renderer.coordinateSystem;
      camera.updateCoordinateSystem();
    }
    const shown = hidden.filter((o): o is Object3D => !!o?.visible);
    for (const o of shown) o.visible = false;
    const before = renderer.getRenderTarget();
    // The shadows of this frame are still there, and good enough.
    const { autoUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = false;
    for (let n = sudden || this.made < 2 ? 6 : 1; n > 0; n--) this.draw(renderer, scene, camera, at);
    renderer.shadowMap.autoUpdate = autoUpdate;
    renderer.setRenderTarget(before);
    for (const o of shown) o.visible = true;
    if (sudden) SEEN.uSeenBlend.value = 1;
  }

  private draw(renderer: WebGLRenderer, scene: Scene, camera: CubeCamera, at: Vector3): void {
    // All six from one place, or they would not meet at the edges.
    if (this.side === 0) {
      camera.position.copy(at);
      camera.updateMatrixWorld();
    }
    const target = this.targets[2]!;
    target.texture.generateMipmaps = true;
    if (this.side === 0) renderer.initRenderTarget(target);
    target.texture.generateMipmaps = this.side === 5;
    renderer.setRenderTarget(target, this.side);
    renderer.render(scene, camera.children[this.side] as PerspectiveCamera);
    this.side = (this.side + 1) % 6;
    if (this.side === 0) {
      const [old, now, fresh] = this.targets as [
        WebGLCubeRenderTarget,
        WebGLCubeRenderTarget,
        WebGLCubeRenderTarget,
      ];
      this.targets = [now, fresh, old];
      this.made++;
      SEEN.uSeenBefore.value = (this.made > 1 ? now : fresh).texture;
      SEEN.uSeenNow.value = fresh.texture;
      SEEN.uSeenOn.value = 1;
    }
    SEEN.uSeenBlend.value = (this.side + 1) / 6;
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
    this.targets = [];
    this.camera = null;
    this.size = this.side = this.made = 0;
    SEEN.uSeenOn.value = 0;
    SEEN.uSeenBefore.value = SEEN.uSeenNow.value = null;
  }
}
