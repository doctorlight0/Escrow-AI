import React, { useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
}

/**
 * Subtle 3D perspective tilt + spotlight surface for cards.
 * Disabled automatically when the user prefers reduced motion.
 */
export function TiltCard({ children, className = '', intensity = 5 }: TiltCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const rotateXRaw = useMotionValue(0);
  const rotateYRaw = useMotionValue(0);
  const rotateX = useSpring(rotateXRaw, { stiffness: 180, damping: 22 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 180, damping: 22 });
  const transformRotateX = useTransform(rotateX, (v) => `${v}deg`);
  const transformRotateY = useTransform(rotateY, (v) => `${v}deg`);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    rotateYRaw.set(px * intensity * 2);
    rotateXRaw.set(-py * intensity * 2);
    ref.current.style.setProperty('--spot-x', `${(px + 0.5) * 100}%`);
    ref.current.style.setProperty('--spot-y', `${(py + 0.5) * 100}%`);
  };

  const handleLeave = () => {
    rotateXRaw.set(0);
    rotateYRaw.set(0);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`card-3d ${className}`}
      style={
        reducedMotion
          ? undefined
          : {
              rotateX: transformRotateX,
              rotateY: transformRotateY,
              transformPerspective: 1000,
            }
      }
    >
      {children}
    </motion.div>
  );
}
