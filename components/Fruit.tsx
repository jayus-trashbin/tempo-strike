
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FruitData, FruitType } from '../types';

interface FruitProps {
  data: FruitData;
}

// -- MATERIALS --
// PERFORMANCE: Use MeshLambertMaterial (vertex lighting) instead of Phong (per-pixel lighting)
// It is significantly faster on low-end GPUs.
const materials = {
    [FruitType.WATERMELON]: {
        skin: new THREE.MeshLambertMaterial({ color: '#2E8B57' }),
        inside: new THREE.MeshLambertMaterial({ color: '#ff3333' }),
    },
    [FruitType.ORANGE]: {
        skin: new THREE.MeshLambertMaterial({ color: '#FF8C00' }),
        inside: new THREE.MeshLambertMaterial({ color: '#FFA500' }),
    },
    [FruitType.LEMON]: {
        skin: new THREE.MeshLambertMaterial({ color: '#FFE135' }),
        inside: new THREE.MeshLambertMaterial({ color: '#FFFACD' }),
    },
    [FruitType.COCONUT]: {
        skin: new THREE.MeshLambertMaterial({ color: '#5c4033' }),
        inside: new THREE.MeshLambertMaterial({ color: '#ffffff' }),
    },
    [FruitType.GOLDEN_APPLE]: {
        skin: new THREE.MeshLambertMaterial({ color: '#FFD700', emissive: '#332200', emissiveIntensity: 0.5 }),
        inside: new THREE.MeshLambertMaterial({ color: '#FFFACD' }),
    },
    [FruitType.BOMB]: {
        skin: new THREE.MeshLambertMaterial({ color: '#1a1a1a', emissive: '#110000' }),
        inside: new THREE.MeshBasicMaterial({ color: 'black' }) 
    }
};

// -- LOW POLY GEOMETRIES --
// Minimal segment counts
const sphereGeo = new THREE.SphereGeometry(0.55, 12, 8);
const lemonGeo = new THREE.SphereGeometry(0.6, 10, 8); 
const coconutGeo = new THREE.IcosahedronGeometry(0.55, 0); 
const circleGeo = new THREE.CircleGeometry(0.55, 12);
const cylinderGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.2, 5);
const fuseGeo = new THREE.SphereGeometry(0.1, 4, 4);

const Fruit: React.FC<FruitProps> = ({ data }) => {
  const groupRef = useRef<THREE.Group>(null);
  const spinGroupRef = useRef<THREE.Group>(null);
  const splitGroupRef = useRef<THREE.Group>(null);
  const leftRef = useRef<THREE.Group>(null);
  const rightRef = useRef<THREE.Group>(null);
  const bombFuseRef = useRef<THREE.Mesh>(null);

  const { skin, inside } = useMemo(() => materials[data.type] || materials[FruitType.ORANGE], [data.type]);

  // Apply cut rotation once when hit
  useEffect(() => {
      if (data.hit && data.sliceQuaternion && splitGroupRef.current) {
          splitGroupRef.current.quaternion.copy(data.sliceQuaternion);
      }
  }, [data.hit, data.sliceQuaternion]);

  useFrame((state, delta) => {
      // NOTE: Main Group Position is updated by GameScene for performance
      
      const isBomb = data.type === FruitType.BOMB;
      
      if (isBomb && bombFuseRef.current) {
           const scale = 1 + Math.sin(state.clock.elapsedTime * 20) * 0.1;
           bombFuseRef.current.scale.setScalar(scale);
      }

      if (data.hit) {
          if (spinGroupRef.current) spinGroupRef.current.visible = false;
          if (splitGroupRef.current) splitGroupRef.current.visible = true;

          if (leftRef.current && rightRef.current) {
              const speed = 4.0;
              leftRef.current.position.x -= speed * delta;
              rightRef.current.position.x += speed * delta;
              
              leftRef.current.rotation.z += speed * 0.5 * delta;
              rightRef.current.rotation.y -= speed * 0.2 * delta;
              rightRef.current.rotation.z -= speed * 0.5 * delta;
              rightRef.current.rotation.y += speed * 0.2 * delta;
          }
      } else {
          if (spinGroupRef.current) {
              spinGroupRef.current.visible = true;
              spinGroupRef.current.rotateOnAxis(data.rotationAxis, data.rotationSpeed * delta);
          }
          if (splitGroupRef.current) splitGroupRef.current.visible = false;
      }
  });

  const isLemon = data.type === FruitType.LEMON;
  const isCoconut = data.type === FruitType.COCONUT;
  const isBomb = data.type === FruitType.BOMB;
  
  let geoMain: THREE.BufferGeometry = sphereGeo;
  if (isLemon) geoMain = lemonGeo;
  if (isCoconut) geoMain = coconutGeo;

  const scale = isLemon ? [0.7, 1.1, 0.7] : [1,1,1];

  return (
    <group ref={groupRef} name={data.id}>
        
        {/* State 1: WHOLE */}
        <group ref={spinGroupRef} scale={scale as any}>
            <mesh geometry={geoMain} material={skin}>
                {isBomb && (
                    <group position={[0, 0.5, 0]}>
                         <mesh position={[0, 0.1, 0]} geometry={cylinderGeo}>
                            <meshBasicMaterial color="#222" />
                        </mesh>
                        <mesh ref={bombFuseRef} position={[0, 0.25, 0]} geometry={fuseGeo}>
                            <meshBasicMaterial color="red" />
                        </mesh>
                    </group>
                )}
            </mesh>
        </group>

        {/* State 2: SPLIT */}
        {!isBomb && (
            <group ref={splitGroupRef} visible={false}>
                <group ref={leftRef}>
                     <group rotation={[0, 0, 0]} scale={scale as any}>
                        <mesh material={skin} rotation={[0, -Math.PI/2, 0]} geometry={geoMain} />
                        <mesh material={inside} rotation={[0, -Math.PI/2, 0]} geometry={circleGeo} />
                     </group>
                </group>

                <group ref={rightRef}>
                     <group rotation={[0, 0, 0]} scale={scale as any}>
                        <mesh material={skin} rotation={[0, Math.PI/2, 0]} geometry={geoMain} />
                        <mesh material={inside} rotation={[0, Math.PI/2, 0]} geometry={circleGeo} />
                     </group>
                </group>
            </group>
        )}

        {/* Explosion */}
        {isBomb && (
            <group ref={splitGroupRef} visible={false}>
                <mesh>
                     <icosahedronGeometry args={[1.5, 0]} />
                     <meshBasicMaterial color="orange" transparent opacity={0.8} />
                </mesh>
            </group>
        )}

    </group>
  );
};

export default React.memo(Fruit);
