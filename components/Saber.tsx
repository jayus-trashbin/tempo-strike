
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HandType } from '../types';
import { useGameSound } from '../hooks/useGameSound';

interface SaberProps {
  type: HandType;
  positionRef: React.MutableRefObject<THREE.Vector3 | null>;
  velocityRef: React.MutableRefObject<THREE.Vector3 | null>;
}

const TRAIL_LENGTH = 20; // Longer history for smoother curves
const TRAIL_WIDTH = 0.12; // Thinner for sharper look

const Saber: React.FC<SaberProps> = ({ type, positionRef, velocityRef }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const tipRef = useRef<THREE.Mesh>(null);
  const { playSwoosh } = useGameSound();
  
  const historyRef = useRef<THREE.Vector3[]>([]);
  const geometryRef = useRef<THREE.BufferGeometry>(null);
  const lastSwooshTime = useRef(0);

  // P1 = Blue (Right), P2 = Red (Left)
  const colorHex = type === 'right' ? '#00ccff' : '#ff4444';
  
  useFrame((state) => {
    // positionRef now contains the Interpolated/Filtered position from GameScene
    const currentPos = positionRef.current;
    const currentVel = velocityRef.current;
    
    // --- Audio Swoosh Logic ---
    if (currentVel) {
        const speed = currentVel.length();
        const time = state.clock.elapsedTime;
        if (speed > 12 && time - lastSwooshTime.current > 0.25) {
            playSwoosh(speed);
            lastSwooshTime.current = time;
        }
    }

    // --- Update Tip (Aiming Dot) ---
    if (tipRef.current) {
        if (currentPos) {
            tipRef.current.position.copy(currentPos);
            tipRef.current.visible = true;
        } else {
            tipRef.current.visible = false;
        }
    }

    // --- Update Trail Buffer ---
    if (currentPos) {
       // Since useFrame runs at 60fps+ and currentPos is interpolated, 
       // we can just push every frame for a super smooth trail.
       // However, we check distance to avoid stacking points when standing still.
       if (historyRef.current.length === 0 || historyRef.current[0].distanceTo(currentPos) > 0.02) {
           historyRef.current.unshift(currentPos.clone());
       } else {
           // Update the lead point even if still, to reduce lag visual
           historyRef.current[0].copy(currentPos);
       }
    } else {
       // Graceful decay when hand lost
       if (historyRef.current.length > 0) historyRef.current.shift();
    }

    if (historyRef.current.length > TRAIL_LENGTH) {
        historyRef.current.length = TRAIL_LENGTH;
    }

    // --- Render Trail Mesh ---
    if (geometryRef.current && meshRef.current) {
        const count = historyRef.current.length;
        
        if (count < 2) {
            meshRef.current.visible = false;
        } else {
            meshRef.current.visible = true;
            
            const verts: number[] = [];
            
            // Generate Triangle Strip
            for (let i = 0; i < count; i++) {
                const p = historyRef.current[i];
                
                // Taper alpha/width based on index
                const ratio = i / (count - 1);
                const width = TRAIL_WIDTH * (1 - ratio); 
                
                // Offset vertices based on trail direction would be better,
                // but fixed Z-offset works well for 2D-plane gameplay
                verts.push(p.x, p.y + width, p.z);
                verts.push(p.x, p.y - width, p.z);
            }

            // Create indices if geometry needs update (usually static size, but just in case)
            // Ideally should bufferGeometry once, but this is cheap enough
            const indices: number[] = [];
            for (let i = 0; i < count - 1; i++) {
                const base = i * 2;
                indices.push(base, base + 1, base + 2);
                indices.push(base + 1, base + 3, base + 2);
            }
            
            geometryRef.current.setIndex(indices);
            geometryRef.current.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
            geometryRef.current.attributes.position.needsUpdate = true;
            geometryRef.current.computeBoundingSphere(); // Helps with culling issues
        }
    }
  });

  return (
    <>
        {/* Aiming Spark */}
        <mesh ref={tipRef} visible={false}>
            <sphereGeometry args={[0.08, 8, 8]} />
            <meshBasicMaterial color="white" toneMapped={false} />
            <mesh scale={[2.5, 2.5, 2.5]}>
                 <sphereGeometry args={[0.08, 8, 8]} />
                 <meshBasicMaterial color={colorHex} transparent opacity={0.4} toneMapped={false} />
            </mesh>
        </mesh>

        {/* Trail Mesh */}
        <mesh ref={meshRef} frustumCulled={false}>
             <bufferGeometry ref={geometryRef}>
                <bufferAttribute
                    attach="attributes-position"
                    count={0}
                    array={new Float32Array(TRAIL_LENGTH * 2 * 3)}
                    itemSize={3}
                />
             </bufferGeometry>
             <meshBasicMaterial 
                color={colorHex} 
                transparent 
                opacity={0.8} 
                side={THREE.DoubleSide} 
                depthWrite={false}
                toneMapped={false}
             />
        </mesh>
    </>
  );
};

export default Saber;
