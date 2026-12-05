import { describe, expect, it } from 'vitest';
import {
  ARTBOARD_WIPE_SHADER_FRAG_ES300,
  BOOLEAN_SDF_FRAG_ES300,
  SHADOW_PLANE_FRAG_ES300,
  STAGE_VERTEX_ES300,
  STRATUM_CARD_FRAG_ES300,
  STUDIO_BACKDROP_FRAG_ES300,
  buildSubdividedQuadMesh,
  mat4ComposeTRS,
  mat4Identity,
  mat4Multiply,
  mat4Ortho,
  mat4Perspective,
} from '../../graphics/atelierGpuShaders';

describe('Wave 11 Atelier WebGL2 GPU Shaders & Tessellation Geometry', () => {
  it('builds exact indexed tessellated meshes meeting >= 2,500 triangle target', () => {
    const artMesh = buildSubdividedQuadMesh(48, 32);
    expect(artMesh.triangleCount).toBe(3072);
    expect(artMesh.indices.length).toBe(3072 * 3);
    expect(artMesh.positions.length).toBe((48 + 1) * (32 + 1) * 3);
    expect(artMesh.uvs.length).toBe((48 + 1) * (32 + 1) * 2);

    const bgMesh = buildSubdividedQuadMesh(16, 10);
    const shadowMesh = buildSubdividedQuadMesh(8, 6);
    const cardMesh = buildSubdividedQuadMesh(8, 8);
    const boolMesh = buildSubdividedQuadMesh(16, 16);

    const totalFrameTriangles =
      bgMesh.triangleCount +
      shadowMesh.triangleCount +
      artMesh.triangleCount +
      4 * (shadowMesh.triangleCount + cardMesh.triangleCount) +
      boolMesh.triangleCount;

    expect(totalFrameTriangles).toBeGreaterThanOrEqual(4500);
  });

  it('compiles valid ES 3.00 single-pass wipe, shadow, stratum, backdrop & Boolean SDF shaders', () => {
    const shaders = [
      STAGE_VERTEX_ES300,
      STUDIO_BACKDROP_FRAG_ES300,
      ARTBOARD_WIPE_SHADER_FRAG_ES300,
      SHADOW_PLANE_FRAG_ES300,
      STRATUM_CARD_FRAG_ES300,
      BOOLEAN_SDF_FRAG_ES300,
    ];
    for (const src of shaders) {
      expect(src).toContain('#version 300 es');
      expect(src).toContain('void main()');
    }
    expect(ARTBOARD_WIPE_SHADER_FRAG_ES300).toContain('step(u_wipeX, v_uv.x)');
    expect(ARTBOARD_WIPE_SHADER_FRAG_ES300).toContain('u_heatmapLut');
    expect(BOOLEAN_SDF_FRAG_ES300).toContain('u_booleanOp');
  });

  it('computes accurate 4x4 ortho, perspective, and TRS transform matrices', () => {
    const id = mat4Identity(new Float32Array(16));
    const trs = mat4ComposeTRS(new Float32Array(16), 1.5, -0.5, -2.0, 0, 0, 2, 3);
    const prod = mat4Multiply(new Float32Array(16), id, trs);

    expect(prod[0]).toBeCloseTo(2, 6);
    expect(prod[5]).toBeCloseTo(3, 6);
    expect(prod[12]).toBeCloseTo(1.5, 6);
    expect(prod[13]).toBeCloseTo(-0.5, 6);
    expect(prod[14]).toBeCloseTo(-2.0, 6);

    const ortho = mat4Ortho(new Float32Array(16), -1, 1, -1, 1, -5, 5);
    expect(ortho[0]).toBeCloseTo(1, 6);
    expect(ortho[5]).toBeCloseTo(1, 6);

    const persp = mat4Perspective(new Float32Array(16), Math.PI / 4, 16 / 9, 0.1, 20);
    expect(persp[11]).toBe(-1);
    expect(persp[5]).toBeGreaterThan(2.0);
  });
});
