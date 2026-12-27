import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { StellarFallbackVisual } from './StellarFallbackVisual';

function hasWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

function OrbitalNodes() {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const nodePositions = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    const count = 14;
    for (let i = 0; i < count; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 1.9;
      pts.push([
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.sin(phi) * Math.sin(theta),
        r * Math.cos(phi),
      ]);
    }
    return pts;
  }, []);

  useFrame((_state, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.16;
      groupRef.current.rotation.x += delta * 0.05;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z -= delta * 0.12;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Core Smart Contract Polyhedron */}
      <mesh>
        <icosahedronGeometry args={[1.05, 1]} />
        <meshStandardMaterial
          color="#4f46e5"
          emissive="#312e81"
          emissiveIntensity={0.6}
          wireframe
        />
      </mesh>

      {/* Inner Solid Core */}
      <mesh>
        <octahedronGeometry args={[0.58, 0]} />
        <meshStandardMaterial
          color="#3b82f6"
          emissive="#1d4ed8"
          emissiveIntensity={0.75}
          metalness={0.5}
          roughness={0.25}
        />
      </mesh>

      {/* Orbital Stellar Ring */}
      <mesh ref={ringRef} rotation={[Math.PI / 3, 0.3, 0]}>
        <torusGeometry args={[1.95, 0.014, 12, 72]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.55} />
      </mesh>

      {/* Network Nodes */}
      {nodePositions.map((pos, idx) => (
        <mesh key={idx} position={pos}>
          <sphereGeometry args={[0.055, 10, 10]} />
          <meshBasicMaterial color={idx % 3 === 0 ? '#22d3ee' : '#818cf8'} />
        </mesh>
      ))}
    </group>
  );
}

export default function StellarNetwork3D() {
  const [canRender3D, setCanRender3D] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isSmall = window.innerWidth < 640;
    if (!reduced && !isSmall && hasWebGLSupport()) {
      setCanRender3D(true);
    }
  }, []);

  if (!canRender3D) {
    return <StellarFallbackVisual />;
  }

  return (
    <div className="w-full h-full min-h-[300px]" aria-label="Interactive 3D Stellar network visualization">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 5.2], fov: 42 }}
        gl={{ antialias: true, powerPreference: 'low-power' }}
      >
        <ambientLight intensity={0.6} />
        <pointLight position={[6, 6, 6]} intensity={1.4} color="#60a5fa" />
        <pointLight position={[-6, -4, -4]} intensity={0.9} color="#a78bfa" />
        <OrbitalNodes />
        <OrbitControls enableZoom={false} enablePan={false} autoRotate={false} />
      </Canvas>
    </div>
  );
}
