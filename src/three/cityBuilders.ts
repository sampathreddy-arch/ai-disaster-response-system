import * as THREE from 'three';
import type { IncidentType, UnitType } from '../types/aegis';
import type { ProceduralTextureSet } from './proceduralTextures';

export const WORLD_SCALE = 0.09;
export const MAP_ORIGIN_X = 500;
export const MAP_ORIGIN_Y = 310;

export function toWorldXZ(x: number, y: number): { x: number; z: number } {
  return {
    x: (x - MAP_ORIGIN_X) * WORLD_SCALE,
    z: (y - MAP_ORIGIN_Y) * WORLD_SCALE,
  };
}

function setShadow(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

export function buildHospitalModel(textures: ProceduralTextureSet): THREE.Group {
  const group = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({
    map: textures.facadeLight,
    emissive: 0xffffff,
    emissiveMap: textures.facadeEmissive,
    emissiveIntensity: 0.12,
    roughness: 0.35,
    metalness: 0.25,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45, metalness: 0.15 });
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xdc2626,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });

  // Base podium
  const podium = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.9, 3.8), wallMat);
  podium.position.y = 0.45;
  group.add(podium);

  // Main inpatient tower
  const tower = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 2.2), glassMat);
  tower.position.set(-0.3, 2.7, 0);
  group.add(tower);

  // East clinical wing
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.2, 2.6), wallMat);
  wing.position.set(1.85, 2.0, 0.2);
  group.add(wing);

  // Parapet collar
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.24, 2.4), trimMat);
  parapet.position.set(-0.3, 4.58, 0);
  group.add(parapet);

  // Rooftop helipad
  const heliMat = new THREE.MeshStandardMaterial({ map: textures.helipad, roughness: 0.85, metalness: 0.05 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.95, 0.14, 24), heliMat);
  pad.position.set(-0.3, 4.74, 0);
  group.add(pad);

  // Ambulance canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 1.1), trimMat);
  canopy.position.set(1.0, 1.05, 1.85);
  group.add(canopy);
  const colMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.4 });
  for (const sx of [-0.65, 0.65]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 8), colMat);
    post.position.set(1.0 + sx, 0.5, 2.2);
    group.add(post);
  }

  // Red cross rooftop sign
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.26, 0.22), redMat);
  crossH.position.set(1.85, 3.45, 0.95);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.9, 0.22), redMat);
  crossV.position.set(1.85, 3.45, 0.95);
  group.add(crossH, crossV);

  setShadow(group);
  return group;
}

export function buildDepotModel(accentColor = 0xb91c1c): THREE.Group {
  const group = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.82 });
  const bayDoor = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 });
  const accent = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.45, metalness: 0.15 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.6 });

  // Concrete apron
  const apron = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 3.8), concrete);
  apron.position.y = 0.07;
  group.add(apron);

  // Main bay garage
  const garage = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.75, 2.4), concrete);
  garage.position.set(0, 1.0, -0.3);
  group.add(garage);

  // Accent roof fascia
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.28, 2.6), accent);
  fascia.position.set(0, 1.98, -0.3);
  group.add(fascia);

  // Three rolled vehicle bay doors
  for (let i = -1; i <= 1; i++) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.15, 0.1), bayDoor);
    door.position.set(i * 1.15, 0.72, 0.91);
    group.add(door);
  }

  // Hose/comms tower
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.78, 3.5, 0.78), concrete);
  tower.position.set(-1.35, 1.85, -0.9);
  group.add(tower);
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.6 }),
  );
  beacon.position.set(-1.35, 3.72, -0.9);
  group.add(beacon);

  // Radio mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.2, 6), metal);
  mast.position.set(1.2, 2.65, -0.8);
  group.add(mast);

  setShadow(group);
  return group;
}

export function buildShelterModel(): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xeaf2f8, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.55, metalness: 0.2 });
  const solarMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.25, metalness: 0.65 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.2, 3.1), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.9 }));
  plinth.position.y = 0.1;
  group.add(plinth);

  const hall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.45, 2.2), bodyMat);
  hall.position.set(-0.2, 0.92, 0);
  group.add(hall);

  // Pitched prism roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 0.85, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.18, 1, 0.85);
  roof.position.set(-0.2, 2.02, 0);
  group.add(roof);

  // Annex wing + solar array
  const annex = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.5), bodyMat);
  annex.position.set(1.4, 0.7, -0.2);
  group.add(annex);
  const solar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 1.15), solarMat);
  solar.position.set(1.4, 1.24, -0.2);
  solar.rotation.x = 0.18;
  group.add(solar);

  setShadow(group);
  return group;
}

export function buildLandmarkTowerModel(
  height: number,
  colorHex: number,
  textures: ProceduralTextureSet,
): { group: THREE.Group; glassMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.68, metalness: 0.12 });
  const glassMat = new THREE.MeshStandardMaterial({
    map: textures.facadeLight,
    color: new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.35),
    emissive: 0xffffff,
    emissiveMap: textures.facadeEmissive,
    emissiveIntensity: 0.1,
    roughness: 0.32,
    metalness: 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.45 });

  // Stepped podium
  const podium = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.1, 3.3), baseMat);
  podium.position.y = 0.55;
  group.add(podium);

  // Main tower shaft
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.65, height, 2.35), glassMat);
  shaft.position.y = 1.1 + height * 0.5;
  group.add(shaft);

  // Crown collar
  const crown = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.25, 2.55), trimMat);
  crown.position.y = 1.1 + height + 0.12;
  group.add(crown);

  // Upper setback penthouse
  const ph = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.35), baseMat);
  ph.position.y = 1.1 + height + 0.68;
  group.add(ph);

  // Spire mast
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 1.4, 8), trimMat);
  spire.position.y = 1.1 + height + 1.8;
  group.add(spire);

  setShadow(group);
  return { group, glassMat };
}

export function buildBridgeModel(
  length: number,
  width: number,
  isBlocked: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: isBlocked ? 0x64748b : 0x475569, roughness: 0.78 });
  const steelMat = new THREE.MeshStandardMaterial({ color: isBlocked ? 0x991b1b : 0x334155, roughness: 0.42, metalness: 0.55 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });

  // Deck slightly raised above river
  const deck = new THREE.Mesh(new THREE.BoxGeometry(length, 0.36, width), deckMat);
  deck.position.y = 0.78;
  group.add(deck);

  // Concrete piers
  for (const offset of [-length * 0.28, length * 0.28]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, width * 0.92), pierMat);
    pier.position.set(offset, 0.22, 0);
    group.add(pier);
  }

  // Side steel rails & pylons
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.16, 0.12), steelMat);
    rail.position.set(0, 1.04, side * (width * 0.47));
    group.add(rail);
    for (const px of [-length * 0.22, length * 0.22]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), steelMat);
      pylon.position.set(px, 1.85, side * (width * 0.47));
      group.add(pylon);
    }
    const topChord = new THREE.Mesh(new THREE.BoxGeometry(length * 0.48, 0.14, 0.14), steelMat);
    topChord.position.set(0, 2.86, side * (width * 0.47));
    group.add(topChord);
  }

  if (isBlocked) {
    const barMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.55, width * 0.95), barMat);
    barrier.position.set(0, 1.25, 0);
    group.add(barrier);
    const whiteStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.18, width * 0.72),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
    );
    whiteStripe.position.set(0, 1.32, 0);
    group.add(whiteStripe);
  }

  setShadow(group);
  return group;
}

export interface UnitVisual {
  group: THREE.Group;
  beaconLeft: THREE.Mesh;
  beaconRight: THREE.Mesh;
}

export function buildUnitModel(type: UnitType): UnitVisual {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.15, metalness: 0.65 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.8 });

  const bodyColors: Record<UnitType, number> = {
    fire_truck: 0xdc2626,
    ambulance: 0xf8fafc,
    rescue_boat: 0x0284c7,
    sar_unit: 0xd97706,
  };
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColors[type],
    roughness: 0.35,
    metalness: type === 'rescue_boat' ? 0.25 : 0.35,
  });

  if (type === 'rescue_boat') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.38, 0.88), bodyMat);
    hull.position.y = 0.28;
    group.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.65, 4), bodyMat);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.scale.set(1, 1, 0.62);
    bow.position.set(1.0, 0.28, 0);
    group.add(bow);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.56), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
    cabin.position.set(-0.08, 0.62, 0);
    group.add(cabin);
    const pontoon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 1.5, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 }),
    );
    pontoon.rotation.z = Math.PI / 2;
    const p1 = pontoon.clone();
    p1.position.set(0, 0.22, 0.48);
    const p2 = pontoon.clone();
    p2.position.set(0, 0.22, -0.48);
    group.add(p1, p2);
  } else {
    const length = type === 'fire_truck' ? 1.85 : 1.55;
    const height = type === 'fire_truck' ? 0.72 : 0.68;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(length, 0.24, 0.88), darkMat);
    chassis.position.y = 0.26;
    group.add(chassis);

    const rearBody = new THREE.Mesh(new THREE.BoxGeometry(length * 0.68, height, 0.84), bodyMat);
    rearBody.position.set(-length * 0.16, 0.38 + height * 0.5, 0);
    group.add(rearBody);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(length * 0.34, height * 0.86, 0.8), bodyMat);
    cab.position.set(length * 0.32, 0.38 + height * 0.43, 0);
    group.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.72), glassMat);
    windshield.position.set(length * 0.49, 0.68, 0);
    group.add(windshield);

    if (type === 'fire_truck') {
      const ladder = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.28), chromeMat);
      ladder.position.set(-0.22, 1.18, 0);
      group.add(ladder);
    } else if (type === 'ambulance') {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(1.06, 0.14, 0.86),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }),
      );
      stripe.position.set(-0.22, 0.74, 0);
      group.add(stripe);
    } else if (type === 'sar_unit') {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.64), chromeMat);
      rack.position.set(-0.2, 1.12, 0);
      group.add(rack);
    }

    // 4 wheels
    const wheelGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12);
    for (const wx of [-length * 0.32, length * 0.28]) {
      for (const wz of [-0.44, 0.44]) {
        const wheel = new THREE.Mesh(wheelGeo, darkMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, 0.2, wz);
        group.add(wheel);
      }
    }
  }

  // Emergency roof beacons (left red / right blue)
  const beaconLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 }),
  );
  const beaconRight = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.9 }),
  );
  const beaconY = type === 'rescue_boat' ? 0.9 : 1.18;
  const beaconX = type === 'rescue_boat' ? -0.08 : 0.42;
  beaconLeft.position.set(beaconX, beaconY, -0.18);
  beaconRight.position.set(beaconX, beaconY, 0.18);
  group.add(beaconLeft, beaconRight);

  setShadow(group);
  return { group, beaconLeft, beaconRight };
}

export interface IncidentVisual {
  group: THREE.Group;
  type: IncidentType;
  animatedParts: THREE.Object3D[];
}

export function buildIncidentVisual(type: IncidentType, severity: number): IncidentVisual {
  const group = new THREE.Group();
  const scale = 0.8 + severity * 0.08;
  const animatedParts: THREE.Object3D[] = [];

  if (type === 'fire') {
    const outerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.85 * scale, 2.3 * scale, 8),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.0,
        transparent: true,
        opacity: 0.88,
      }),
    );
    outerFlame.position.y = 1.15 * scale;
    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.48 * scale, 1.5 * scale, 7),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xfacc15,
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.92,
      }),
    );
    innerFlame.position.y = 0.8 * scale;
    group.add(outerFlame, innerFlame);
    animatedParts.push(outerFlame, innerFlame);

    // Rising low-poly smoke puffs
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.62,
      roughness: 1.0,
    });
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 * scale + i * 0.14, 0), smokeMat);
      puff.position.set((i - 1) * 0.25, 2.6 * scale + i * 1.1, (i % 2 === 0 ? 1 : -1) * 0.15);
      puff.userData.baseY = puff.position.y;
      puff.userData.phase = i * 2.1;
      group.add(puff);
      animatedParts.push(puff);
    }
  } else if (type === 'flood') {
    const pool = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6 * scale, 2.8 * scale, 0.22, 24),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.62,
        roughness: 0.15,
      }),
    );
    pool.position.y = 0.12;
    group.add(pool);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.1 * scale, 0.12, 8, 28),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.85,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.25;
    group.add(ring);
    animatedParts.push(ring);
  } else if (type === 'earthquake') {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92, flatShading: true });
    for (let i = 0; i < 6; i++) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.45 + (i % 3) * 0.18, 0),
        rockMat,
      );
      const ang = (i / 6) * Math.PI * 2;
      rock.position.set(Math.cos(ang) * 1.1 * scale, 0.32, Math.sin(ang) * 1.0 * scale);
      rock.rotation.set(ang, ang * 0.6, 0.2);
      group.add(rock);
    }
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.62 * scale, 0),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.8 }),
    );
    beacon.position.y = 2.6;
    group.add(beacon);
    animatedParts.push(beacon);
  } else {
    // Accident
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 8), coneMat);
      cone.position.set(Math.cos(ang) * 1.0, 0.28, Math.sin(ang) * 1.0);
      group.add(cone);
    }
    const sign = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.54 * scale, 0),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.75 }),
    );
    sign.position.y = 2.2;
    group.add(sign);
    animatedParts.push(sign);
  }

  return { group, type, animatedParts };
}
