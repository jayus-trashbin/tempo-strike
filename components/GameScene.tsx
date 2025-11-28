
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import { GameStatus, FruitData, FruitType } from '../types';
import { GRAVITY, THROW_FORCE_MIN, THROW_FORCE_MAX, X_SPREAD, DESPAWN_Y } from '../constants';
import Fruit from './Fruit';
import Saber from './Saber';

// --- 1 EURO FILTER IMPLEMENTATION ---
// Tuned for: Rock solid stability when still, Instant reaction when moving
class OneEuroFilter {
    minCutoff: number;
    beta: number; 
    dCutoff: number;   
    x: THREE.Vector3 | null;
    dx: THREE.Vector3;
    lastTime: number;

    constructor(minCutoff = 0.01, beta = 2.0, dCutoff = 1.0) {
        this.minCutoff = minCutoff;
        this.beta = beta;
        this.dCutoff = dCutoff;
        this.x = null;
        this.dx = new THREE.Vector3(0,0,0);
        this.lastTime = 0;
    }

    filter(value: THREE.Vector3, timestamp: number): THREE.Vector3 {
        if (this.lastTime === 0 || !this.x) {
            this.x = value.clone();
            this.lastTime = timestamp;
            return value;
        }

        const dt = (timestamp - this.lastTime) / 1000;
        this.lastTime = timestamp;

        if (dt <= 0) return this.x; 

        const dxRaw = new THREE.Vector3().subVectors(value, this.x).divideScalar(dt);
        const edx = this.alpha(dt, this.dCutoff);
        this.dx.lerp(dxRaw, edx);

        const cutoff = this.minCutoff + this.beta * this.dx.length();
        const e = this.alpha(dt, cutoff);
        this.x.lerp(value, e);

        return this.x.clone(); 
    }

    alpha(dt: number, cutoff: number) {
        const r = 2 * Math.PI * cutoff * dt;
        return r / (r + 1);
    }
}

interface GameSceneProps {
  gameStatus: GameStatus;
  handPositionsRef: React.MutableRefObject<any>;
  onFruitHit: (fruit: FruitData, combo: number) => void;
  onFruitMiss: (fruit: FruitData) => void;
  onBombHit: () => void;
  isFever: boolean;
}

// -- SCENERY --
// Optimized: Replaced expensive transparent water/sky with simple static meshes
const ResortEnvironment: React.FC<{isFever: boolean}> = ({ isFever }) => {
    const skyColor = isFever ? "#ff7744" : "#87CEEB"; 
    const oceanColor = isFever ? "#ff4422" : "#0077be";

    return (
        <group>
            {/* Simple Ocean Plane */}
            <mesh position={[0, -12, -50]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[250, 150]} />
                <meshBasicMaterial color={oceanColor} />
            </mesh>
            
            {/* Simple Island */}
            <mesh position={[0, -14, -20]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[35, 16]} />
                <meshLambertMaterial color="#F4A460" />
            </mesh>

            {/* Simple Sky Plane */}
            <mesh position={[0, 0, -80]}>
                <planeGeometry args={[400, 300]} />
                <meshBasicMaterial color={skyColor} />
            </mesh>
        </group>
    );
}

// -- OPTIMIZED VARIABLES --
const MAX_PARTICLES = 30; // Reduced from 60
const _tempObj = new THREE.Object3D();
const _tempColor = new THREE.Color();
const _hitVel = new THREE.Vector3();
const _cutDir = new THREE.Vector3();
const _viewDir = new THREE.Vector3(0, 0, 1);
const _sepAxis = new THREE.Vector3();
const _defaultSep = new THREE.Vector3(1, 0, 0);
const _newVel = new THREE.Vector3(); // Reusable for velocity update

const GameScene: React.FC<GameSceneProps> = ({ 
    gameStatus, 
    handPositionsRef, 
    onFruitHit,
    onFruitMiss,
    onBombHit,
    isFever
}) => {
  const { scene, camera } = useThree();
  const [fruits, setFruits] = useState<FruitData[]>([]);

  // -- FILTERING CONFIG --
  // Low MinCutoff = Heavy filtering when slow (removes jitter)
  // High Beta = Fast response when moving
  const leftFilter = useRef(new OneEuroFilter(0.01, 4.0));
  const rightFilter = useRef(new OneEuroFilter(0.01, 4.0));
  
  // Render positions (Visual + Physics)
  const leftRenderPos = useRef<THREE.Vector3 | null>(null);
  const rightRenderPos = useRef<THREE.Vector3 | null>(null);
  const leftRenderVel = useRef<THREE.Vector3>(new THREE.Vector3());
  const rightRenderVel = useRef<THREE.Vector3>(new THREE.Vector3());

  // Timestamp of the last *Webcam* frame update
  const lastWebcamTimeRef = useRef(0);

  // -- GAME LOGIC REFS --
  const physicsMap = useRef<Map<string, FruitData>>(new Map());
  const nextSpawnTime = useRef(0);
  const lastHitTime = useRef(0);
  const currentCombo = useRef(0);
  const particleMeshRef = useRef<THREE.InstancedMesh>(null);
  const particleCursor = useRef(0);
  const particlesRef = useRef(new Array(MAX_PARTICLES).fill(0).map(() => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      color: new THREE.Color(),
      scale: 1
  })));

  // -- SPAWNING LOGIC --
  const spawnFruit = (time: number, overrideType?: FruitType) => {
      const id = `fruit-${Date.now()}-${Math.random()}`;
      
      const startX = (Math.random() - 0.5) * X_SPREAD * 2;
      const startY = -6; 
      const startZ = -3 + (Math.random() * 2);

      const velY = THROW_FORCE_MIN + Math.random() * (THROW_FORCE_MAX - THROW_FORCE_MIN);
      const velX = -startX * (0.4 + Math.random() * 0.3);
      const velZ = (Math.random() - 0.5) * 2;

      let type = overrideType;
      if (!type) {
          const rand = Math.random();
          if (rand < 0.05) type = FruitType.GOLDEN_APPLE;
          else if (rand < 0.20) type = FruitType.BOMB;
          else {
              const r = Math.random();
              if (r < 0.25) type = FruitType.WATERMELON;
              else if (r < 0.5) type = FruitType.ORANGE;
              else if (r < 0.75) type = FruitType.LEMON;
              else type = FruitType.COCONUT;
          }
      }

      const newFruit: FruitData = {
          id,
          type,
          position: new THREE.Vector3(startX, startY, startZ),
          velocity: new THREE.Vector3(velX, velY, velZ),
          rotationAxis: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize(),
          rotationSpeed: 3 + Math.random() * 5,
          scale: 1,
          hit: false,
          missed: false
      };

      physicsMap.current.set(id, newFruit);
      setFruits(prev => [...prev, newFruit]);
  };

  const spawnParticles = (pos: THREE.Vector3, type: FruitType, direction: THREE.Vector3) => {
      let colorHex = '#ffffff';
      if (type === FruitType.WATERMELON) colorHex = '#ff3333';
      else if (type === FruitType.ORANGE) colorHex = '#ff9900';
      else if (type === FruitType.LEMON) colorHex = '#ffff00';
      else if (type === FruitType.GOLDEN_APPLE) colorHex = '#FFD700';
      
      _tempColor.set(colorHex);

      const count = type === FruitType.GOLDEN_APPLE ? 12 : 6; 
      for(let i=0; i<count; i++) {
          const idx = particleCursor.current;
          const p = particlesRef.current[idx];
          
          p.active = true;
          p.pos.copy(pos);
          p.vel.set(
             (Math.random() - 0.5) * 5,
             (Math.random() - 0.5) * 5,
             (Math.random() - 0.5) * 5
          ).add(direction);

          p.life = 1.0;
          p.color.copy(_tempColor);
          p.scale = 0.5 + Math.random() * 0.5;
          particleCursor.current = (particleCursor.current + 1) % MAX_PARTICLES;
      }
  };

  // Helper for dead reckoning (Prediction)
  const updateHand = (
      rawPos: THREE.Vector3 | null, 
      renderPos: React.MutableRefObject<THREE.Vector3 | null>,
      renderVel: React.MutableRefObject<THREE.Vector3>,
      filter: React.MutableRefObject<OneEuroFilter>,
      now: number,
      delta: number
  ) => {
      if (rawPos) {
          // 1. Filter the RAW noise
          const smoothedPos = filter.current.filter(rawPos, now);
          lastWebcamTimeRef.current = now;

          if (renderPos.current) {
               // Calculate instantaneous velocity from the smoothed signal
               _newVel.subVectors(smoothedPos, renderPos.current).divideScalar(delta);
               // Clamp extreme velocities (teleportation glitch prevention)
               if (_newVel.length() > 50) _newVel.normalize().multiplyScalar(50);
               
               // Smooth velocity too for cleaner physics
               renderVel.current.lerp(_newVel, 0.4); 
          }
          
          if (!renderPos.current) renderPos.current = smoothedPos.clone();
          else renderPos.current.copy(smoothedPos);

      } else if (renderPos.current) {
          // PREDICTION / DEAD RECKONING
          // Dampen velocity to stop it flying away forever
          renderVel.current.multiplyScalar(0.85); 
          
          // Only predict if velocity is significant (avoids micro-drift when still)
          if (renderVel.current.lengthSq() > 0.1) {
            renderPos.current.addScaledVector(renderVel.current, delta);
          }
      } else {
          // Hand lost and no history
          filter.current.x = null;
          renderPos.current = null;
      }
  };

  useFrame((state, delta) => {
    if (gameStatus !== GameStatus.PLAYING) return;
    const time = state.clock.getElapsedTime();
    const now = performance.now();

    // --- TRACKING UPDATE ---
    const hands = handPositionsRef.current;
    
    // Process Hands with Prediction
    updateHand(hands.rawRight, rightRenderPos, rightRenderVel, rightFilter, now, delta);
    updateHand(hands.rawLeft, leftRenderPos, leftRenderVel, leftFilter, now, delta);

    // Update Global Ref for other components (Cursor, Saber)
    hands.right = rightRenderPos.current;
    hands.rightVelocity = rightRenderVel.current;
    hands.left = leftRenderPos.current;
    hands.leftVelocity = leftRenderVel.current;


    // --- SPAWNING ---
    if (time > nextSpawnTime.current) {
        if (Math.random() < 0.4) {
             const count = 2 + Math.floor(Math.random() * 3);
             for(let i=0; i<count; i++) setTimeout(() => spawnFruit(time), i * 100);
        }
        else spawnFruit(time);
        
        const difficulty = Math.min(2.0, time / 60); 
        nextSpawnTime.current = time + Math.max(0.5, 2.0 - (difficulty * 0.8));
    }

    // --- FRUIT PHYSICS ---
    const fruitsToRemove: string[] = [];
    let stateNeedsUpdate = false;

    physicsMap.current.forEach((fruit, id) => {
        if (fruit.missed) return;

        fruit.velocity.y += GRAVITY * delta;
        fruit.position.x += fruit.velocity.x * delta;
        fruit.position.y += fruit.velocity.y * delta;
        fruit.position.z += fruit.velocity.z * delta;

        // Optimization: Don't query scene.getObjectByName every frame
        // Rely on React state update or use a ref array if absolutely necessary
        // But for "potato" mode, direct DOM/Obj update is faster, so we keep this
        // but ensure we fail gracefully.
        const mesh = scene.getObjectByName(id);
        if (mesh) {
            mesh.position.set(fruit.position.x, fruit.position.y, fruit.position.z);
        }

        if (fruit.position.y < DESPAWN_Y) {
            fruit.missed = true;
            if (!fruit.hit && fruit.type !== FruitType.BOMB) {
                onFruitMiss(fruit);
            }
            fruitsToRemove.push(id);
            stateNeedsUpdate = true;
            return;
        }

        if (!fruit.hit) {
             // COLLISION LOGIC 2.0 (CYLINDER CHECK)
             const HIT_RADIUS_SQ = 1.8 * 1.8;
             
             let hitHand: 'left' | 'right' | null = null;
             
             const checkCollision = (handPos: THREE.Vector3 | null, handVel: THREE.Vector3) => {
                 if (!handPos) return false;
                 const dx = handPos.x - fruit.position.x;
                 const dy = handPos.y - fruit.position.y;
                 const dz = Math.abs(handPos.z - fruit.position.z);
                 
                 const speed = handVel.length();
                 return (dx*dx + dy*dy) < HIT_RADIUS_SQ && dz < 6.0 && speed > 2.0;
             };

             if (checkCollision(hands.right, hands.rightVelocity)) {
                 hitHand = 'right';
                 _hitVel.copy(hands.rightVelocity);
             } else if (checkCollision(hands.left, hands.leftVelocity)) {
                 hitHand = 'left';
                 _hitVel.copy(hands.leftVelocity);
             }

             if (hitHand) {
                 fruit.hit = true;
                 fruit.slicedBy = hitHand;
                 
                 _cutDir.copy(_hitVel).normalize();
                 if (_cutDir.lengthSq() < 0.1) _cutDir.set(0, 1, 0);

                 _sepAxis.crossVectors(_cutDir, _viewDir).normalize();
                 fruit.sliceQuaternion = new THREE.Quaternion().setFromUnitVectors(_defaultSep, _sepAxis);
                 
                 fruit.velocity.addScaledVector(_cutDir, 2); 

                 if (time - lastHitTime.current < 0.8) currentCombo.current++;
                 else currentCombo.current = 1;
                 lastHitTime.current = time;

                 if (fruit.type === FruitType.BOMB) {
                     onBombHit();
                 } else {
                     onFruitHit(fruit, currentCombo.current);
                     spawnParticles(fruit.position, fruit.type, _hitVel);
                     stateNeedsUpdate = true;
                 }
             }
        }
    });

    if (stateNeedsUpdate) {
        fruitsToRemove.forEach(id => physicsMap.current.delete(id));
        setFruits(prev => {
             return prev.map(f => {
                 const updated = physicsMap.current.get(f.id);
                 return updated ? { ...updated } : f;
             }).filter(f => !fruitsToRemove.includes(f.id));
        });
    }

    // --- PARTICLES ---
    if (particleMeshRef.current) {
        const mesh = particleMeshRef.current;
        let visibleInstanceCount = 0;
        
        for (let i = 0; i < MAX_PARTICLES; i++) {
            const p = particlesRef.current[i];
            if (!p.active) continue;

            p.life -= delta * 2.0;
            if (p.life <= 0) {
                p.active = false;
                continue;
            }

            p.vel.y += GRAVITY * 0.5 * delta;
            p.pos.addScaledVector(p.vel, delta);

            _tempObj.position.copy(p.pos);
            _tempObj.scale.setScalar(p.life * p.scale * 0.3);
            _tempObj.lookAt(camera.position); 
            _tempObj.updateMatrix();
            
            mesh.setMatrixAt(visibleInstanceCount, _tempObj.matrix);
            mesh.setColorAt(visibleInstanceCount, p.color);
            visibleInstanceCount++;
        }
        
        mesh.count = visibleInstanceCount;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 1, 6]} fov={55} />
      {/* PERFORMANCE: Replaced heavy 'Environment' with simple lights */}
      <ambientLight intensity={0.8} color="#ffffff" />
      <directionalLight position={[10, 20, 10]} intensity={1.2} color={isFever ? "#ffaa88" : "#fff"} />

      <ResortEnvironment isFever={isFever} />

      <Saber type="left" positionRef={leftRenderPos} velocityRef={leftRenderVel} />
      <Saber type="right" positionRef={rightRenderPos} velocityRef={rightRenderVel} />

      {fruits.map(fruit => (
          <Fruit key={fruit.id} data={fruit} />
      ))}

      <instancedMesh ref={particleMeshRef} args={[undefined, undefined, MAX_PARTICLES]}>
          <planeGeometry args={[0.3, 0.3]} />
          <meshBasicMaterial side={THREE.DoubleSide} transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
    </>
  );
};

export default GameScene;
