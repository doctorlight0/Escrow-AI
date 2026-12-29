import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, OrbitControls, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { StellarFallbackVisual, type StellarVisualVariant } from './StellarFallbackVisual';

type SceneVariant = StellarVisualVariant;

interface StellarNetwork3DProps {
  variant?: SceneVariant;
  progress?: number;
  className?: string;
}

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

function useSceneEnvironment() {
  const [env, setEnv] = useState<{
    ready: boolean;
    webgl: boolean;
    reducedMotion: boolean;
    lowPower: boolean;
  }>({ ready: false, webgl: false, reducedMotion: false, lowPower: true });

  useEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const lowPower =
      window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;
    setEnv({ ready: true, webgl: hasWebGLSupport(), reducedMotion, lowPower });
  }, []);

  return env;
}

function useInView<T extends HTMLElement>(ref: React.RefObject<T>, enabled: boolean) {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined' || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setInView(entry.isIntersecting);
      },
      { rootMargin: '120px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, enabled]);
  return inView;
}

function Starfield({ count }: { count: number }) {
  const pointsRef = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 6 + Math.random() * 7;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      arr[i * 3 + 2] = r * Math.cos(phi);
    }
    return arr;
  }, [count]);

  useFrame((_state, delta) => {
    if (pointsRef.current) {
      pointsRef.current.rotation.y += delta * 0.018;
      pointsRef.current.rotation.x += delta * 0.005;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={positions.length / 3}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        size={0.045}
        color="#a5b4fc"
        transparent
        opacity={0.55}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function ProgressRing({ progress }: { progress: number }) {
  const p = Math.max(0.001, Math.min(1, progress));
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[2.18, 0.03, 12, 120, Math.PI * 2 * p]} />
      <meshBasicMaterial color="#22d3ee" transparent opacity={0.9} />
    </mesh>
  );
}

function OrbitalNodes({
  count,
  progress,
  highlight = true,
}: {
  count: number;
  progress?: number;
  highlight?: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);

  const nodes = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < count; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 2.35;
      pts.push([
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.sin(phi) * Math.sin(theta),
        r * Math.cos(phi),
      ]);
    }
    return pts;
  }, [count]);

  useFrame((_state, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.1;
      groupRef.current.rotation.x -= delta * 0.02;
    }
  });

  return (
    <group ref={groupRef}>
      {nodes.map((pos, idx) => {
        const active =
          typeof progress === 'number'
            ? idx / nodes.length < progress
            : highlight && idx % 3 === 0;
        const color = !highlight && typeof progress !== 'number'
          ? '#64748b'
          : active
            ? '#22d3ee'
            : '#818cf8';
        const size = typeof progress === 'number' && active ? 0.075 : 0.055;
        return (
          <group key={idx} position={pos}>
            <mesh>
              <sphereGeometry args={[size, 12, 12]} />
              <meshBasicMaterial color={color} />
            </mesh>
            <mesh>
              <sphereGeometry args={[size * 2.4, 10, 10]} />
              <meshBasicMaterial color={color} transparent opacity={0.12} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function CoreObject() {
  const innerRef = useRef<THREE.Mesh>(null);
  useFrame((_state, delta) => {
    if (innerRef.current) {
      innerRef.current.rotation.y += delta * 0.25;
      innerRef.current.rotation.x += delta * 0.12;
    }
  });
  return (
    <group>
      {/* Soft halo */}
      <mesh>
        <sphereGeometry args={[1.5, 24, 24]} />
        <meshBasicMaterial color="#4338ca" transparent opacity={0.08} />
      </mesh>
      {/* Outer wireframe icosahedron */}
      <mesh>
        <icosahedronGeometry args={[1.08, 1]} />
        <meshStandardMaterial
          color="#4f46e5"
          emissive="#312e81"
          emissiveIntensity={0.75}
          wireframe
        />
      </mesh>
      {/* Inner solid core */}
      <mesh ref={innerRef}>
        <octahedronGeometry args={[0.62, 0]} />
        <meshStandardMaterial
          color="#3b82f6"
          emissive="#1d4ed8"
          emissiveIntensity={1.1}
          metalness={0.65}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}

function OrbitalRings({ progress }: { progress?: number }) {
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  useFrame((_state, delta) => {
    const speeds = [0.11, -0.08, 0.06];
    ringRefs.current.forEach((ring, i) => {
      if (ring) ring.rotation.z += delta * speeds[i];
    });
  });

  return (
    <group>
      <mesh ref={(el) => { ringRefs.current[0] = el; }} rotation={[Math.PI / 2.55, 0.25, 0]}>
        <torusGeometry args={[2.0, 0.012, 10, 96]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.62} />
      </mesh>
      <mesh ref={(el) => { ringRefs.current[1] = el; }} rotation={[Math.PI / 1.85, -0.4, 0.4]}>
        <torusGeometry args={[2.32, 0.009, 10, 96]} />
        <meshBasicMaterial color="#818cf8" transparent opacity={0.42} />
      </mesh>
      <mesh ref={(el) => { ringRefs.current[2] = el; }} rotation={[Math.PI / 2.05, 0.8, -0.3]}>
        <torusGeometry args={[2.62, 0.006, 10, 96]} />
        <meshBasicMaterial color="#c084fc" transparent opacity={0.3} />
      </mesh>
      {typeof progress === 'number' && <ProgressRing progress={progress} />}
    </group>
  );
}

function Scene({
  variant,
  progress,
  lowPower,
}: {
  variant: SceneVariant;
  progress?: number;
  lowPower: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const starCount = lowPower ? 140 : variant === 'hero' || variant === 'auth' ? 650 : 380;
  const nodeCount = lowPower ? 8 : variant === 'banner' ? 10 : 14;

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const speed = variant === 'banner' ? 0.1 : 0.16;
    group.rotation.y += delta * speed;
    // Subtle pointer parallax (desktop only)
    if (!lowPower) {
      const targetX = state.pointer.y * 0.14;
      const targetY = state.pointer.x * 0.18;
      group.rotation.x += (targetX - group.rotation.x) * Math.min(1, delta * 1.4);
      group.rotation.z += (targetY * 0.25 - group.rotation.z) * Math.min(1, delta * 0.8);
    }
  });

  return (
    <>
      <ambientLight intensity={0.55} />
      <pointLight position={[6, 6, 6]} intensity={1.5} color="#60a5fa" />
      <pointLight position={[-6, -4, -4]} intensity={1.0} color="#a78bfa" />
      <pointLight position={[0, -6, 4]} intensity={0.55} color="#22d3ee" />
      <Starfield count={starCount} />
      {!lowPower && (variant === 'hero' || variant === 'auth') && (
        <Sparkles count={55} scale={[9, 9, 9]} size={2} speed={0.25} opacity={0.45} color="#818cf8" />
      )}
      <group ref={groupRef}>
        {variant === 'hero' || variant === 'auth' ? (
          <Float speed={1.15} rotationIntensity={0.35} floatIntensity={0.55}>
            <CoreObject />
            <OrbitalRings progress={progress} />
            <OrbitalNodes count={nodeCount} progress={progress} />
          </Float>
        ) : (
          <>
            <CoreObject />
            <OrbitalRings progress={progress} />
            <OrbitalNodes count={nodeCount} progress={progress} highlight={variant !== 'pipeline'} />
          </>
        )}
      </group>
      {variant === 'hero' && (
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          enableRotate={false}
          autoRotate={false}
        />
      )}
    </>
  );
}

class SceneErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // WebGL context failures fall back to the SVG visual instead of crashing the page.
    console.warn('[EscrowAI] 3D scene fell back to static visual:', error instanceof Error ? error.message : error);
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

export default function StellarNetwork3D({
  variant = 'hero',
  progress,
  className = '',
}: StellarNetwork3DProps) {
  const env = useSceneEnvironment();
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInView(containerRef, env.ready && env.webgl && !env.reducedMotion);

  const cameraByVariant: Record<SceneVariant, number> = {
    hero: 5.4,
    auth: 5.6,
    banner: 6.6,
    pipeline: 5.9,
  };
  const ariaLabel =
    variant === 'pipeline'
      ? 'Interactive 3D pipeline progress visualization'
      : variant === 'banner'
        ? 'Stellar network orbital banner'
        : 'Interactive 3D Stellar network visualization';

  const fallback = (
    <StellarFallbackVisual variant={variant} progress={progress} reduced={env.reducedMotion} />
  );

  if (!env.ready) {
    // Avoid SSR/first-paint mismatch flash; fallback is visually complete.
    return <div className={`w-full h-full ${className}`}>{fallback}</div>;
  }

  if (!env.webgl || env.reducedMotion) {
    return <div className={`w-full h-full ${className}`}>{fallback}</div>;
  }

  return (
    <div
      ref={containerRef}
      className={`w-full h-full ${className}`}
      role="img"
      aria-label={ariaLabel}
    >
      <SceneErrorBoundary fallback={fallback}>
        <Canvas
          dpr={env.lowPower ? [1, 1.25] : [1, 1.75]}
          frameloop={inView ? 'always' : 'never'}
          camera={{ position: [0, 0, cameraByVariant[variant]], fov: 42 }}
          gl={{
            antialias: !env.lowPower,
            alpha: true,
            powerPreference: 'low-power',
          }}
        >
          <Scene variant={variant} progress={progress} lowPower={env.lowPower} />
        </Canvas>
      </SceneErrorBoundary>
    </div>
  );
}
