// Lazy-loaded Three.js WebGL scene for LeafScene: two-layer Tinoleaf leaf, frosted glass data-table/form/metric
// panels, luminous filaments, floating particles, pointer parallax, live theme sync, and full resource cleanup.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BufferAttribute,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  Sprite,
  SpriteMaterial,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
} from "three";
import {
  createBarGeometry,
  createFilamentGeometry,
  createGlassPlateGeometries,
  createLeafGeometries,
  createParticleCloud,
  createRadialGlowTexture,
  createStudioEnvironment,
} from "./leaf-scene-geometry";
import { resolveLeafScenePalette, toRgbString, type ChromeLeafPalettes, type LeafScenePalette } from "./leaf-scene-theme";

export interface LeafSceneHandle {
  dispose: () => void;
}

export interface LeafSceneMountOptions {
  /** Foliage colours derived from `chrome_color` (`chromeLeafPalettes`); absent keeps the theme greens. */
  chromeLeaf?: ChromeLeafPalettes;
  onContextLost?: () => void;
}

interface FloatingSpec {
  group: Group;
  baseY: number;
  baseRotX: number;
  baseRotY: number;
  baseRotZ: number;
  ampY: number;
  speed: number;
  phase: number;
}

const MAX_DPR = 2;
const PARTICLE_COUNT = 44;

function buildTablePanel(
  glassMat: MeshPhysicalMaterial,
  backGlassMat: MeshPhysicalMaterial,
  borderMat: MeshStandardMaterial,
  headerBarMat: MeshStandardMaterial,
  rowBarMat: MeshStandardMaterial,
  accentBarMat: MeshStandardMaterial,
): Group {
  const group = new Group();
  const { plate, border } = createGlassPlateGeometries(1.94, 1.16, 0.1, 0.032);
  const frontPane = new Mesh(plate, glassMat);
  const backPane = new Mesh(plate, backGlassMat);
  backPane.position.set(0.08, 0.06, -0.14);
  const frame = new Mesh(border, borderMat);
  group.add(backPane, frontPane, frame);

  const z = 0.026;
  const colX = [-0.62, -0.2, 0.22, 0.64];
  const headerWidths = [0.28, 0.26, 0.24, 0.24];
  for (let c = 0; c < colX.length; c++) {
    const bar = new Mesh(createBarGeometry(headerWidths[c]!, 0.072), c === 0 ? accentBarMat : headerBarMat);
    bar.position.set(colX[c]!, 0.36, z);
    group.add(bar);
  }

  const rowWidths = [
    [0.32, 0.24, 0.26, 0.16],
    [0.26, 0.3, 0.2, 0.22],
    [0.34, 0.22, 0.28, 0.14],
    [0.24, 0.28, 0.22, 0.2],
  ];
  for (let r = 0; r < rowWidths.length; r++) {
    const y = 0.16 - r * 0.175;
    for (let c = 0; c < colX.length; c++) {
      const mat = c === 3 && r % 2 === 0 ? accentBarMat : rowBarMat;
      const cell = new Mesh(createBarGeometry(rowWidths[r]![c]!, 0.056), mat);
      cell.position.set(colX[c]!, y, z);
      group.add(cell);
    }
  }

  return group;
}

function buildFormPanel(
  glassMat: MeshPhysicalMaterial,
  backGlassMat: MeshPhysicalMaterial,
  borderMat: MeshStandardMaterial,
  headerBarMat: MeshStandardMaterial,
  rowBarMat: MeshStandardMaterial,
  accentBarMat: MeshStandardMaterial,
): Group {
  const group = new Group();
  const { plate, border } = createGlassPlateGeometries(1.48, 1.06, 0.095, 0.032);
  const frontPane = new Mesh(plate, glassMat);
  const backPane = new Mesh(plate, backGlassMat);
  backPane.position.set(0.07, 0.05, -0.13);
  const frame = new Mesh(border, borderMat);
  group.add(backPane, frontPane, frame);

  const z = 0.026;
  const heading = new Mesh(createBarGeometry(0.54, 0.075), headerBarMat);
  heading.position.set(-0.31, 0.34, z);
  const field1 = new Mesh(createBarGeometry(1.14, 0.092), rowBarMat);
  field1.position.set(0, 0.14, z);
  const field2a = new Mesh(createBarGeometry(0.52, 0.092), rowBarMat);
  field2a.position.set(-0.31, -0.05, z);
  const field2b = new Mesh(createBarGeometry(0.52, 0.092), rowBarMat);
  field2b.position.set(0.31, -0.05, z);
  const field3 = new Mesh(createBarGeometry(1.14, 0.086), rowBarMat);
  field3.position.set(0, -0.23, z);
  const submit = new Mesh(createBarGeometry(0.42, 0.096), accentBarMat);
  submit.position.set(0.36, -0.38, z);

  group.add(heading, field1, field2a, field2b, field3, submit);
  return group;
}

function buildMetricStack(
  glassMat: MeshPhysicalMaterial,
  backGlassMat: MeshPhysicalMaterial,
  borderMat: MeshStandardMaterial,
  headerBarMat: MeshStandardMaterial,
  rowBarMat: MeshStandardMaterial,
  accentBarMat: MeshStandardMaterial,
): Group {
  const group = new Group();
  const z = 0.026;

  // Upper KPI metric tile with mini bar columns.
  const topTile = new Group();
  const { plate: topPlate, border: topBorder } = createGlassPlateGeometries(1.22, 0.66, 0.085, 0.03);
  const topBack = new Mesh(topPlate, backGlassMat);
  topBack.position.set(-0.06, 0.04, -0.11);
  topTile.add(topBack, new Mesh(topPlate, glassMat), new Mesh(topBorder, borderMat));

  const badge = new Mesh(createBarGeometry(0.24, 0.065), accentBarMat);
  badge.position.set(-0.36, 0.17, z);
  const kpiLine = new Mesh(createBarGeometry(0.52, 0.062), headerBarMat);
  kpiLine.position.set(-0.22, 0.02, z);
  topTile.add(badge, kpiLine);

  const chartHeights = [0.13, 0.21, 0.17, 0.27];
  for (let i = 0; i < chartHeights.length; i++) {
    const h = chartHeights[i]!;
    const col = new Mesh(createBarGeometry(0.09, h), i === chartHeights.length - 1 ? accentBarMat : rowBarMat);
    col.position.set(0.14 + i * 0.13, -0.19 + h / 2, z);
    topTile.add(col);
  }
  topTile.position.set(0, 0.3, 0);

  // Lower schema/record chip.
  const botTile = new Group();
  const { plate: botPlate, border: botBorder } = createGlassPlateGeometries(1.04, 0.44, 0.08, 0.028);
  botTile.add(new Mesh(botPlate, glassMat), new Mesh(botBorder, borderMat));
  const dot = new Mesh(createBarGeometry(0.12, 0.12), accentBarMat);
  dot.position.set(-0.34, 0, z);
  const titleBar = new Mesh(createBarGeometry(0.52, 0.062), headerBarMat);
  titleBar.position.set(0.08, 0.07, z);
  const subBar = new Mesh(createBarGeometry(0.38, 0.05), rowBarMat);
  subBar.position.set(0.01, -0.07, z);
  botTile.add(dot, titleBar, subBar);
  botTile.position.set(0.1, -0.38, 0.16);

  group.add(topTile, botTile);
  return group;
}

/** Mounts the interactive Three.js LeafScene into `host` and returns a complete cleanup handle. */
export function mountLeafScene(host: HTMLElement, options: LeafSceneMountOptions = {}): LeafSceneHandle {
  const rect = host.getBoundingClientRect();
  let width = Math.max(1, Math.round(rect.width));
  let height = Math.max(1, Math.round(rect.height));

  const renderer = new WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.setSize(width, height, false);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const canvas = renderer.domElement;
  canvas.removeAttribute("style");
  canvas.className = "block size-full";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(35, width / height, 0.1, 40);

  const updateCameraFraming = () => {
    const aspect = width / Math.max(1, height);
    camera.aspect = aspect;
    // Frame the full cluster inside the upper showcase zone with clean margins on narrow & wide columns.
    const zoomFactor = aspect < 0.94 ? 0.94 / Math.max(aspect, 0.56) : 1;
    camera.position.set(0, 0.2, 8.85 * zoomFactor);
    camera.lookAt(0, -0.45, 0);
    camera.updateProjectionMatrix();
  };
  updateCameraFraming();

  const initialPalette = resolveLeafScenePalette(document.documentElement, options.chromeLeaf);
  const envTarget = createStudioEnvironment(renderer, initialPalette);
  scene.environment = envTarget.texture;

  // Lights (colours and intensities applied from theme tokens below)
  const ambient = new AmbientLight();
  const hemi = new HemisphereLight();
  const keyLight = new DirectionalLight();
  keyLight.position.set(-4.6, 5.4, 4.4);
  const rimLight = new DirectionalLight();
  rimLight.position.set(4.5, 2.4, -4.2);
  // Placed behind the leaf for a soft emerald backlight without a specular glare dot on the front face.
  const coreLight = new PointLight(undefined, 5.4, 11, 1.5);
  coreLight.position.set(-0.1, 0.15, -0.95);
  const accentLight = new PointLight(undefined, 2.4, 10, 1.7);
  accentLight.position.set(-2.6, -0.9, 1.4);
  scene.add(ambient, hemi, keyLight, rimLight, coreLight, accentLight);

  // Shared theme-reactive materials (frosted translucent glass look)
  const backLeafMat = new MeshPhysicalMaterial({
    transparent: true,
    opacity: 0.72,
    roughness: 0.34,
    metalness: 0.08,
    clearcoat: 0.85,
    clearcoatRoughness: 0.26,
    emissiveIntensity: 0.28,
    envMapIntensity: 1.25,
  });
  const frontLeafMat = new MeshPhysicalMaterial({
    transparent: true,
    opacity: 0.8,
    roughness: 0.26,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.2,
    emissiveIntensity: 0.36,
    envMapIntensity: 1.45,
  });
  const rimMat = new MeshStandardMaterial({
    roughness: 0.22,
    metalness: 0.1,
    emissiveIntensity: 1.6,
  });
  const veinMat = new MeshStandardMaterial({
    roughness: 0.3,
    metalness: 0.05,
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.48,
  });
  const glassMat = new MeshPhysicalMaterial({
    transparent: true,
    opacity: 0.34,
    roughness: 0.26,
    metalness: 0.05,
    clearcoat: 0.95,
    clearcoatRoughness: 0.16,
    emissiveIntensity: 0.18,
    envMapIntensity: 1.35,
  });
  const backGlassMat = new MeshPhysicalMaterial({
    transparent: true,
    opacity: 0.16,
    roughness: 0.35,
    metalness: 0.04,
    clearcoat: 0.6,
    emissiveIntensity: 0.1,
    envMapIntensity: 1.0,
  });
  const borderMat = new MeshStandardMaterial({
    transparent: true,
    opacity: 0.72,
    roughness: 0.22,
    metalness: 0.1,
    emissiveIntensity: 0.85,
  });
  const headerBarMat = new MeshStandardMaterial({
    transparent: true,
    opacity: 0.68,
    roughness: 0.32,
    metalness: 0.04,
    emissiveIntensity: 0.25,
  });
  const rowBarMat = new MeshStandardMaterial({
    transparent: true,
    opacity: 0.42,
    roughness: 0.38,
    metalness: 0.02,
    emissiveIntensity: 0.14,
  });
  const accentBarMat = new MeshStandardMaterial({
    transparent: true,
    opacity: 0.88,
    roughness: 0.22,
    metalness: 0.08,
    emissiveIntensity: 0.92,
  });
  const filamentMat = new MeshStandardMaterial({
    transparent: true,
    opacity: 0.72,
    roughness: 0.2,
    metalness: 0.05,
    emissiveIntensity: 1.35,
  });

  // Root rig framed in the upper showcase band of AuthHero
  const rig = new Group();
  rig.position.set(0, 0.22, 0);
  scene.add(rig);

  // Central glowing emerald halo sprite behind the leaf
  const haloTexture = createRadialGlowTexture(128, 0.55, 0.32);
  const haloMat = new SpriteMaterial({
    map: haloTexture,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    opacity: 0.72,
  });
  const halo = new Sprite(haloMat);
  halo.scale.set(4.8, 4.8, 1);
  halo.position.set(-0.08, 0.12, -0.75);
  rig.add(halo);

  // Two-layer Tinoleaf leaf
  const leafGeos = createLeafGeometries();
  const leafGroup = new Group();
  leafGroup.add(
    new Mesh(leafGeos.backLeaf, backLeafMat),
    new Mesh(leafGeos.frontLeaf, frontLeafMat),
    new Mesh(leafGeos.outerRim, rimMat),
    new Mesh(leafGeos.innerRim, rimMat),
    new Mesh(leafGeos.stem, rimMat),
  );
  for (const veinGeo of leafGeos.veins) leafGroup.add(new Mesh(veinGeo, veinMat));
  leafGroup.position.set(-0.14, 0.16, 0.36);
  rig.add(leafGroup);

  // Floating frosted glass UI panels (framed cleanly around the central leaf without edge clipping)
  const tablePanel = buildTablePanel(glassMat, backGlassMat, borderMat, headerBarMat, rowBarMat, accentBarMat);
  tablePanel.position.set(1.42, 0.96, -0.52);

  const formPanel = buildFormPanel(glassMat, backGlassMat, borderMat, headerBarMat, rowBarMat, accentBarMat);
  formPanel.position.set(1.32, -0.72, -0.14);

  const metricStack = buildMetricStack(glassMat, backGlassMat, borderMat, headerBarMat, rowBarMat, accentBarMat);
  metricStack.position.set(-1.56, -0.14, -0.34);

  rig.add(tablePanel, formPanel, metricStack);

  const floaters: FloatingSpec[] = [
    { group: tablePanel, baseY: 0.96, baseRotX: 0.1, baseRotY: -0.44, baseRotZ: -0.025, ampY: 0.07, speed: 0.65, phase: 0.4 },
    { group: formPanel, baseY: -0.72, baseRotX: -0.08, baseRotY: -0.38, baseRotZ: 0.03, ampY: 0.065, speed: 0.78, phase: 2.1 },
    { group: metricStack, baseY: -0.14, baseRotX: 0.06, baseRotY: 0.42, baseRotZ: 0.03, ampY: 0.07, speed: 0.7, phase: 4.0 },
  ];

  // Curved glowing energy filaments routed softly behind the leaf toward each glass panel
  const filaments = [
    createFilamentGeometry([
      [-0.54, -0.58, -0.12],
      [0.08, -0.26, -0.38],
      [0.58, 0.24, -0.52],
      [0.92, 0.56, -0.58],
    ]),
    createFilamentGeometry([
      [-0.48, -0.62, -0.12],
      [0.06, -0.78, -0.22],
      [0.52, -0.76, -0.24],
      [0.82, -0.72, -0.22],
    ]),
    createFilamentGeometry([
      [-0.6, -0.56, -0.12],
      [-0.96, -0.54, -0.24],
      [-1.24, -0.44, -0.34],
    ]),
  ];
  for (const geo of filaments) rig.add(new Mesh(geo, filamentMat));

  // Floating luminous particles
  const particleTexture = createRadialGlowTexture(64, 0.95, 0.26);
  const particles = createParticleCloud(PARTICLE_COUNT);
  const particleMat = new PointsMaterial({
    map: particleTexture,
    size: 0.14,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const points = new Points(particles.geometry, particleMat);
  rig.add(points);

  const applyPalette = (palette: LeafScenePalette) => {
    const brand = toRgbString(palette.brand);
    const brandInk = toRgbString(palette.brandInk);
    const neon = toRgbString(palette.neon);
    const deep = toRgbString(palette.deep);
    const forest = toRgbString(palette.forest);
    const heroInk = toRgbString(palette.heroInk);
    const codeInk = toRgbString(palette.codeInk);
    const teal = toRgbString(palette.teal);
    const panel = toRgbString(palette.panel);
    const line = toRgbString(palette.line);

    ambient.color.setStyle(palette.dark ? codeInk : heroInk);
    ambient.intensity = palette.dark ? 0.42 : 0.56;
    hemi.color.setStyle(heroInk);
    hemi.groundColor.setStyle(forest);
    hemi.intensity = palette.dark ? 0.58 : 0.82;
    keyLight.color.setStyle(heroInk);
    keyLight.intensity = palette.dark ? 1.75 : 2.15;
    rimLight.color.setStyle(palette.dark ? neon : brand);
    rimLight.intensity = palette.dark ? 1.8 : 1.4;
    coreLight.color.setStyle(brand);
    coreLight.intensity = palette.dark ? 5.2 : 4.4;
    accentLight.color.setStyle(teal);
    accentLight.intensity = palette.dark ? 2.5 : 1.85;

    backLeafMat.color.setStyle(palette.dark ? forest : deep);
    backLeafMat.emissive.setStyle(brand);
    backLeafMat.emissiveIntensity = palette.dark ? 0.32 : 0.26;

    frontLeafMat.color.setStyle(palette.dark ? deep : brandInk);
    frontLeafMat.emissive.setStyle(palette.dark ? brand : brand);
    frontLeafMat.emissiveIntensity = palette.dark ? 0.48 : 0.38;

    rimMat.color.setStyle(neon);
    rimMat.emissive.setStyle(neon);
    rimMat.emissiveIntensity = palette.dark ? 1.75 : 1.45;

    veinMat.color.setStyle(neon);
    veinMat.emissive.setStyle(palette.dark ? neon : brand);
    veinMat.emissiveIntensity = palette.dark ? 0.95 : 0.75;

    glassMat.color.setStyle(palette.dark ? panel : heroInk);
    glassMat.emissive.setStyle(palette.dark ? deep : forest);
    glassMat.opacity = palette.dark ? 0.38 : 0.28;
    glassMat.emissiveIntensity = palette.dark ? 0.24 : 0.12;

    backGlassMat.color.setStyle(palette.dark ? line : codeInk);
    backGlassMat.emissive.setStyle(forest);
    backGlassMat.opacity = palette.dark ? 0.2 : 0.14;

    borderMat.color.setStyle(palette.dark ? neon : codeInk);
    borderMat.emissive.setStyle(palette.dark ? brandInk : brand);
    borderMat.emissiveIntensity = palette.dark ? 1.0 : 0.65;

    headerBarMat.color.setStyle(heroInk);
    headerBarMat.emissive.setStyle(codeInk);
    headerBarMat.emissiveIntensity = palette.dark ? 0.32 : 0.22;

    rowBarMat.color.setStyle(palette.dark ? codeInk : heroInk);
    rowBarMat.emissive.setStyle(deep);
    rowBarMat.opacity = palette.dark ? 0.46 : 0.48;

    accentBarMat.color.setStyle(neon);
    accentBarMat.emissive.setStyle(brand);
    accentBarMat.emissiveIntensity = palette.dark ? 1.15 : 0.9;

    filamentMat.color.setStyle(neon);
    filamentMat.emissive.setStyle(brand);
    filamentMat.emissiveIntensity = palette.dark ? 1.65 : 1.3;

    haloMat.color.setStyle(palette.dark ? neon : brand);
    haloMat.opacity = palette.dark ? 0.85 : 0.74;

    particleMat.color.setStyle(palette.dark ? neon : codeInk);
  };
  applyPalette(initialPalette);

  // Runtime state: animation, parallax, visibility & pause guards
  let disposed = false;
  let rafId = 0;
  let elapsed = 0;
  let lastNow = 0;
  let tabVisible = typeof document !== "undefined" ? !document.hidden : true;
  let inViewport = true;
  let hasSize = width > 0 && height > 0;
  let pointerTargetX = 0;
  let pointerTargetY = 0;
  let pointerX = 0;
  let pointerY = 0;

  const renderFrame = (dt: number) => {
    elapsed += dt;

    // Smooth pointer parallax damping
    const damp = 1 - Math.exp(-5 * dt);
    pointerX += (pointerTargetX - pointerX) * damp;
    pointerY += (pointerTargetY - pointerY) * damp;

    rig.rotation.y = pointerX * 0.18;
    rig.rotation.x = pointerY * 0.11;

    // Slow floating & gentle rotation of the central Tinoleaf leaf
    leafGroup.position.y = 0.16 + Math.sin(elapsed * 0.75) * 0.1;
    leafGroup.rotation.y = -0.3 + Math.sin(elapsed * 0.45) * 0.22;
    leafGroup.rotation.x = 0.15 + Math.cos(elapsed * 0.38) * 0.06;
    leafGroup.rotation.z = -0.05 + Math.sin(elapsed * 0.32) * 0.04;

    // Floating glass panels drift softly on independent phases
    for (const item of floaters) {
      item.group.position.y = item.baseY + Math.sin(elapsed * item.speed + item.phase) * item.ampY;
      item.group.rotation.x = item.baseRotX + Math.cos(elapsed * item.speed * 0.7 + item.phase) * 0.025;
      item.group.rotation.y = item.baseRotY + Math.sin(elapsed * item.speed * 0.6 + item.phase) * 0.04;
      item.group.rotation.z = item.baseRotZ + Math.sin(elapsed * item.speed * 0.5 + item.phase) * 0.015;
    }

    // Gentle upward & orbital drift of luminous sparks
    const posAttr = particles.geometry.getAttribute("position") as BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const phase = particles.phases[i]!;
      const speed = particles.speeds[i]!;
      arr[i3] = particles.basePositions[i3]! + Math.sin(elapsed * speed * 0.6 + phase) * 0.16;
      arr[i3 + 1] = particles.basePositions[i3 + 1]! + Math.sin(elapsed * speed + phase) * 0.22;
      arr[i3 + 2] = particles.basePositions[i3 + 2]! + Math.cos(elapsed * speed * 0.5 + phase) * 0.12;
    }
    posAttr.needsUpdate = true;

    // Soft breathing halo
    const pulse = 1 + Math.sin(elapsed * 0.9) * 0.05;
    halo.scale.set(4.8 * pulse, 4.8 * pulse, 1);

    renderer.render(scene, camera);
  };

  const canRun = () => !disposed && tabVisible && inViewport && hasSize;

  const stopLoop = () => {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now: number) => {
    if (!canRun()) {
      rafId = 0;
      return;
    }
    const dt = lastNow === 0 ? 0.016 : Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;
    renderFrame(dt);
    rafId = requestAnimationFrame(tick);
  };

  const syncLoop = () => {
    if (canRun()) {
      if (rafId === 0) {
        lastNow = 0;
        rafId = requestAnimationFrame(tick);
      }
    } else {
      stopLoop();
    }
  };

  // Paint initial frame immediately so there is never an empty canvas before the first rAF.
  renderFrame(0);
  syncLoop();

  // ResizeObserver tracks container dimensions (and pauses when collapsed on mobile).
  const resizeObserver =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver((entries) => {
          const entry = entries[0];
          const nextW = Math.round(entry?.contentRect.width ?? host.clientWidth);
          const nextH = Math.round(entry?.contentRect.height ?? host.clientHeight);
          hasSize = nextW > 0 && nextH > 0;
          if (hasSize && (nextW !== width || nextH !== height)) {
            width = nextW;
            height = nextH;
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
            renderer.setSize(width, height, false);
            updateCameraFraming();
            renderer.render(scene, camera);
          }
          syncLoop();
        })
      : null;
  resizeObserver?.observe(host);

  // IntersectionObserver pauses rendering when scrolled or hidden off-screen.
  const intersectionObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
          (entries) => {
            inViewport = entries.some((e) => e.isIntersecting);
            syncLoop();
          },
          { threshold: 0 },
        )
      : null;
  intersectionObserver?.observe(host);

  // MutationObserver updates palette live whenever data-theme toggles on <html>.
  const mutationObserver =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          if (disposed) return;
          applyPalette(resolveLeafScenePalette(document.documentElement, options.chromeLeaf));
          if (hasSize) renderer.render(scene, camera);
        })
      : null;
  mutationObserver?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "class", "style"],
  });

  const onVisibilityChange = () => {
    tabVisible = !document.hidden;
    syncLoop();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  // Mouse pointer parallax (ignored for touch pointers).
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const box = host.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const nx = ((event.clientX - box.left) / box.width) * 2 - 1;
    const ny = ((event.clientY - box.top) / box.height) * 2 - 1;
    pointerTargetX = Math.max(-1, Math.min(1, nx));
    pointerTargetY = Math.max(-1, Math.min(1, ny));
  };
  const onPointerLeave = () => {
    pointerTargetX = 0;
    pointerTargetY = 0;
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("pointerleave", onPointerLeave);

  const onContextLost = (event: Event) => {
    event.preventDefault();
    stopLoop();
    options.onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  const disposeMaterial = (mat: Material) => {
    mat.dispose();
  };

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      mutationObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("webglcontextlost", onContextLost);

      const seenGeometries = new Set<BufferGeometry>();
      const seenMaterials = new Set<Material>();
      scene.traverse((obj) => {
        if ("geometry" in obj && obj.geometry && typeof (obj.geometry as BufferGeometry).dispose === "function") {
          seenGeometries.add(obj.geometry as BufferGeometry);
        }
        if ("material" in obj && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) seenMaterials.add(mat as Material);
        }
      });
      for (const geo of seenGeometries) geo.dispose();
      for (const mat of seenMaterials) disposeMaterial(mat);

      haloTexture.dispose();
      particleTexture.dispose();
      envTarget.dispose();
      scene.environment = null;
      renderer.dispose();
      canvas.remove();
    },
  };
}
