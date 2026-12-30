import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Layers,
  Moon,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sun,
  X,
} from 'lucide-react';
import {
  CITY_EDGES,
  CITY_NODES,
  EDGE_BY_ID,
  NODE_BY_ID,
  SCENARIO_PRESETS,
} from '../data/cityGraph';
import {
  buildBridgeModel,
  buildDepotModel,
  buildHospitalModel,
  buildIncidentVisual,
  buildLandmarkTowerModel,
  buildShelterModel,
  buildUnitModel,
  toWorldXZ,
  type IncidentVisual,
  type UnitVisual,
} from '../three/cityBuilders';
import { createProceduralTextureSet } from '../three/proceduralTextures';
import type { EmergencyUnit, Incident, ScenarioPreset } from '../types/aegis';
import { INCIDENT_META, PRIORITY_META, UNIT_TYPE_META } from './uiHelpers';

interface City3DViewProps {
  incidents: Incident[];
  units: EmergencyUnit[];
  blockedEdgeIds: string[];
  activePreset: ScenarioPreset['id'];
  isPlaying: boolean;
  simTime: number;
  onTogglePlay: () => void;
  onStepSim: () => void;
  onReset: () => void;
  onSelectPreset: (id: ScenarioPreset['id']) => void;
  onToggleEdgeBlock: (edgeId: string) => void;
}

type CameraPresetId = 'overview' | 'riverfront' | 'civic' | 'street';

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { label: 'Overview', pos: [-38, 40, 48], target: [0, 0, 2] },
  riverfront: { label: 'Riverfront', pos: [14, 15, 30], target: [2, 1.5, 4] },
  civic: { label: 'Civic Core', pos: [-16, 20, 6], target: [4, 2, -10] },
  street: { label: 'Street Level', pos: [-18, 6.2, 22], target: [8, 2.2, 6] },
};

interface SelectedEntity {
  kind: 'incident' | 'unit' | 'node';
  id: string;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function createRiverMesh(waterTex: THREE.CanvasTexture): THREE.Mesh {
  const riverPts2D: Array<[number, number]> = [
    [-60, 358],
    [120, 352],
    [280, 342],
    [430, 332],
    [560, 332],
    [700, 340],
    [850, 336],
    [1060, 322],
  ];
  const curve = new THREE.CatmullRomCurve3(
    riverPts2D.map(([x, y]) => {
      const p = toWorldXZ(x, y);
      return new THREE.Vector3(p.x, 0.08, p.z);
    }),
  );

  const segs = 64;
  const halfWidth = 3.6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const perp = new THREE.Vector3().crossVectors(up, tangent).normalize();

    const left = pt.clone().addScaledVector(perp, halfWidth);
    const right = pt.clone().addScaledVector(perp, -halfWidth);

    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    uvs.push(t * 4, 0, t * 4, 1);

    if (i < segs) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: waterTex,
    roughness: 0.16,
    metalness: 0.32,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

export default function City3DView({
  incidents,
  units,
  blockedEdgeIds,
  activePreset,
  isPlaying,
  simTime,
  onTogglePlay,
  onStepSim,
  onReset,
  onSelectPreset,
  onToggleEdgeBlock,
}: City3DViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [nightMode, setNightMode] = useState(false);
  const [showRoutes, setShowRoutes] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Latest React state mirrored into refs so the WebGL loop never tears down
  const unitsRef = useRef(units);
  const incidentsRef = useRef(incidents);
  const blockedRef = useRef(blockedEdgeIds);
  const showRoutesRef = useRef(showRoutes);
  const nightModeRef = useRef(nightMode);
  const cameraGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(...CAMERA_PRESETS.overview.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
    active: false,
  });

  // Dynamic group hooks populated by scene setup effect
  const sceneHooksRef = useRef<{
    syncIncidents: (list: Incident[]) => void;
    syncBridges: (blocked: string[]) => void;
    syncRoutes: (list: EmergencyUnit[], visible: boolean) => void;
    applyTheme: (night: boolean) => void;
    syncUnits: (list: EmergencyUnit[]) => void;
  } | null>(null);

  useEffect(() => {
    unitsRef.current = units;
    sceneHooksRef.current?.syncUnits(units);
    sceneHooksRef.current?.syncRoutes(units, showRoutesRef.current);
  }, [units]);

  useEffect(() => {
    incidentsRef.current = incidents;
    sceneHooksRef.current?.syncIncidents(incidents);
  }, [incidents]);

  useEffect(() => {
    blockedRef.current = blockedEdgeIds;
    sceneHooksRef.current?.syncBridges(blockedEdgeIds);
  }, [blockedEdgeIds]);

  useEffect(() => {
    showRoutesRef.current = showRoutes;
    sceneHooksRef.current?.syncRoutes(unitsRef.current, showRoutes);
  }, [showRoutes]);

  useEffect(() => {
    nightModeRef.current = nightMode;
    sceneHooksRef.current?.applyTheme(nightMode);
  }, [nightMode]);

  const jumpCamera = (preset: CameraPresetId) => {
    setCameraPreset(preset);
    const p = CAMERA_PRESETS[preset];
    cameraGoalRef.current.pos.set(...p.pos);
    cameraGoalRef.current.target.set(...p.target);
    cameraGoalRef.current.active = true;
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) {
        setWebglError('WebGL is unavailable in this browser environment.');
        return;
      }
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(container.clientWidth || 960, container.clientHeight || 560);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = isSoftwareGl ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const dayBg = new THREE.Color(0xdce6f2);
      const nightBg = new THREE.Color(0x0f172a);
      scene.background = dayBg.clone();
      scene.fog = new THREE.FogExp2(0xdce6f2, 0.0052);

      // Environment reflections via RoomEnvironment (zero external HDR assets)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.7;

      // Camera & damped OrbitControls
      const camera = new THREE.PerspectiveCamera(
        42,
        (container.clientWidth || 960) / (container.clientHeight || 560),
        0.5,
        360,
      );
      camera.position.set(...CAMERA_PRESETS.overview.pos);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(...CAMERA_PRESETS.overview.target);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.minDistance = 8;
      controls.maxDistance = 120;
      controls.maxPolarAngle = Math.PI * 0.48;
      controls.update();

      const cancelGoal = () => {
        cameraGoalRef.current.active = false;
      };
      controls.addEventListener('start', cancelGoal);

      // Lighting rig
      const hemi = new THREE.HemisphereLight(0xd4e6ff, 0x6b7280, 0.85);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
      sun.position.set(36, 52, 28);
      sun.castShadow = true;
      const shadowRes = isSoftwareGl ? 1024 : 2048;
      sun.shadow.mapSize.set(shadowRes, shadowRes);
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 160;
      sun.shadow.camera.left = -56;
      sun.shadow.camera.right = 56;
      sun.shadow.camera.top = 42;
      sun.shadow.camera.bottom = -42;
      sun.shadow.bias = -0.0005;
      scene.add(sun);

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
      rimLight.position.set(-40, 22, -32);
      scene.add(rimLight);

      // Procedural textures
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const textures = createProceduralTextureSet(maxAniso);

      // Ground plane
      const groundGeo = new THREE.PlaneGeometry(140, 100);
      const groundMat = new THREE.MeshStandardMaterial({
        map: textures.groundColor,
        roughness: 0.92,
        metalness: 0.02,
      });
      const ground = new THREE.Mesh(groundGeo, groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.05;
      ground.receiveShadow = true;
      scene.add(ground);

      // Parks green slabs
      const parkMat = new THREE.MeshStandardMaterial({ color: 0x7cb37c, roughness: 0.95 });
      const parkCenters = [
        { x: 668, y: 525, w: 9.8, d: 6.4 },
        { x: 524, y: 82, w: 9.6, d: 5.2 },
        { x: 270, y: 162, w: 6.8, d: 2.6 },
      ];
      for (const pk of parkCenters) {
        const pos = toWorldXZ(pk.x, pk.y);
        const slab = new THREE.Mesh(new THREE.BoxGeometry(pk.w, 0.08, pk.d), parkMat);
        slab.position.set(pos.x, 0.01, pos.z);
        slab.receiveShadow = true;
        scene.add(slab);
      }

      // Azure River
      const riverMesh = createRiverMesh(textures.waterColor);
      scene.add(riverMesh);

      // Road segments & bridge dynamic group
      const roadsGroup = new THREE.Group();
      const bridgesGroup = new THREE.Group();
      scene.add(roadsGroup, bridgesGroup);

      const roadSegments: Array<{ ax: number; az: number; bx: number; bz: number }> = [];
      const roadMatNormal = new THREE.MeshStandardMaterial({
        map: textures.asphaltColor,
        roughness: 0.86,
        metalness: 0.04,
      });
      const roadMatBlocked = new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        emissive: 0x991b1b,
        emissiveIntensity: 0.35,
        roughness: 0.65,
      });
      const edgeMeshes: Record<string, THREE.Mesh> = {};

      for (const edge of CITY_EDGES) {
        const from = NODE_BY_ID[edge.from];
        const to = NODE_BY_ID[edge.to];
        if (!from || !to) continue;
        const a = toWorldXZ(from.x, from.y);
        const b = toWorldXZ(to.x, to.y);
        roadSegments.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z });
        if (edge.isBridge) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        const w = edge.widthLanes >= 4 ? 1.55 : 1.05;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, w), roadMatNormal);
        seg.position.set((a.x + b.x) * 0.5, 0.02, (a.z + b.z) * 0.5);
        seg.rotation.y = -Math.atan2(dz, dx);
        seg.receiveShadow = true;
        seg.userData = { kind: 'edge', id: edge.id };
        roadsGroup.add(seg);
        edgeMeshes[edge.id] = seg;
      }

      // Landmark / Facility Node Models
      const landmarksGroup = new THREE.Group();
      const glassMats: THREE.MeshStandardMaterial[] = [];
      const pickables: THREE.Object3D[] = [];
      scene.add(landmarksGroup);

      const nodePositions: Record<string, THREE.Vector3> = {};
      for (const node of CITY_NODES) {
        const p = toWorldXZ(node.x, node.y);
        nodePositions[node.id] = new THREE.Vector3(p.x, 0, p.z);

        const buildingOffsetZ = node.y >= 340 ? 2.3 : -2.3;
        let model: THREE.Group | null = null;
        if (node.kind === 'hospital') {
          model = buildHospitalModel(textures);
          model.position.set(p.x, 0, p.z + buildingOffsetZ);
        } else if (node.kind === 'depot') {
          const col = node.id === 'L1' ? 0x0369a1 : node.id === 'L5' ? 0xb45309 : 0xb91c1c;
          model = buildDepotModel(col);
          model.position.set(p.x, 0, p.z + buildingOffsetZ);
        } else if (node.kind === 'shelter') {
          model = buildShelterModel();
          model.position.set(p.x, 0, p.z + (node.y >= 340 ? 2.0 : -2.0));
        } else if (node.kind === 'landmark') {
          const h = node.id === 'M3' ? 7.8 : node.id === 'N3' ? 5.6 : node.id === 'M5' ? 6.4 : 4.8;
          const tint = node.id === 'M3' ? 0x64748b : node.id === 'N3' ? 0x475569 : 0x52657b;
          const built = buildLandmarkTowerModel(h, tint, textures);
          model = built.group;
          glassMats.push(built.glassMat);
          model.position.set(p.x, 0, p.z + buildingOffsetZ);
        }

        if (model) {
          model.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.userData = { kind: 'node', id: node.id };
              pickables.push(child);
            }
          });
          landmarksGroup.add(model);
        }

        // Subtle intersection node pad
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 1.0, 0.1, 16),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }),
        );
        pad.position.set(p.x, 0.04, p.z);
        pad.receiveShadow = true;
        pad.userData = { kind: 'node', id: node.id };
        landmarksGroup.add(pad);
        pickables.push(pad);
      }

      // InstancedMesh filler city blocks (110+ varied architectural blocks clear of roads & river)
      const rand = seededRandom(88412);
      const bldgSpecs: Array<{ x: number; z: number; sx: number; sy: number; sz: number; color: number }> = [];
      const blockPalette = [0xcbd5e1, 0xbfd0e2, 0xd8dee6, 0x94a3b8, 0xb8c4d4, 0xd4dbe3];

      const isClearSpot = (wx: number, wz: number, minRoadDist: number): boolean => {
        // Avoid river channel (roughly z between -1 and 5.5)
        if (wz > -2.5 && wz < 6.8) return false;
        // Avoid node landmarks
        for (const n of CITY_NODES) {
          const p = nodePositions[n.id];
          if (Math.hypot(wx - p.x, wz - p.z) < 4.6) return false;
        }
        // Avoid road edges
        for (const seg of roadSegments) {
          if (distToSegment(wx, wz, seg.ax, seg.az, seg.bx, seg.bz) < minRoadDist) return false;
        }
        return true;
      };

      for (let i = 0; i < 420 && bldgSpecs.length < 115; i++) {
        const wx = (rand() - 0.5) * 90;
        const wz = (rand() - 0.5) * 52;
        if (!isClearSpot(wx, wz, 2.55)) continue;
        // Prevent overlap with existing filler blocks
        if (bldgSpecs.some((b) => Math.hypot(b.x - wx, b.z - wz) < 3.4)) continue;

        const isCentral = Math.abs(wx) < 18 && wz < -3;
        const sy = isCentral ? 3.2 + rand() * 5.8 : 1.4 + rand() * 3.4;
        bldgSpecs.push({
          x: wx,
          z: wz,
          sx: 1.8 + rand() * 2.0,
          sy,
          sz: 1.6 + rand() * 1.9,
          color: blockPalette[Math.floor(rand() * blockPalette.length)],
        });
      }

      const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
      const bldgMat = new THREE.MeshStandardMaterial({
        map: textures.facadeLight,
        emissive: 0xffffff,
        emissiveMap: textures.facadeEmissive,
        emissiveIntensity: 0.08,
        roughness: 0.45,
        metalness: 0.18,
      });
      glassMats.push(bldgMat);
      const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgSpecs.length);
      bldgInst.castShadow = true;
      bldgInst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      const tmpColor = new THREE.Color();
      bldgSpecs.forEach((spec, idx) => {
        dummy.position.set(spec.x, spec.sy * 0.5, spec.z);
        dummy.rotation.set(0, Math.floor(rand() * 2) * (Math.PI / 2), 0);
        dummy.scale.set(spec.sx, spec.sy, spec.sz);
        dummy.updateMatrix();
        bldgInst.setMatrixAt(idx, dummy.matrix);
        tmpColor.setHex(spec.color);
        bldgInst.setColorAt(idx, tmpColor);
      });
      bldgInst.instanceMatrix.needsUpdate = true;
      if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
      bldgInst.computeBoundingSphere();
      scene.add(bldgInst);

      // InstancedMesh stylized trees (130+ across parks & city edges)
      const treeSpots: Array<{ x: number; z: number; s: number }> = [];
      for (const pk of parkCenters) {
        const c = toWorldXZ(pk.x, pk.y);
        for (let i = 0; i < 16; i++) {
          treeSpots.push({
            x: c.x + (rand() - 0.5) * (pk.w - 1.2),
            z: c.z + (rand() - 0.5) * (pk.d - 1.0),
            s: 0.72 + rand() * 0.65,
          });
        }
      }
      for (let i = 0; i < 240 && treeSpots.length < 130; i++) {
        const wx = (rand() - 0.5) * 96;
        const wz = (rand() - 0.5) * 58;
        if (!isClearSpot(wx, wz, 2.0)) continue;
        if (bldgSpecs.some((b) => Math.hypot(b.x - wx, b.z - wz) < 2.2)) continue;
        treeSpots.push({ x: wx, z: wz, s: 0.65 + rand() * 0.65 });
      }
      const trunkGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.7, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.95 });
      const crownGeo = new THREE.DodecahedronGeometry(0.62, 0);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0x3b7a57, roughness: 0.85, flatShading: true });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
      const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeSpots.length);
      trunkInst.castShadow = !isSoftwareGl;
      crownInst.castShadow = true;
      const leafPalette = [0x3b7a57, 0x4d8b55, 0x2e6b4f, 0x5d9a5b];
      treeSpots.forEach((tr, idx) => {
        dummy.position.set(tr.x, 0.35 * tr.s, tr.z);
        dummy.rotation.set(0, rand() * Math.PI, 0);
        dummy.scale.set(tr.s, tr.s, tr.s);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tr.x, 1.05 * tr.s, tr.z);
        dummy.scale.set(tr.s * 1.05, tr.s * 1.2, tr.s * 1.05);
        dummy.updateMatrix();
        crownInst.setMatrixAt(idx, dummy.matrix);
        tmpColor.setHex(leafPalette[idx % leafPalette.length]);
        crownInst.setColorAt(idx, tmpColor);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      scene.add(trunkInst, crownInst);

      // Dynamic groups for bridges, routes, units, incidents
      const routesGroup = new THREE.Group();
      const unitsGroup = new THREE.Group();
      const incidentsGroup = new THREE.Group();
      scene.add(routesGroup, unitsGroup, incidentsGroup);

      const unitVisuals: Record<string, UnitVisual> = {};
      const incidentVisuals: Record<string, IncidentVisual> = {};

      // Pre-allocated raycasting scratch
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };

      const handlePointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
      };
      const handlePointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);

        const hits = raycaster.intersectObjects(
          [...incidentsGroup.children, ...unitsGroup.children, ...pickables],
          true,
        );
        for (const hit of hits) {
          let obj: THREE.Object3D | null = hit.object;
          while (obj) {
            if (obj.userData?.kind && obj.userData?.id) {
              setSelected({ kind: obj.userData.kind, id: obj.userData.id });
              return;
            }
            obj = obj.parent;
          }
        }
        setSelected(null);
      };
      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);

      // Dynamic sync helpers
      const syncBridges = (blocked: string[]) => {
        while (bridgesGroup.children.length > 0) {
          bridgesGroup.remove(bridgesGroup.children[0]);
        }
        for (const edge of CITY_EDGES) {
          const isBlocked = blocked.includes(edge.id);
          if (edge.isBridge) {
            const from = NODE_BY_ID[edge.from];
            const to = NODE_BY_ID[edge.to];
            if (!from || !to) continue;
            const a = toWorldXZ(from.x, from.y);
            const b = toWorldXZ(to.x, to.y);
            const len = Math.hypot(b.x - a.x, b.z - a.z);
            const bridge = buildBridgeModel(len, edge.widthLanes >= 6 ? 2.1 : 1.7, isBlocked);
            bridge.position.set((a.x + b.x) * 0.5, 0, (a.z + b.z) * 0.5);
            bridge.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
            bridgesGroup.add(bridge);
          } else if (edgeMeshes[edge.id]) {
            edgeMeshes[edge.id].material = isBlocked ? roadMatBlocked : roadMatNormal;
          }
        }
      };

      const routeColorByType: Record<EmergencyUnit['type'], number> = {
        fire_truck: 0xef4444,
        ambulance: 0x10b981,
        rescue_boat: 0x0ea5e9,
        sar_unit: 0xf59e0b,
      };

      const syncRoutes = (list: EmergencyUnit[], visible: boolean) => {
        while (routesGroup.children.length > 0) {
          const ch = routesGroup.children[0] as THREE.Mesh;
          if (ch.geometry) ch.geometry.dispose();
          if (ch.material && !Array.isArray(ch.material)) ch.material.dispose();
          routesGroup.remove(ch);
        }
        if (!visible) return;
        for (const unit of list) {
          if (unit.route.length < 2 || unit.status === 'disabled') continue;
          const pts = unit.route
            .map((id) => nodePositions[id])
            .filter(Boolean)
            .map((v) => new THREE.Vector3(v.x, 0.55, v.z));
          if (pts.length < 2) continue;
          const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.08);
          const tubeGeo = new THREE.TubeGeometry(curve, pts.length * 10, 0.22, 6, false);
          const tubeMat = new THREE.MeshStandardMaterial({
            color: routeColorByType[unit.type],
            emissive: routeColorByType[unit.type],
            emissiveIntensity: 0.65,
            roughness: 0.3,
          });
          routesGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
        }
      };

      const syncUnits = (list: EmergencyUnit[]) => {
        for (const u of list) {
          let vis = unitVisuals[u.id];
          if (!vis) {
            vis = buildUnitModel(u.type);
            vis.group.userData = { kind: 'unit', id: u.id };
            vis.group.traverse((c) => {
              c.userData = { kind: 'unit', id: u.id };
            });
            unitsGroup.add(vis.group);
            unitVisuals[u.id] = vis;
          }
          const pos = toWorldXZ(u.x, u.y);
          vis.group.position.set(pos.x, 0.08, pos.z);
          vis.group.visible = u.status !== 'disabled';
          // Orient along active route segment
          if (u.route.length >= 2) {
            const nextId = u.route[Math.min(u.route.length - 1, u.routeSegmentIndex + 1)];
            const targetPos = nodePositions[nextId];
            if (targetPos) {
              const dx = targetPos.x - pos.x;
              const dz = targetPos.z - pos.z;
              if (Math.hypot(dx, dz) > 0.2) {
                vis.group.rotation.y = -Math.atan2(dz, dx);
              }
            }
          }
        }
      };

      const syncIncidents = (list: Incident[]) => {
        const activeIds = new Set(list.filter((i) => i.status !== 'resolved').map((i) => i.id));
        for (const key of Object.keys(incidentVisuals)) {
          if (!activeIds.has(key)) {
            incidentsGroup.remove(incidentVisuals[key].group);
            delete incidentVisuals[key];
          }
        }
        for (const inc of list) {
          if (inc.status === 'resolved') continue;
          let vis = incidentVisuals[inc.id];
          if (!vis) {
            vis = buildIncidentVisual(inc.type, inc.severity);
            vis.group.userData = { kind: 'incident', id: inc.id };
            vis.group.traverse((c) => {
              c.userData = { kind: 'incident', id: inc.id };
            });
            incidentsGroup.add(vis.group);
            incidentVisuals[inc.id] = vis;
          }
          const n = NODE_BY_ID[inc.nodeId];
          if (n) {
            const pos = toWorldXZ(n.x, n.y);
            vis.group.position.set(pos.x, 0, pos.z);
          }
        }
      };

      const applyTheme = (night: boolean) => {
        scene.background = (night ? nightBg : dayBg).clone();
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(night ? nightBg : dayBg);
          scene.fog.density = night ? 0.0068 : 0.0052;
        }
        groundMat.color.setHex(night ? 0x334155 : 0xffffff);
        hemi.intensity = night ? 0.35 : 0.85;
        sun.intensity = night ? 0.45 : 2.2;
        rimLight.intensity = night ? 0.75 : 0.55;
        scene.environmentIntensity = night ? 0.35 : 0.7;
        for (const m of glassMats) {
          m.emissiveIntensity = night ? 0.95 : 0.09;
        }
      };

      // Expose imperative sync hooks
      sceneHooksRef.current = { syncIncidents, syncBridges, syncRoutes, applyTheme, syncUnits };
      syncBridges(blockedRef.current);
      syncUnits(unitsRef.current);
      syncRoutes(unitsRef.current, showRoutesRef.current);
      syncIncidents(incidentsRef.current);
      applyTheme(nightModeRef.current);

      // Resize observer
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(100, entry.contentRect.width);
          const h = Math.max(100, entry.contentRect.height);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      });
      resizeObserver.observe(container);

      // Animation loop with software-WebGL afterDraw pacing
      let rafId = 0;
      let timerId = 0;
      let disposed = false;
      let elapsed = 0;
      let lastTime = performance.now();

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        elapsed += dt;

        // Smooth camera preset transition
        if (cameraGoalRef.current.active) {
          const lerpAlpha = 1 - Math.exp(-5.0 * dt);
          camera.position.lerp(cameraGoalRef.current.pos, lerpAlpha);
          controls.target.lerp(cameraGoalRef.current.target, lerpAlpha);
          if (
            camera.position.distanceTo(cameraGoalRef.current.pos) < 0.25 &&
            controls.target.distanceTo(cameraGoalRef.current.target) < 0.25
          ) {
            cameraGoalRef.current.active = false;
          }
        }
        controls.update();

        // Scroll Azure River ripples
        textures.waterColor.offset.x = (elapsed * 0.08) % 1;

        // Animate active incidents
        for (const vis of Object.values(incidentVisuals)) {
          if (vis.type === 'fire') {
            vis.animatedParts.forEach((part, idx) => {
              if (idx < 2) {
                const wobble = 0.92 + Math.sin(elapsed * 8 + idx * 2.3) * 0.12;
                part.scale.set(1, wobble, 1);
              } else {
                const baseY = (part.userData.baseY as number) || 2.8;
                const phase = (part.userData.phase as number) || 0;
                const cycle = ((elapsed * 0.65 + phase) % 3) / 3;
                part.position.y = baseY + cycle * 2.6;
                part.scale.setScalar(0.65 + cycle * 0.75);
              }
            });
          } else if (vis.type === 'flood') {
            const ring = vis.animatedParts[0];
            if (ring) {
              const s = 0.85 + Math.sin(elapsed * 2.2) * 0.18;
              ring.scale.set(s, s, 1);
            }
          } else {
            const beacon = vis.animatedParts[0];
            if (beacon) {
              beacon.rotation.y += dt * 1.8;
              beacon.position.y = 2.4 + Math.sin(elapsed * 2.5) * 0.22;
            }
          }
        }

        // Flash emergency unit beacons subtly when en route / operating
        const flashPhase = Math.sin(elapsed * 9) > 0;
        for (const u of unitsRef.current) {
          const vis = unitVisuals[u.id];
          if (!vis) continue;
          const active = u.status === 'en_route' || u.status === 'operating';
          (vis.beaconLeft.material as THREE.MeshStandardMaterial).emissiveIntensity =
            active && flashPhase ? 1.8 : 0.25;
          (vis.beaconRight.material as THREE.MeshStandardMaterial).emissiveIntensity =
            active && !flashPhase ? 1.8 : 0.25;
        }

        renderer.render(scene, camera);

        if (isSoftwareGl) {
          timerId = window.setTimeout(() => {
            rafId = window.requestAnimationFrame(tick);
          }, 32);
        } else {
          rafId = window.requestAnimationFrame(tick);
        }
      };

      rafId = window.requestAnimationFrame(tick);

      return () => {
        disposed = true;
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
        resizeObserver.disconnect();
        controls.removeEventListener('start', cancelGoal);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        controls.dispose();
        sceneHooksRef.current = null;
        textures.dispose();
        envRT.dispose();
        pmrem.dispose();
        roomEnv.dispose();
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material?.dispose();
          }
        });
        renderer.dispose();
        if (renderer.domElement.parentElement === container) {
          container.removeChild(renderer.domElement);
        }
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Failed to initialize 3D scene.');
    }
  }, []);

  // Resolve details for selected entity card
  const selectedIncident =
    selected?.kind === 'incident' ? incidents.find((i) => i.id === selected.id) : null;
  const selectedUnit = selected?.kind === 'unit' ? units.find((u) => u.id === selected.id) : null;
  const selectedNode = selected?.kind === 'node' ? NODE_BY_ID[selected.id] : null;
  const connectedBlockedEdges = selectedNode
    ? CITY_EDGES.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id)
    : [];

  return (
    <div className="flex flex-col gap-3">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Nexus 3D Digital Twin</h1>
          <p className="text-xs text-slate-600">
            Interactive procedural Three.js model synchronized with live incidents, bridges, and rescue routes. Drag to orbit, scroll to zoom, click any marker to inspect.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
          <span>
            Active: <strong className="text-slate-900">{incidents.filter((i) => i.status !== 'resolved').length}</strong>
          </span>
          <span>
            Blocked: <strong className="text-rose-700">{blockedEdgeIds.length}</strong>
          </span>
          <span>
            Sim: <strong className="text-slate-900">T+{simTime}s</strong>
          </span>
        </div>
      </div>

      {/* Main 3D Viewport Stage (no backdrop-blur over WebGL!) */}
      <div className="relative w-full h-[68vh] min-h-[460px] max-h-[760px] rounded-lg border border-slate-300 bg-[#dce6f2] overflow-hidden shadow-xs">
        <div ref={containerRef} className="w-full h-full" />

        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6 text-center">
            <div className="max-w-md rounded-lg border border-slate-300 bg-white p-5">
              <h2 className="font-display text-sm font-semibold text-slate-900">3D View Unavailable</h2>
              <p className="mt-1 text-xs text-slate-600">{webglError}</p>
            </div>
          </div>
        )}

        {/* Top-left Legend Chip (solid surface, zero blur) */}
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2.5 rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-xs">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-red-600" /> Fire
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-sky-500" /> Flood
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500" /> Quake/SAR
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Medical
          </span>
        </div>

        {/* Selected Entity Inspection Card */}
        {(selectedIncident || selectedUnit || selectedNode) && (
          <div className="absolute top-3 right-3 w-64 rounded-md border border-slate-200 bg-white/95 p-3 shadow-md">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {selectedIncident ? selectedIncident.id : selectedUnit ? selectedUnit.callsign : selectedNode?.id}
                </span>
                <h3 className="text-xs font-semibold text-slate-900 truncate">
                  {selectedIncident
                    ? selectedIncident.title
                    : selectedUnit
                      ? UNIT_TYPE_META[selectedUnit.type].label
                      : selectedNode?.name}
                </h3>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700"
                aria-label="Close detail card"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {selectedIncident && (
              <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Type / Priority</span>
                  <span className={`text-[11px] ${PRIORITY_META[selectedIncident.priority].textClass}`}>
                    {INCIDENT_META[selectedIncident.type].label} · {selectedIncident.priority}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Severity</span>
                  <span className="font-mono font-medium text-slate-900">{selectedIncident.severity}/10</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Affected</span>
                  <span className="font-mono font-medium text-slate-900">{selectedIncident.affectedPeople} people</span>
                </div>
                <p className="pt-1 text-[11px] leading-snug text-slate-600">{selectedIncident.description}</p>
              </div>
            )}

            {selectedUnit && (
              <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Status</span>
                  <span className="font-medium capitalize text-slate-900">{selectedUnit.status.replace('_', ' ')}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>ETA</span>
                  <span className="font-mono font-medium text-slate-900">{selectedUnit.etaMinutes.toFixed(1)} min</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Fuel</span>
                  <span className="font-mono font-medium text-slate-900">{Math.round(selectedUnit.fuelPct)}%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Assignment</span>
                  <span className="font-mono font-medium text-slate-900">
                    {selectedUnit.assignedIncidentId ?? 'Standby'}
                  </span>
                </div>
              </div>
            )}

            {selectedNode && (
              <div className="mt-2 space-y-1.5 text-[11px] text-slate-600">
                <div className="flex items-center justify-between">
                  <span>District</span>
                  <span className="font-medium text-slate-900">{selectedNode.district}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Elevation</span>
                  <span className="font-mono font-medium text-slate-900">{selectedNode.elevation}m</span>
                </div>
                {connectedBlockedEdges.length > 0 && (
                  <div className="pt-1 border-t border-slate-100">
                    <span className="text-[10px] font-semibold uppercase text-slate-500">Toggle Road Closure</span>
                    <div className="mt-1 flex flex-col gap-1 max-h-24 overflow-y-auto aegis-scroll">
                      {connectedBlockedEdges.slice(0, 4).map((edge) => {
                        const isBlocked = blockedEdgeIds.includes(edge.id);
                        return (
                          <button
                            key={edge.id}
                            onClick={() => onToggleEdgeBlock(edge.id)}
                            className={`text-left px-1.5 py-0.5 rounded border text-[10.5px] font-medium transition-colors ${
                              isBlocked
                                ? 'bg-rose-50 border-rose-300 text-rose-800'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {isBlocked ? 'Reopen: ' : 'Block: '}
                            {EDGE_BY_ID[edge.id]?.name ?? edge.id}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Collapsible Bottom Control Dock (compact single row on desktop, zero blur) */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-max max-w-[98%]">
          {!dockOpen ? (
            <button
              onClick={() => setDockOpen(true)}
              className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-sm hover:bg-white whitespace-nowrap"
            >
              <ChevronUp className="h-3.5 w-3.5" /> Show 3D Controls
            </button>
          ) : (
            <div className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 shadow-sm whitespace-nowrap">
              {/* Scenario selector */}
              <select
                aria-label="Scenario preset"
                value={activePreset}
                onChange={(e) => onSelectPreset(e.target.value as ScenarioPreset['id'])}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-800 shrink-0"
              >
                {SCENARIO_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <div className="h-4 w-px bg-slate-200 hidden lg:block shrink-0" />

              {/* Sim controls */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={onTogglePlay}
                  className="flex items-center gap-1 rounded bg-sky-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-800"
                >
                  {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  onClick={onStepSim}
                  className="rounded border border-slate-200 bg-white p-1 text-slate-700 hover:bg-slate-50"
                  title="Step simulation"
                >
                  <SkipForward className="h-3 w-3" />
                </button>
                <button
                  onClick={onReset}
                  className="rounded border border-slate-200 bg-white p-1 text-slate-700 hover:bg-slate-50"
                  title="Reset scenario"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>

              <div className="h-4 w-px bg-slate-200 hidden lg:block shrink-0" />

              {/* Camera presets */}
              <div className="flex items-center gap-0.5 shrink-0">
                {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((id) => (
                  <button
                    key={id}
                    onClick={() => jumpCamera(id)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      cameraPreset === id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {CAMERA_PRESETS[id].label}
                  </button>
                ))}
              </div>

              <div className="h-4 w-px bg-slate-200 hidden lg:block shrink-0" />

              {/* Route & lighting toggles */}
              <button
                onClick={() => setShowRoutes((v) => !v)}
                className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium shrink-0 ${
                  showRoutes
                    ? 'border-sky-200 bg-sky-50 text-sky-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <Layers className="h-3 w-3" /> Routes
              </button>
              <button
                onClick={() => setNightMode((v) => !v)}
                className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 shrink-0"
              >
                {nightMode ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
                {nightMode ? 'Day' : 'Night'}
              </button>
              <button
                onClick={() => setDockOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 shrink-0"
                title="Collapse controls"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
