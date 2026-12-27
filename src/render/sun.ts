import { SunLight } from 'three/addons/lights/SunLight.js';
import { LIGHT } from './light';
import { ShaderChunk } from 'three';

/**
 * Shadows fade out at the edge, as the sun is not a point. The library looks at five places round each spot;
 * more of them make a wide edge smooth.
 */
const TAPS = 12;
{
  const chunk = ShaderChunk.shadowmap_pars_fragment;
  const at = chunk.indexOf('shadow = (');
  const end = chunk.indexOf(') * 0.2;', at);
  if (at > 0 && end > at)
    ShaderChunk.shadowmap_pars_fragment = `${chunk.slice(0, at)}shadow = 0.0;
				for ( int i = 0; i < ${TAPS}; i ++ )
					shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${TAPS}, phi ) * radius, shadowCoord.z ) );
				shadow /= ${TAPS}.0;${chunk.slice(end + ') * 0.2;'.length)}`;
}

/**
 * The sun. The library always draws shadows in two stretches, near and far; this one can leave the
 * far one out, which saves walking and drawing the scene once more every frame. Its half of the
 * shadow map then stays empty, which reads as sunlight.
 */
export class Sun extends SunLight {
  private near = false;
  /** Whether the shadow pass of the coming frame is to draw only the near stretch. */
  private skipping = false;

  constructor() {
    super(LIGHT.sun, LIGHT.sunIntensity);
    this.position.copy(LIGHT.sunDir);
    this.castShadow = true;
    const { shadow } = this;
    shadow.bias = -0.00012;
    shadow.normalBias = 0.045;
    shadow.radius = 3;
    // The shadow pass asks first in each frame, and draws that many. Materials ask after it, and
    // are always told two, so that their shaders stay the same.
    shadow.getViewportCount = () => {
      if (!this.skipping) return 2;
      this.skipping = false;
      return 1;
    };
  }

  /** Shadows reach `distance` metres, in one stretch or two. */
  setReach(distance: number, cascades: 1 | 2, near: number): void {
    // The near stretch ends at (far + near) / 4 + sqrt(near * far) / 2. Alone, it has to go all the way.
    this.shadow.camera.far = cascades === 2 ? distance : (Math.sqrt(4 * distance) - Math.sqrt(near)) ** 2;
    this.near = cascades === 1;
  }

  /** Call right before drawing a frame. */
  prepare(): void {
    this.skipping = this.near;
  }

  setMapSize(size: number): void {
    const { shadow } = this;
    if (shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
  }
}
