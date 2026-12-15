// Procedural 3D shapes, frosted glass panel geometries, luminous filaments, and soft textures for LeafScene.
// Leaf contours match the exact cubic Bezier paths of LeafIcon in tinoleaf-logo.tsx.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Shape,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { toRgbString, type LeafScenePalette } from "./leaf-scene-theme";

const LEAF_SCALE = 0.118;
const LEAF_CENTER = 12;

/** Converts SVG viewBox 0..24 coordinates into centered 3D XY coordinates (Y pointing up). */
function leafPoint(x: number, y: number): [number, number] {
  return [(x - LEAF_CENTER) * LEAF_SCALE, (LEAF_CENTER - y) * LEAF_SCALE];
}

/** Builds the two-layer leaf shapes from LeafIcon's exact SVG paths. */
export function createLeafShapes(): { back: Shape; front: Shape } {
  const back = new Shape();
  back.moveTo(...leafPoint(20, 3.5));
  back.bezierCurveTo(...leafPoint(11.2, 3.5), ...leafPoint(4, 8), ...leafPoint(4, 15.2));
  back.bezierCurveTo(...leafPoint(4, 18.2), ...leafPoint(5.9, 20.5), ...leafPoint(8.8, 20.5));
  back.bezierCurveTo(...leafPoint(16.1, 20.5), ...leafPoint(20, 12.6), ...leafPoint(20, 3.5));
  back.closePath();

  const front = new Shape();
  front.moveTo(...leafPoint(20, 3.5));
  front.bezierCurveTo(...leafPoint(11.2, 3.5), ...leafPoint(4, 8), ...leafPoint(4, 15.2));
  front.bezierCurveTo(...leafPoint(4, 16.8), ...leafPoint(4.5, 18.2), ...leafPoint(5.5, 19.1));
  front.lineTo(...leafPoint(20, 3.5));
  front.closePath();

  return { back, front };
}

/** Extrudes the two-layer leaf slabs with smooth bevels, plus luminous rim & vein tubes. */
export function createLeafGeometries() {
  const { back, front } = createLeafShapes();

  const backLeaf = new ExtrudeGeometry(back, {
    depth: 0.15,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.032,
    bevelSegments: 5,
    curveSegments: 48,
  });
  backLeaf.translate(0, 0, -0.075);

  const frontLeaf = new ExtrudeGeometry(front, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 4,
    curveSegments: 48,
  });
  frontLeaf.translate(0, 0, 0.105);

  // Outer luminous rim hugging the main leaf silhouette.
  const rimPoints = back.getSpacedPoints(104).map((p) => new Vector3(p.x, p.y, 0.045));
  const rimCurve = new CatmullRomCurve3(rimPoints, true, "centripetal");
  const outerRim = new TubeGeometry(rimCurve, 136, 0.015, 8, true);

  // Inner ridge rim along the front half-leaf fold.
  const ridgePoints = front.getSpacedPoints(80).map((p) => new Vector3(p.x, p.y, 0.19));
  const ridgeCurve = new CatmullRomCurve3(ridgePoints, true, "centripetal");
  const innerRim = new TubeGeometry(ridgeCurve, 100, 0.011, 8, true);

  // Midrib stem from SVG M2.8 21.2 L13 11 curving gracefully up to the leaf tip.
  const [sx, sy] = leafPoint(3.0, 21.0);
  const [mx, my] = leafPoint(8.8, 15.2);
  const [nx, ny] = leafPoint(14.0, 9.8);
  const [tx, ty] = leafPoint(19.0, 4.5);
  const stemCurve = new CatmullRomCurve3([
    new Vector3(sx, sy, 0.03),
    new Vector3(mx, my, 0.175),
    new Vector3(nx, ny, 0.2),
    new Vector3(tx, ty, 0.14),
  ]);
  const stem = new TubeGeometry(stemCurve, 48, 0.018, 8, false);

  // Subtle curved lateral veins anchored on the midrib and tapering softly inside the leaf body.
  const veins: TubeGeometry[] = [
    [
      [9.1, 14.8, 0.175],
      [8.3, 12.6, 0.18],
      [7.8, 10.8, 0.155],
    ],
    [
      [12.0, 11.8, 0.192],
      [11.4, 9.6, 0.19],
      [11.3, 8.0, 0.165],
    ],
    [
      [14.8, 8.9, 0.192],
      [14.7, 7.1, 0.18],
      [15.0, 6.0, 0.15],
    ],
    [
      [10.2, 13.7, 0.165],
      [12.5, 13.8, 0.135],
      [14.4, 13.3, 0.1],
    ],
    [
      [12.9, 10.9, 0.175],
      [15.0, 10.8, 0.135],
      [16.6, 10.1, 0.095],
    ],
  ].map((pts) => {
    const curve = new CatmullRomCurve3(
      pts.map(([x, y, z]) => {
        const [px, py] = leafPoint(x!, y!);
        return new Vector3(px, py, z!);
      }),
    );
    return new TubeGeometry(curve, 20, 0.0068, 6, false);
  });

  return { backLeaf, frontLeaf, outerRim, innerRim, stem, veins };
}

/** Creates a centered rounded-rectangle 2D shape. */
export function createRoundedRectShape(width: number, height: number, radius: number): Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  const shape = new Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  shape.closePath();
  return shape;
}

/** Creates a thin beveled frosted glass plate and a matching luminous perimeter rim. */
export function createGlassPlateGeometries(width: number, height: number, radius: number, depth = 0.032) {
  const shape = createRoundedRectShape(width, height, radius);
  const plate = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 16,
  });
  plate.translate(0, 0, -depth / 2);

  const borderPoints = shape.getSpacedPoints(84).map((p) => new Vector3(p.x, p.y, depth / 2 + 0.012));
  const borderCurve = new CatmullRomCurve3(borderPoints, true, "centripetal");
  const border = new TubeGeometry(borderCurve, 96, 0.0068, 6, true);

  return { plate, border };
}

/** Creates a flat rounded pill geometry for UI table/form bars mounted on the glass plates. */
export function createBarGeometry(width: number, height: number): ExtrudeGeometry {
  const shape = createRoundedRectShape(width, height, Math.min(height * 0.45, 0.035));
  return new ExtrudeGeometry(shape, {
    depth: 0.01,
    bevelEnabled: false,
    curveSegments: 8,
  });
}

/** Creates a glowing curved energy filament connecting the central leaf toward a glass panel. */
export function createFilamentGeometry(points: readonly [number, number, number][]): TubeGeometry {
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
  return new TubeGeometry(curve, 44, 0.009, 6, false);
}

/** Deterministic pseudo-random particle cloud around the scene (no Math.random jitter across renders). */
export function createParticleCloud(count: number) {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const basePositions = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    // Golden-angle spiral spread in 3D space so sparks distribute naturally without clumping.
    const t = (i + 0.5) / count;
    const angle = i * 2.39996323;
    const radius = 1.05 + Math.sqrt(t) * 2.55;
    const x = Math.cos(angle) * radius * 1.18;
    const y = (Math.sin(i * 1.73) * 0.5 + (t - 0.45)) * 2.35;
    const z = Math.sin(angle) * radius * 0.68 - 0.15;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
    phases[i] = i * 0.87;
    speeds[i] = 0.42 + (i % 7) * 0.09;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  return { geometry, basePositions, phases, speeds };
}

/** Soft radial glow texture drawn in memory (no data: URLs, CSP-clean). */
export function createRadialGlowTexture(size: number, innerAlpha: number, midStop: number): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const half = size / 2;
    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, `rgba(255, 255, 255, ${innerAlpha})`);
    gradient.addColorStop(midStop, `rgba(255, 255, 255, ${innerAlpha * 0.45})`);
    gradient.addColorStop(0.68, `rgba(255, 255, 255, ${innerAlpha * 0.12})`);
    gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Lightweight procedural studio environment map so frosted glass slabs catch crisp reflections. */
export function createStudioEnvironment(renderer: WebGLRenderer, palette: LeafScenePalette): WebGLRenderTarget {
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new Scene();
  const planes: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number]; rgb: string }> = [
    { pos: [-5, 4, 4], rot: [0.3, 0.7, 0], scale: [6, 3.2], rgb: toRgbString(palette.heroInk) },
    { pos: [5.5, 2.5, 3], rot: [0.1, -0.9, 0], scale: [5, 4], rgb: toRgbString(palette.neon) },
    { pos: [0, -5, 2], rot: [-1.2, 0, 0], scale: [7, 4], rgb: toRgbString(palette.deep) },
    { pos: [0, 6, -4], rot: [0.8, 0, 0], scale: [8, 3], rgb: toRgbString(palette.codeInk) },
  ];

  const disposableGeos: PlaneGeometry[] = [];
  const disposableMats: MeshBasicMaterial[] = [];
  for (const spec of planes) {
    const geo = new PlaneGeometry(spec.scale[0], spec.scale[1]);
    const mat = new MeshBasicMaterial({ color: spec.rgb });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(...spec.pos);
    mesh.rotation.set(...spec.rot);
    envScene.add(mesh);
    disposableGeos.push(geo);
    disposableMats.push(mat);
  }

  const target = pmrem.fromScene(envScene, 0.045);
  for (const geo of disposableGeos) geo.dispose();
  for (const mat of disposableMats) mat.dispose();
  pmrem.dispose();
  return target;
}
