
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import * as THREE from 'three';

export enum GameStatus {
  LOADING = 'LOADING',
  IDLE = 'IDLE',
  COUNTDOWN = 'COUNTDOWN',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  GAME_OVER = 'GAME_OVER'
}

export type HandType = 'left' | 'right';

export enum FruitType {
  WATERMELON = 'WATERMELON',
  ORANGE = 'ORANGE',
  LEMON = 'LEMON',
  BOMB = 'BOMB',
  COCONUT = 'COCONUT',
  GOLDEN_APPLE = 'GOLDEN_APPLE'
}

export interface FruitData {
  id: string;
  type: FruitType;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotationAxis: THREE.Vector3;
  rotationSpeed: number;
  scale: number;
  hit: boolean;
  hitTime?: number;
  missed: boolean;
  slicedBy?: HandType;
  sliceQuaternion?: THREE.Quaternion; // The orientation of the cut
}

export interface Particle {
  id: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: string;
  scale: number;
  life: number; // 0 to 1
}

export interface HandPositions {
  // Smoothed/Game-ready positions
  left: THREE.Vector3 | null;
  right: THREE.Vector3 | null;
  
  // Raw inputs from webcam (for filtering)
  rawLeft: THREE.Vector3 | null;
  rawRight: THREE.Vector3 | null;

  leftScreen: { x: number, y: number } | null; // Normalized 0..1
  rightScreen: { x: number, y: number } | null; // Normalized 0..1
  
  leftVelocity: THREE.Vector3;
  rightVelocity: THREE.Vector3;
}

export const COLORS = {
  left: '#ff0055',  // Sharp Red
  right: '#00ccff', // Cyan
  blade: '#ffffff'
};
