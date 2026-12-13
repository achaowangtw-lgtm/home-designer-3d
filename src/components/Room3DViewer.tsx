'use client';

import React, { Component, ReactNode, Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Environment, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useDesignerStore } from '@/store/useDesignerStore';
import { MATERIAL_CATALOG, getDesignStylePreset } from '@/data/catalog';
import {
  Corner,
  DesignStylePreset,
  MaterialCatalogItem,
  PlacedFurniture,
  Room,
  Wall,
} from '@/types/designer';
import { Eye, EyeOff, Camera, Sparkles, Layers } from 'lucide-react';

// Convert cm to Three.js meters (1 unit = 1 meter = 100 cm)
const S = 0.01;

function useProceduralPatternTexture(
  patternType: MaterialCatalogItem['patternType'],
  baseColorHex: string
): THREE.CanvasTexture | null {
  const texture = useMemo(() => {
    if (typeof document === 'undefined' || !patternType || patternType === 'solid') {
      return null;
    }

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = baseColorHex;
    ctx.fillRect(0, 0, size, size);

    if (patternType === 'wood') {
      // Wood planks with subtle grain variations
      const plankH = size / 4;
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(0, i * plankH, size, plankH);
        ctx.strokeStyle = 'rgba(0,0,0,0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, i * plankH);
        ctx.lineTo(size, i * plankH);
        ctx.stroke();

        // Staggered vertical plank joint
        const jointX = ((i * 97 + 60) % (size - 40)) + 20;
        ctx.beginPath();
        ctx.moveTo(jointX, i * plankH);
        ctx.lineTo(jointX, (i + 1) * plankH);
        ctx.stroke();
      }
    } else if (patternType === 'tile') {
      const step = size / 2;
      ctx.strokeStyle = 'rgba(100,116,139,0.28)';
      ctx.lineWidth = 3;
      for (let x = 0; x <= size; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, size);
        ctx.stroke();
      }
      for (let y = 0; y <= size; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
    } else if (patternType === 'tatami') {
      // Woven rush grass lines + dark indigo/charcoal tatami border
      ctx.strokeStyle = 'rgba(120,100,60,0.14)';
      ctx.lineWidth = 1;
      for (let y = 0; y < size; y += 4) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#3f4739';
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, size, size / 2);
      ctx.strokeRect(0, size / 2, size, size / 2);
    } else if (patternType === 'terrazzo') {
      // Taiwanese retro terrazzo stone chips (deterministic pseudo-random positions)
      const chipColors = ['#94a3b8', '#64748b', '#a88b70', '#cbd5e1', '#475569', '#d6b48c'];
      for (let i = 0; i < 95; i++) {
        const cx = ((i * 73 + 19) % 244) + 6;
        const cy = ((i * 131 + 37) % 244) + 6;
        const r = (i % 4) + 2;
        ctx.fillStyle = chipColors[i % chipColors.length];
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (patternType === 'concrete') {
      for (let i = 0; i < 120; i++) {
        const cx = (i * 89) % size;
        const cy = (i * 149) % size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(cx, cy, 14, 14);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.85, 0.85);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [patternType, baseColorHex]);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  return texture;
}

function RoomFloorMesh({
  room,
  corners,
  floorRoughness,
  isSelected,
  onSelect,
}: {
  room: Room;
  corners: Corner[];
  floorRoughness: number;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const mat = MATERIAL_CATALOG.find((m) => m.id === room.floorMaterialId);
  const floorColor = mat?.colorHex || '#D8B892';
  const patternTexture = useProceduralPatternTexture(mat?.patternType, floorColor);

  const geometry = useMemo(() => {
    const pts = room.cornerIds
      .map((id) => corners.find((c) => c.id === id))
      .filter((c): c is Corner => Boolean(c));
    if (pts.length < 3) return null;

    // Shape in 2D (x, -y) so when rotated -PI/2 around X it maps to (x, 0, y)
    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x * S, -pts[0].y * S);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i].x * S, -pts[i].y * S);
    }
    shape.closePath();

    return new THREE.ShapeGeometry(shape);
  }, [room.cornerIds, corners]);

  if (!geometry) return null;

  return (
    <mesh
      geometry={geometry}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.005, 0]}
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <meshStandardMaterial
        color={isSelected ? '#93c5fd' : patternTexture ? '#ffffff' : floorColor}
        map={isSelected ? null : patternTexture}
        roughness={mat?.patternType === 'tile' ? 0.35 : floorRoughness}
        metalness={0.05}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function RoomCeilingMesh({
  room,
  corners,
  ceilingHeightCm,
  displayMode,
  isSelected,
  onSelect,
}: {
  room: Room;
  corners: Corner[];
  ceilingHeightCm: number;
  displayMode: 'auto' | 'show' | 'hide';
  isSelected: boolean;
  onSelect: () => void;
}) {
  const mat =
    MATERIAL_CATALOG.find((m) => m.id === (room.ceilingMaterialId || 'ceiling_flat_white')) ||
    MATERIAL_CATALOG.find((m) => m.targetType === 'ceiling');

  const dropCm = room.ceilingDropCm ?? mat?.defaultDropCm ?? 12;
  const ceilingYM = Math.max(1.8, (ceilingHeightCm - dropCm) * S);

  const ceilingInfo = useMemo(() => {
    const pts = room.cornerIds
      .map((id) => corners.find((c) => c.id === id))
      .filter((c): c is Corner => Boolean(c));
    if (pts.length < 3) return null;

    // Shape in (x, y) rotated +PI/2 around X so its FrontSide normal points DOWNWARD (-Y)
    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x * S, pts[0].y * S);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i].x * S, pts[i].y * S);
    }
    shape.closePath();

    const xs = pts.map((p) => p.x * S);
    const zs = pts.map((p) => p.y * S);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;
    const spanX = Math.max(0.4, maxX - minX);
    const spanZ = Math.max(0.4, maxZ - minZ);

    return {
      geometry: new THREE.ShapeGeometry(shape),
      centerX,
      centerZ,
      spanX,
      spanZ,
    };
  }, [room.cornerIds, corners]);

  if (displayMode === 'hide' || !ceilingInfo) return null;

  const sideMode = displayMode === 'show' ? THREE.DoubleSide : THREE.FrontSide;
  const baseColor = isSelected ? '#bfdbfe' : mat?.colorHex || '#F7F5F0';
  const pattern = mat?.patternType || 'solid';

  // Compute grid positions for recessed LED downlights
  const areaM2 = ceilingInfo.spanX * ceilingInfo.spanZ;
  const lightsCount =
    typeof room.recessedLightsCount === 'number'
      ? Math.max(0, Math.min(20, room.recessedLightsCount))
      : Math.max(2, Math.min(12, Math.round((areaM2 / 3.3058) * 1.6)));

  const cols = Math.max(1, Math.round(Math.sqrt(lightsCount * (ceilingInfo.spanX / ceilingInfo.spanZ))));
  const rows = Math.max(1, Math.ceil(lightsCount / cols));
  const lightPositions: Array<[number, number]> = [];
  for (let r = 0; r < rows && lightPositions.length < lightsCount; r++) {
    for (let c = 0; c < cols && lightPositions.length < lightsCount; c++) {
      const lx =
        ceilingInfo.centerX -
        ceilingInfo.spanX * 0.34 +
        (cols > 1 ? (c / (cols - 1)) * ceilingInfo.spanX * 0.68 : ceilingInfo.spanX * 0.34);
      const lz =
        ceilingInfo.centerZ -
        ceilingInfo.spanZ * 0.34 +
        (rows > 1 ? (r / (rows - 1)) * ceilingInfo.spanZ * 0.68 : ceilingInfo.spanZ * 0.34);
      lightPositions.push([lx, lz]);
    }
  }

  return (
    <group>
      {/* Main Ceiling Plane (FrontSide faces downward so bird's-eye view sees straight through in 'auto' mode) */}
      <mesh
        geometry={ceilingInfo.geometry}
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, ceilingYM, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <meshStandardMaterial
          color={baseColor}
          roughness={0.88}
          side={sideMode}
        />
      </mesh>

      {/* Indirect Cove Lighting Strip */}
      {pattern === 'cove' && (
        <mesh
          position={[ceilingInfo.centerX, ceilingYM - 0.015, ceilingInfo.centerZ]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <ringGeometry
            args={[
              Math.min(ceilingInfo.spanX, ceilingInfo.spanZ) * 0.32,
              Math.min(ceilingInfo.spanX, ceilingInfo.spanZ) * 0.36,
              4,
            ]}
          />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fde68a"
            emissiveIntensity={1.6}
            side={sideMode}
          />
        </mesh>
      )}

      {/* Wood Slat Strips (Japanese / Chinese Ceiling) */}
      {pattern === 'slat' &&
        Array.from({ length: 6 }).map((_, idx) => {
          const offsetZ =
            ceilingInfo.centerZ -
            ceilingInfo.spanZ * 0.38 +
            (idx / 5) * ceilingInfo.spanZ * 0.76;
          return (
            <mesh
              key={`slat_${idx}`}
              position={[ceilingInfo.centerX, ceilingYM - 0.02, offsetZ]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[ceilingInfo.spanX * 0.82, 0.08]} />
              <meshStandardMaterial color="#8d6340" roughness={0.65} side={sideMode} />
            </mesh>
          );
        })}

      {/* Exposed Industrial Black Magnetic Track Rail */}
      {pattern === 'track' && (
        <mesh
          position={[ceilingInfo.centerX, ceilingYM - 0.02, ceilingInfo.centerZ]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[ceilingInfo.spanX * 0.72, 0.06]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} side={sideMode} />
        </mesh>
      )}

      {/* Recessed Glowing LED Downlights */}
      {lightPositions.map(([lx, lz], idx) => (
        <mesh
          key={`led_${idx}`}
          position={[lx, ceilingYM - 0.01, lz]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <circleGeometry args={[0.065, 16]} />
          <meshStandardMaterial
            color="#fffbeb"
            emissive="#fef08a"
            emissiveIntensity={1.8}
            side={sideMode}
          />
        </mesh>
      ))}
    </group>
  );
}

function WallMeshWithOpenings({
  wall,
  corners,
  ceilingHeightCm,
  cutawayMode,
  wallRoughness,
  doorTintHex,
  isSelected,
  onSelect,
}: {
  wall: Wall;
  corners: Corner[];
  ceilingHeightCm: number;
  cutawayMode: boolean;
  wallRoughness: number;
  doorTintHex: string;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const c1 = corners.find((c) => c.id === wall.startCornerId);
  const c2 = corners.find((c) => c.id === wall.endCornerId);
  if (!c1 || !c2) return null;

  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const wallLengthCm = Math.hypot(dx, dy);
  if (wallLengthCm < 1) return null;

  const angleY = -Math.atan2(dy, dx);
  const mat = MATERIAL_CATALOG.find((m) => m.id === wall.materialId);
  const wallColor = isSelected ? '#60a5fa' : mat?.colorHex || '#F7F5F0';
  const wallTexture = useProceduralPatternTexture(mat?.patternType, wallColor);

  // In cutaway mode, front/south outer walls are lowered to 90cm for easy viewing
  const isFrontOuterWall = c1.y >= 250 && c2.y >= 250;
  const effectiveHeightCm =
    cutawayMode && isFrontOuterWall ? 75 : ceilingHeightCm;
  const thicknessM = wall.thicknessCm * S;

  // Build segments along the wall to carve out doors and windows accurately
  const sortedOpenings = [...wall.openings].sort(
    (a, b) => a.offsetFromStartCm - b.offsetFromStartCm
  );

  const solidBlocks: Array<{
    key: string;
    centerOffsetCm: number;
    centerYCm: number;
    widthCm: number;
    heightCm: number;
  }> = [];

  let cursorCm = 0;
  for (const op of sortedOpenings) {
    const opStart = Math.max(cursorCm, op.offsetFromStartCm);
    const opEnd = Math.min(wallLengthCm, opStart + op.widthCm);

    // Full-height wall segment before this opening
    if (opStart > cursorCm) {
      const segW = opStart - cursorCm;
      solidBlocks.push({
        key: `pre_${op.id}`,
        centerOffsetCm: cursorCm + segW / 2,
        centerYCm: effectiveHeightCm / 2,
        widthCm: segW,
        heightCm: effectiveHeightCm,
      });
    }

    const actualOpW = Math.max(0, opEnd - opStart);
    if (actualOpW > 0) {
      // Bottom sill below window
      if (op.elevationCm > 0) {
        const sillH = Math.min(effectiveHeightCm, op.elevationCm);
        solidBlocks.push({
          key: `sill_${op.id}`,
          centerOffsetCm: opStart + actualOpW / 2,
          centerYCm: sillH / 2,
          widthCm: actualOpW,
          heightCm: sillH,
        });
      }

      // Top lintel above door/window
      const topBottom = op.elevationCm + op.heightCm;
      if (effectiveHeightCm > topBottom) {
        const lintelH = effectiveHeightCm - topBottom;
        solidBlocks.push({
          key: `lintel_${op.id}`,
          centerOffsetCm: opStart + actualOpW / 2,
          centerYCm: topBottom + lintelH / 2,
          widthCm: actualOpW,
          heightCm: lintelH,
        });
      }
    }

    cursorCm = opEnd;
  }

  // Remaining wall after last opening
  if (cursorCm < wallLengthCm) {
    const remW = wallLengthCm - cursorCm;
    solidBlocks.push({
      key: 'post_end',
      centerOffsetCm: cursorCm + remW / 2,
      centerYCm: effectiveHeightCm / 2,
      widthCm: remW,
      heightCm: effectiveHeightCm,
    });
  }

  return (
    <group
      position={[c1.x * S, 0, c1.y * S]}
      rotation={[0, angleY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {solidBlocks.map((b) => (
        <mesh
          key={b.key}
          position={[b.centerOffsetCm * S, b.centerYCm * S, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[b.widthCm * S, b.heightCm * S, thicknessM]} />
          <meshStandardMaterial
            color={isSelected ? '#60a5fa' : wallTexture ? '#ffffff' : wallColor}
            map={isSelected ? null : wallTexture}
            roughness={wallRoughness}
          />
        </mesh>
      ))}

      {/* Render Door Panels & Window Glass */}
      {!(cutawayMode && isFrontOuterWall) &&
        sortedOpenings.map((op) => {
          const cx = (op.offsetFromStartCm + op.widthCm / 2) * S;
          const cy = (op.elevationCm + op.heightCm / 2) * S;
          const w = op.widthCm * S;
          const h = op.heightCm * S;

          if (op.type === 'window') {
            return (
              <group key={`win_mesh_${op.id}`} position={[cx, cy, 0]}>
                {/* Window frame */}
                <mesh>
                  <boxGeometry args={[w, h, thicknessM * 1.05]} />
                  <meshStandardMaterial
                    color="#334155"
                    wireframe={false}
                    transparent
                    opacity={0.18}
                  />
                </mesh>
                {/* Glass pane */}
                <mesh>
                  <boxGeometry args={[w - 0.06, h - 0.06, 0.02]} />
                  <meshPhysicalMaterial
                    color="#bae6fd"
                    transparent
                    opacity={0.45}
                    roughness={0.1}
                    transmission={0.5}
                  />
                </mesh>
              </group>
            );
          }

          // Door frame & wooden leaf slightly ajar
          return (
            <group key={`door_mesh_${op.id}`} position={[cx, cy, 0]}>
              <mesh position={[0, 0, 0]} castShadow>
                <boxGeometry args={[w - 0.04, h - 0.02, 0.045]} />
                <meshStandardMaterial color={doorTintHex} roughness={0.6} />
              </mesh>
              {/* Door Handle */}
              <mesh position={[w * 0.35, 0, 0.04]}>
                <sphereGeometry args={[0.025, 12, 12]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.2} />
              </mesh>
            </group>
          );
        })}
    </group>
  );
}

class GlbErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function CustomGlbModelInner({
  url,
  w,
  h,
  d,
}: {
  url: string;
  w: number;
  h: number;
  d: number;
}) {
  const gltf = useGLTF(url);
  const normalizedScene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const sx = size.x > 0.001 ? w / size.x : 1;
    const sy = size.y > 0.001 ? h / size.y : 1;
    const sz = size.z > 0.001 ? d / size.z : 1;
    const uniformScale = Math.min(sx, sy, sz);

    clone.scale.setScalar(uniformScale);
    clone.position.set(
      -center.x * uniformScale,
      -box.min.y * uniformScale,
      -center.z * uniformScale
    );
    return clone;
  }, [gltf.scene, w, h, d]);

  return <primitive object={normalizedScene} />;
}

function ParametricFurnitureMesh({
  item,
  stylePreset,
  isSelected,
  onSelect,
}: {
  item: PlacedFurniture;
  stylePreset: DesignStylePreset | null;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const w = item.dimensionsCm.width * S;
  const d = item.dimensionsCm.depth * S;
  const h = item.dimensionsCm.height * S;
  const rotY = -(item.rotationYDeg * Math.PI) / 180;
  const woodAccent = stylePreset?.scene3D.woodTintHex || '#b08968';
  const metalAccent = stylePreset?.scene3D.metalAccentHex || '#334155';

  return (
    <group
      position={[item.position.x * S, 0, item.position.z * S]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Selection Highlight Ring on Floor */}
      {isSelected && (
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w + 0.16, d + 0.16]} />
          <meshBasicMaterial color="#2563eb" transparent opacity={0.35} />
        </mesh>
      )}

      {item.shapeType === 'sofa' && (
        <group>
          {/* Base Seat */}
          <mesh position={[0, h * 0.25, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.45, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.85} />
          </mesh>
          {/* Backrest */}
          <mesh position={[0, h * 0.65, -d * 0.38]} castShadow>
            <boxGeometry args={[w, h * 0.65, d * 0.24]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.85} />
          </mesh>
          {/* Left & Right Armrests */}
          <mesh position={[-w * 0.44, h * 0.48, 0]} castShadow>
            <boxGeometry args={[w * 0.12, h * 0.55, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.85} />
          </mesh>
          <mesh position={[w * 0.44, h * 0.48, 0]} castShadow>
            <boxGeometry args={[w * 0.12, h * 0.55, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.85} />
          </mesh>
        </group>
      )}

      {item.shapeType === 'bed' && (
        <group>
          {/* Wooden Bed Frame */}
          <mesh position={[0, h * 0.18, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.32, d]} />
            <meshStandardMaterial color={woodAccent} roughness={0.65} />
          </mesh>
          {/* Mattress */}
          <mesh position={[0, h * 0.38, d * 0.04]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.94, h * 0.24, d * 0.88]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.8} />
          </mesh>
          {/* Headboard */}
          <mesh position={[0, h * 0.55, -d * 0.45]} castShadow>
            <boxGeometry args={[w, h * 0.9, d * 0.1]} />
            <meshStandardMaterial color={woodAccent} roughness={0.7} />
          </mesh>
          {/* Two Pillows */}
          <mesh position={[-w * 0.23, h * 0.54, -d * 0.28]} castShadow>
            <boxGeometry args={[w * 0.34, h * 0.1, d * 0.18]} />
            <meshStandardMaterial color="#ffffff" roughness={0.75} />
          </mesh>
          <mesh position={[w * 0.23, h * 0.54, -d * 0.28]} castShadow>
            <boxGeometry args={[w * 0.34, h * 0.1, d * 0.18]} />
            <meshStandardMaterial color="#ffffff" roughness={0.75} />
          </mesh>
        </group>
      )}

      {(item.shapeType === 'table' || item.shapeType === 'desk') && (
        <group>
          {/* Tabletop */}
          <mesh position={[0, h - 0.03, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.06, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.55} />
          </mesh>
          {/* 4 Legs */}
          {[
            [-w * 0.44, -d * 0.42],
            [w * 0.44, -d * 0.42],
            [-w * 0.44, d * 0.42],
            [w * 0.44, d * 0.42],
          ].map(([lx, lz], idx) => (
            <mesh key={idx} position={[lx, h / 2, lz]} castShadow>
              <cylinderGeometry args={[0.025, 0.02, h, 10]} />
              <meshStandardMaterial color={metalAccent} metalness={0.4} roughness={0.5} />
            </mesh>
          ))}
        </group>
      )}

      {(item.shapeType === 'wardrobe' || item.shapeType === 'tv_stand') && (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.5} />
          </mesh>
          {/* Door seam line */}
          <mesh position={[0, h / 2, d / 2 + 0.005]}>
            <boxGeometry args={[0.015, h * 0.92, 0.01]} />
            <meshStandardMaterial color="#64748b" />
          </mesh>
        </group>
      )}

      {item.shapeType === 'bookshelf' && (
        <group>
          {/* Back panel */}
          <mesh position={[0, h / 2, -d / 2 + 0.015]} castShadow receiveShadow>
            <boxGeometry args={[w, h, 0.03]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.65} />
          </mesh>
          {/* Left & Right side frames */}
          <mesh position={[-w / 2 + 0.02, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.04, h, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.6} />
          </mesh>
          <mesh position={[w / 2 - 0.02, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.04, h, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.6} />
          </mesh>
          {/* Horizontal shelves (bottom, 4 middle shelves, top) */}
          {[0.02, h * 0.22, h * 0.42, h * 0.62, h * 0.81, h - 0.02].map((sy, idx) => (
            <mesh key={idx} position={[0, sy, 0]} castShadow receiveShadow>
              <boxGeometry args={[w - 0.04, 0.035, d]} />
              <meshStandardMaterial color={item.colorHex} roughness={0.6} />
            </mesh>
          ))}
          {/* Decorative book clusters */}
          <mesh position={[-w * 0.24, h * 0.51, 0.02]} castShadow>
            <boxGeometry args={[w * 0.22, h * 0.14, d * 0.65]} />
            <meshStandardMaterial color="#475569" roughness={0.8} />
          </mesh>
          <mesh position={[w * 0.2, h * 0.71, 0.02]} castShadow>
            <boxGeometry args={[w * 0.18, h * 0.14, d * 0.65]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.8} />
          </mesh>
        </group>
      )}

      {item.shapeType === 'cabinet' && (
        <group>
          {/* Main cabinet body */}
          <mesh position={[0, (h - 0.04) / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h - 0.04, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.5} />
          </mesh>
          {/* Countertop surface */}
          <mesh position={[0, h - 0.02, 0]} castShadow receiveShadow>
            <boxGeometry args={[w + 0.03, 0.04, d + 0.03]} />
            <meshStandardMaterial color={woodAccent} roughness={0.45} />
          </mesh>
          {/* Two vertical door seam lines & handles */}
          {[-w / 6, w / 6].map((sx, idx) => (
            <mesh key={idx} position={[sx, (h - 0.04) / 2, d / 2 + 0.005]}>
              <boxGeometry args={[0.012, h * 0.84, 0.01]} />
              <meshStandardMaterial color="#64748b" />
            </mesh>
          ))}
          {[-w / 3, 0, w / 3].map((hx, idx) => (
            <mesh key={idx} position={[hx, h * 0.65, d / 2 + 0.015]}>
              <boxGeometry args={[0.06, 0.015, 0.02]} />
              <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.3} />
            </mesh>
          ))}
        </group>
      )}

      {item.shapeType === 'l_kitchen' && (() => {
        const armD = Math.min(0.65, d * 0.45);
        const armW = Math.min(0.65, w * 0.4);
        const sideLen = Math.max(0.2, d - armD);
        const counterH = 0.05;
        const baseH = Math.max(0.2, h - counterH);

        return (
          <group>
            {/* Horizontal base cabinet */}
            <mesh position={[0, baseH / 2, -d / 2 + armD / 2]} castShadow receiveShadow>
              <boxGeometry args={[w, baseH, armD]} />
              <meshStandardMaterial color={item.colorHex} roughness={0.5} />
            </mesh>
            {/* Horizontal countertop */}
            <mesh position={[0, baseH + counterH / 2, -d / 2 + armD / 2]} castShadow receiveShadow>
              <boxGeometry args={[w + 0.02, counterH, armD + 0.02]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.25} />
            </mesh>

            {/* Vertical L-wing base cabinet */}
            <mesh
              position={[-w / 2 + armW / 2, baseH / 2, -d / 2 + armD + sideLen / 2]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[armW, baseH, sideLen]} />
              <meshStandardMaterial color={item.colorHex} roughness={0.5} />
            </mesh>
            {/* Vertical L-wing countertop */}
            <mesh
              position={[-w / 2 + armW / 2, baseH + counterH / 2, -d / 2 + armD + sideLen / 2]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[armW + 0.02, counterH, sideLen + 0.02]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.25} />
            </mesh>

            {/* Stainless sink basin & faucet */}
            <mesh position={[w * 0.15, h + 0.005, -d / 2 + armD / 2]}>
              <boxGeometry args={[Math.min(0.55, w * 0.25), 0.015, armD * 0.65]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.25} />
            </mesh>
            <mesh position={[w * 0.15, h + 0.12, -d / 2 + 0.08]}>
              <cylinderGeometry args={[0.015, 0.02, 0.24, 10]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
            </mesh>

            {/* Two-burner cooktop on vertical wing */}
            <mesh position={[-w / 2 + armW / 2, h + 0.008, -d / 2 + armD + sideLen * 0.5]}>
              <boxGeometry args={[armW * 0.68, 0.015, Math.min(0.65, sideLen * 0.65)]} />
              <meshStandardMaterial color="#1e293b" roughness={0.2} metalness={0.3} />
            </mesh>

            {/* Upper wall cabinet */}
            <mesh position={[w * 0.1, h + 0.85, -d / 2 + 0.17]} castShadow>
              <boxGeometry args={[w * 0.72, 0.65, 0.34]} />
              <meshStandardMaterial color={item.colorHex} roughness={0.55} />
            </mesh>
          </group>
        );
      })()}

      {item.shapeType === 'fridge' && (
        <group>
          {/* Main refrigerator body */}
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={item.colorHex} metalness={0.35} roughness={0.35} />
          </mesh>
          {/* Horizontal freezer/fridge split seam */}
          <mesh position={[0, h * 0.34, d / 2 + 0.006]}>
            <boxGeometry args={[w * 0.96, 0.015, 0.01]} />
            <meshStandardMaterial color="#475569" />
          </mesh>
          {/* Vertical French-door split seam on upper section */}
          <mesh position={[0, h * 0.67, d / 2 + 0.006]}>
            <boxGeometry args={[0.015, h * 0.62, 0.01]} />
            <meshStandardMaterial color="#475569" />
          </mesh>
          {/* Left & Right upper handles */}
          <mesh position={[-0.04, h * 0.62, d / 2 + 0.02]}>
            <boxGeometry args={[0.02, h * 0.28, 0.025]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
          </mesh>
          <mesh position={[0.04, h * 0.62, d / 2 + 0.02]}>
            <boxGeometry args={[0.02, h * 0.28, 0.025]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      )}

      {item.shapeType === 'tv' && (() => {
        const standBaseY = 0.50; // Elevated to sit atop standard 50cm TV cabinet or wall-mounted height
        const screenH = Math.max(0.45, h * 0.88);
        const screenY = standBaseY + 0.06 + screenH / 2;
        return (
          <group>
            {/* Stand foot & neck */}
            <mesh position={[0, standBaseY + 0.015, 0]} castShadow>
              <boxGeometry args={[w * 0.38, 0.03, Math.min(d, 0.22)]} />
              <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
            </mesh>
            <mesh position={[0, standBaseY + 0.05, -0.02]}>
              <boxGeometry args={[0.08, 0.08, 0.05]} />
              <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
            </mesh>
            {/* Ultra-slim TV outer bezel */}
            <mesh position={[0, screenY, 0]} castShadow>
              <boxGeometry args={[w, screenH, 0.05]} />
              <meshStandardMaterial color={item.colorHex} roughness={0.4} metalness={0.2} />
            </mesh>
            {/* Glossy display screen surface */}
            <mesh position={[0, screenY, 0.027]}>
              <planeGeometry args={[w * 0.96, screenH * 0.93]} />
              <meshStandardMaterial color="#090d16" roughness={0.12} metalness={0.65} />
            </mesh>
          </group>
        );
      })()}

      {item.shapeType === 'washer' && (
        <group>
          {/* Washer cabinet body */}
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.4} />
          </mesh>
          {/* Top control panel strip */}
          <mesh position={[0, h * 0.9, d / 2 + 0.008]}>
            <boxGeometry args={[w * 0.92, h * 0.12, 0.015]} />
            <meshStandardMaterial color="#334155" roughness={0.35} />
          </mesh>
          {/* Control dial */}
          <mesh position={[0, h * 0.9, d / 2 + 0.022]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.02, 16]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.25} />
          </mesh>
          {/* Chrome door ring */}
          <mesh position={[0, h * 0.44, d / 2 + 0.012]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[Math.min(w, h) * 0.31, Math.min(w, h) * 0.31, 0.02, 24]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.75} roughness={0.25} />
          </mesh>
          {/* Dark tinted glass porthole */}
          <mesh position={[0, h * 0.44, d / 2 + 0.02]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[Math.min(w, h) * 0.24, Math.min(w, h) * 0.24, 0.015, 24]} />
            <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.4} />
          </mesh>
        </group>
      )}

      {item.shapeType === 'ac' && (() => {
        const mountY = 2.18; // Wall-mounted height near ceiling (218cm)
        return (
          <group position={[0, mountY, 0]}>
            {/* Main indoor AC unit body */}
            <mesh position={[0, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h, d]} />
              <meshStandardMaterial color={item.colorHex} roughness={0.28} metalness={0.08} />
            </mesh>
            {/* Front bottom airflow outlet & louver */}
            <mesh position={[0, -h * 0.3, d / 2 + 0.005]}>
              <boxGeometry args={[w * 0.88, h * 0.22, 0.015]} />
              <meshStandardMaterial color="#334155" roughness={0.4} />
            </mesh>
            <mesh position={[0, -h * 0.36, d / 2 + 0.02]} rotation={[0.35, 0, 0]}>
              <boxGeometry args={[w * 0.86, 0.025, 0.035]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
            </mesh>
            {/* Subtle LED temperature indicator */}
            <mesh position={[w * 0.34, h * 0.08, d / 2 + 0.006]}>
              <boxGeometry args={[0.06, 0.022, 0.006]} />
              <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={1.2} />
            </mesh>
          </group>
        );
      })()}

      {item.shapeType === 'massage_chair' && (
        <group>
          {/* Base chassis */}
          <mesh position={[0, h * 0.1, -d * 0.04]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.86, h * 0.2, d * 0.72]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.25} />
          </mesh>
          {/* Cushioned seat */}
          <mesh position={[0, h * 0.27, 0.02 * d]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.66, h * 0.16, d * 0.44]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.55} metalness={0.05} />
          </mesh>
          {/* Reclined backrest */}
          <mesh position={[0, h * 0.62, -d * 0.28]} rotation={[-0.24, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.68, h * 0.66, d * 0.18]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.55} metalness={0.05} />
          </mesh>
          {/* Headrest pillow */}
          <mesh position={[0, h * 0.86, -d * 0.27]} rotation={[-0.24, 0, 0]} castShadow>
            <boxGeometry args={[w * 0.44, h * 0.15, d * 0.1]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.65} />
          </mesh>
          {/* Left & right wrap-around side shell & armrests */}
          <mesh position={[-w * 0.41, h * 0.42, -d * 0.06]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.16, h * 0.5, d * 0.68]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.42} metalness={0.12} />
          </mesh>
          <mesh position={[w * 0.41, h * 0.42, -d * 0.06]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.16, h * 0.5, d * 0.68]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.42} metalness={0.12} />
          </mesh>
          {/* Shoulder airbag bolsters */}
          <mesh position={[-w * 0.34, h * 0.72, -d * 0.22]} rotation={[-0.2, 0, 0.12]} castShadow>
            <boxGeometry args={[w * 0.12, h * 0.24, d * 0.16]} />
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </mesh>
          <mesh position={[w * 0.34, h * 0.72, -d * 0.22]} rotation={[-0.2, 0, -0.12]} castShadow>
            <boxGeometry args={[w * 0.12, h * 0.24, d * 0.16]} />
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </mesh>
          {/* Angled calf/legrest & twin foot massage wells */}
          <mesh position={[-w * 0.17, h * 0.19, d * 0.34]} rotation={[0.38, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.28, h * 0.34, d * 0.22]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.52} />
          </mesh>
          <mesh position={[w * 0.17, h * 0.19, d * 0.34]} rotation={[0.38, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.28, h * 0.34, d * 0.22]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.52} />
          </mesh>
          {/* Right armrest quick-control LED panel */}
          <mesh position={[w * 0.41, h * 0.68, d * 0.12]}>
            <boxGeometry args={[w * 0.09, 0.02, d * 0.12]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.9} />
          </mesh>
        </group>
      )}

      {item.shapeType === 'curtain' && (() => {
        const pleatCountPerSide = 5;
        const sideWidth = w * 0.28;
        const pleatWidth = sideWidth / pleatCountPerSide;
        return (
          <group>
            {/* Top metallic curtain rod */}
            <mesh position={[0, h - 0.04, -d * 0.12]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.016, 0.016, w + 0.12, 12]} />
              <meshStandardMaterial color="#475569" roughness={0.3} metalness={0.7} />
            </mesh>
            {/* Rod decorative finials */}
            <mesh position={[-w / 2 - 0.07, h - 0.04, -d * 0.12]}>
              <sphereGeometry args={[0.028, 12, 12]} />
              <meshStandardMaterial color="#334155" roughness={0.28} metalness={0.75} />
            </mesh>
            <mesh position={[w / 2 + 0.07, h - 0.04, -d * 0.12]}>
              <sphereGeometry args={[0.028, 12, 12]} />
              <meshStandardMaterial color="#334155" roughness={0.28} metalness={0.75} />
            </mesh>
            {/* Inner translucent sheer white curtain */}
            <mesh position={[0, (h - 0.06) / 2, -d * 0.24]}>
              <boxGeometry args={[w * 0.94, h - 0.08, 0.018]} />
              <meshStandardMaterial color="#ffffff" roughness={0.9} transparent opacity={0.45} />
            </mesh>
            {/* Left pleated blackout drape */}
            {Array.from({ length: pleatCountPerSide }).map((_, idx) => {
              const x = -w / 2 + pleatWidth * (idx + 0.5);
              const zOffset = (idx % 2 === 0 ? 0.022 : -0.022) + d * 0.12;
              return (
                <mesh key={`curtain-l-${idx}`} position={[x, (h - 0.05) / 2, zOffset]} castShadow receiveShadow>
                  <boxGeometry args={[pleatWidth * 1.15, h - 0.05, Math.max(0.05, d * 0.36)]} />
                  <meshStandardMaterial color={item.colorHex} roughness={0.86} />
                </mesh>
              );
            })}
            {/* Right pleated blackout drape */}
            {Array.from({ length: pleatCountPerSide }).map((_, idx) => {
              const x = w / 2 - sideWidth + pleatWidth * (idx + 0.5);
              const zOffset = (idx % 2 === 0 ? 0.022 : -0.022) + d * 0.12;
              return (
                <mesh key={`curtain-r-${idx}`} position={[x, (h - 0.05) / 2, zOffset]} castShadow receiveShadow>
                  <boxGeometry args={[pleatWidth * 1.15, h - 0.05, Math.max(0.05, d * 0.36)]} />
                  <meshStandardMaterial color={item.colorHex} roughness={0.86} />
                </mesh>
              );
            })}
          </group>
        );
      })()}

      {item.shapeType === 'custom_glb' && (
        item.modelUrl ? (
          <GlbErrorBoundary
            fallback={
              <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[w, h, d]} />
                <meshStandardMaterial color={item.colorHex} roughness={0.5} />
              </mesh>
            }
          >
            <Suspense
              fallback={
                <mesh position={[0, h / 2, 0]}>
                  <boxGeometry args={[w, h, d]} />
                  <meshStandardMaterial color="#94a3b8" wireframe />
                </mesh>
              }
            >
              <CustomGlbModelInner url={item.modelUrl} w={w} h={h} d={d} />
            </Suspense>
          </GlbErrorBoundary>
        ) : (
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.5} />
          </mesh>
        )
      )}

      {item.shapeType === 'plant' && (
        <group>
          {/* Pot */}
          <mesh position={[0, h * 0.18, 0]} castShadow>
            <cylinderGeometry args={[w * 0.35, w * 0.25, h * 0.35, 16]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
          </mesh>
          {/* Foliage */}
          <mesh position={[0, h * 0.65, 0]} castShadow>
            <sphereGeometry args={[w * 0.55, 16, 16]} />
            <meshStandardMaterial color={item.colorHex} roughness={0.8} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export default function Room3DViewer() {
  const {
    corners,
    walls,
    rooms,
    furnitures,
    ceilingHeightCm,
    designStyle,
    selectedElement,
    setSelectedElement,
  } = useDesignerStore();

  const [cutawayMode, setCutawayMode] = useState(true);
  const [ceilingDisplayMode, setCeilingDisplayMode] = useState<'auto' | 'show' | 'hide'>('auto');
  const [cameraPreset, setCameraPreset] = useState<'bird' | 'interior'>('bird');
  const stylePreset = getDesignStylePreset(designStyle);
  const scene3D = stylePreset?.scene3D || {
    backgroundHex: '#0f172a',
    ambientColor: '#ffffff',
    ambientIntensity: 0.65,
    sunColor: '#ffffff',
    sunIntensity: 1.35,
    woodTintHex: '#b4835b',
    metalAccentHex: '#334155',
    wallRoughness: 0.85,
    floorRoughness: 0.65,
  };

  return (
    <div className="relative w-full h-full bg-gradient-to-b from-slate-900 via-slate-800 to-slate-900 overflow-hidden select-none">
      {/* Top Floating Badge & 3D View Controls */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 bg-slate-900/80 backdrop-blur px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-100">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-400"></span>
          <span>3D 即時空間渲染 (左鍵旋轉 / 右鍵平移 / 點擊物件換材質)</span>
        </div>

        {stylePreset && (
          <div className="flex items-center gap-1.5 bg-slate-900/85 backdrop-blur px-2.5 py-1.5 rounded-lg border border-amber-400/50 text-xs font-bold text-amber-300">
            <Sparkles className="w-3.5 h-3.5" />
            <span>風格：{stylePreset.name}</span>
          </div>
        )}

        <button
          onClick={() => setCutawayMode(!cutawayMode)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${cutawayMode
              ? 'bg-blue-600/90 text-white border-blue-500'
              : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:bg-slate-800'
            }`}
          title="前牆半高剖面模式，方便從外部看清楚室內擺設"
        >
          {cutawayMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{cutawayMode ? '前牆剖面透視：開' : '全高封閉牆體'}</span>
        </button>

        <button
          onClick={() =>
            setCeilingDisplayMode((m) =>
              m === 'auto' ? 'show' : m === 'show' ? 'hide' : 'auto'
            )
          }
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
            ceilingDisplayMode === 'show'
              ? 'bg-cyan-600/90 text-white border-cyan-500'
              : ceilingDisplayMode === 'auto'
              ? 'bg-slate-900/80 text-cyan-300 border-cyan-700/70 hover:bg-slate-800'
              : 'bg-slate-900/80 text-slate-400 border-slate-700 hover:bg-slate-800'
          }`}
          title="自動透視：俯視時不擋視線，拉低視角仰視室內時呈現天花板與嵌燈"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>
            天花板：
            {ceilingDisplayMode === 'auto'
              ? '自動透視'
              : ceilingDisplayMode === 'show'
              ? '全顯示'
              : '隱藏'}
          </span>
        </button>

        <button
          onClick={() =>
            setCameraPreset((p) => (p === 'bird' ? 'interior' : 'bird'))
          }
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/80 text-slate-200 border border-slate-700 hover:bg-slate-800"
        >
          <Camera className="w-3.5 h-3.5 text-amber-400" />
          <span>{cameraPreset === 'bird' ? '視角：娃娃屋鳥瞰' : '視角：室內低角度'}</span>
        </button>
      </div>

      <Canvas
        shadows
        gl={{ preserveDrawingBuffer: true }}
        camera={{
          position: cameraPreset === 'bird' ? [0, 8.2, 8.8] : [-1.5, 2.2, 4.2],
          fov: 45,
        }}
        onPointerMissed={() => setSelectedElement(null)}
      >
        <color attach="background" args={[scene3D.backgroundHex]} />
        <ambientLight color={scene3D.ambientColor} intensity={scene3D.ambientIntensity} />
        <directionalLight
          castShadow
          position={[6, 12, 8]}
          color={scene3D.sunColor}
          intensity={scene3D.sunIntensity}
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />
        <Environment preset="apartment" />

        {/* Ground Base Grid */}
        <gridHelper args={[20, 20, '#334155', '#1e293b']} position={[0, -0.01, 0]} />

        {/* Rooms Floor */}
        {rooms.map((room) => (
          <RoomFloorMesh
            key={room.id}
            room={room}
            corners={corners}
            floorRoughness={scene3D.floorRoughness}
            isSelected={
              selectedElement?.type === 'room' && selectedElement.id === room.id
            }
            onSelect={() => setSelectedElement({ type: 'room', id: room.id })}
          />
        ))}

        {/* Rooms Ceiling & Recessed/Cove/Slat/Track Lighting */}
        {rooms.map((room) => (
          <RoomCeilingMesh
            key={`ceil_${room.id}`}
            room={room}
            corners={corners}
            ceilingHeightCm={ceilingHeightCm}
            displayMode={ceilingDisplayMode}
            isSelected={
              selectedElement?.type === 'room' && selectedElement.id === room.id
            }
            onSelect={() => setSelectedElement({ type: 'room', id: room.id })}
          />
        ))}

        {/* Walls with Door & Window Cutouts */}
        {walls.map((wall) => (
          <WallMeshWithOpenings
            key={wall.id}
            wall={wall}
            corners={corners}
            ceilingHeightCm={ceilingHeightCm}
            cutawayMode={cutawayMode}
            wallRoughness={scene3D.wallRoughness}
            doorTintHex={scene3D.woodTintHex}
            isSelected={
              selectedElement?.type === 'wall' && selectedElement.id === wall.id
            }
            onSelect={() => setSelectedElement({ type: 'wall', id: wall.id })}
          />
        ))}

        {/* 3D Placed Furnitures */}
        {furnitures.map((item) => (
          <ParametricFurnitureMesh
            key={item.instanceId}
            item={item}
            stylePreset={stylePreset}
            isSelected={
              selectedElement?.type === 'furniture' &&
              selectedElement.id === item.instanceId
            }
            onSelect={() =>
              setSelectedElement({ type: 'furniture', id: item.instanceId })
            }
          />
        ))}

        <ContactShadows
          position={[0, 0.002, 0]}
          opacity={0.4}
          scale={15}
          blur={1.8}
          far={4}
        />

        <OrbitControls
          makeDefault
          target={[0, 0.8, 0]}
          maxPolarAngle={Math.PI * 0.62}
          minDistance={2}
          maxDistance={18}
        />
      </Canvas>
    </div>
  );
}

