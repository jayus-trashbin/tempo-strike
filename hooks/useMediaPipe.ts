
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { HandPositions } from '../types';

// IMPROVED CALIBRATION:
// Widen the range so users don't have to reach the extreme edges of the camera frame
// to hit the edges of the game screen.
const mapHandToWorld = (x: number, y: number): THREE.Vector3 => {
  // Increased multipliers for better reachability
  const GAME_X_RANGE = 20.0; // Widened X for corner reaching
  const GAME_Y_RANGE = 12.0; // Widened Y
  const Y_OFFSET = -2.0; 

  // Invert X because camera is mirrored
  const worldX = (0.5 - x) * GAME_X_RANGE; 
  const worldY = (1.0 - y) * GAME_Y_RANGE + Y_OFFSET;
  
  // Place hand closer to fruit depth for better visual parallax alignment
  const worldZ = -2.0; 

  return new THREE.Vector3(worldX, worldY, worldZ);
};

// CONSTANTS FOR PERFORMANCE
const VIDEO_WIDTH = 320;     
const VIDEO_HEIGHT = 240;
const PRESENCE_TIMEOUT = 150; // ms to hold position if hand is lost briefly

export const useMediaPipe = (videoRef: React.RefObject<HTMLVideoElement | null>) => {
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const handPositionsRef = useRef<HandPositions>({
    left: null,
    right: null,
    rawLeft: null,
    rawRight: null,
    leftScreen: null,
    rightScreen: null,
    leftVelocity: new THREE.Vector3(0,0,0),
    rightVelocity: new THREE.Vector3(0,0,0),
  });

  // Tracking Persistence state
  const lastDetectionTimeRef = useRef<{left: number, right: number}>({ left: 0, right: 0 });

  const lastResultsRef = useRef<any | null>(null);
  const mainLandmarkerRef = useRef<HandLandmarker | null>(null);
  const requestRef = useRef<number>(0);

  const processResults = (results: any) => {
    const now = performance.now();
    let detectedLeft: THREE.Vector3 | null = null;
    let detectedRight: THREE.Vector3 | null = null;
    let detectedLeftScreen: { x: number, y: number } | null = null;
    let detectedRightScreen: { x: number, y: number } | null = null;

    if (results.landmarks) {
      for (let i = 0; i < results.landmarks.length; i++) {
        const landmarks = results.landmarks[i];
        const classification = results.handedness[i][0];
        const isRight = classification.categoryName === 'Right'; 
        
        const tip = landmarks[8]; // Index Finger Tip
        const screenPos = { x: 1.0 - tip.x, y: tip.y };
        const worldPos = mapHandToWorld(tip.x, tip.y);

        if (isRight) {
            detectedRight = worldPos;
            detectedRightScreen = screenPos;
            lastDetectionTimeRef.current.right = now;
        } else {
            detectedLeft = worldPos;
            detectedLeftScreen = screenPos;
            lastDetectionTimeRef.current.left = now;
        }
      }
    }

    const s = handPositionsRef.current;
    
    // PERSISTENCE LOGIC:
    // If we detected a hand, update immediately.
    // If we didn't detect, but it was seen recently (< PRESENCE_TIMEOUT), keep the old value.
    // This prevents "flickering" to null when the camera drops a single frame.

    if (detectedLeft) {
        s.rawLeft = detectedLeft;
        s.leftScreen = detectedLeftScreen;
    } else if (now - lastDetectionTimeRef.current.left > PRESENCE_TIMEOUT) {
        s.rawLeft = null;
        s.leftScreen = null;
    }

    if (detectedRight) {
        s.rawRight = detectedRight;
        s.rightScreen = detectedRightScreen;
    } else if (now - lastDetectionTimeRef.current.right > PRESENCE_TIMEOUT) {
        s.rawRight = null;
        s.rightScreen = null;
    }
  };

  useEffect(() => {
    let isActive = true;

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: VIDEO_WIDTH },
            height: { ideal: VIDEO_HEIGHT },
            frameRate: { ideal: 60 }
          }
        });

        if (videoRef.current && isActive) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadeddata = () => {
             if (isActive) {
                 setIsCameraReady(true);
                 predictLoopMain();
             }
          };
        }
      } catch (err) {
        console.error("Camera Error:", err);
        setError("Could not access camera.");
      }
    };

    const initMainThread = async () => {
        try {
            const vision = await FilesetResolver.forVisionTasks(
                "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9/wasm"
            );
            mainLandmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
                baseOptions: {
                    modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
                    delegate: "GPU"
                },
                runningMode: "VIDEO",
                numHands: 2,
                minHandDetectionConfidence: 0.5, 
                minHandPresenceConfidence: 0.5,
                minTrackingConfidence: 0.5
            });
            startCamera();
        } catch (err: any) {
            setError(`Init Error: ${err.message}`);
        }
    };

    const predictLoopMain = () => {
        if (!videoRef.current || !mainLandmarkerRef.current || !isActive) return;
        
        const video = videoRef.current;

        if ('requestVideoFrameCallback' in video) {
            (video as any).requestVideoFrameCallback((now: number, metadata: any) => {
                if (!isActive) return;
                try {
                    const result = mainLandmarkerRef.current?.detectForVideo(video, now);
                    if (result) {
                        lastResultsRef.current = result;
                        processResults(result);
                    }
                } catch (e) { 
                    console.warn("Detection dropped frame", e); 
                }
                predictLoopMain(); 
            });
        } else {
            // Fallback for browsers without rVFC
            const fallbackLoop = () => {
                const now = performance.now();
                const currentVideo = videoRef.current;
                if (currentVideo && currentVideo.videoWidth > 0 && currentVideo.currentTime > 0) {
                     try {
                        const result = mainLandmarkerRef.current?.detectForVideo(currentVideo, now);
                        if (result) {
                             lastResultsRef.current = result;
                             processResults(result);
                        }
                     } catch (e) { /* ignore */ }
                }
                if (isActive) requestRef.current = requestAnimationFrame(fallbackLoop);
            };
            requestRef.current = requestAnimationFrame(fallbackLoop);
        }
    };

    initMainThread();

    return () => {
      isActive = false;
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      if (videoRef.current && videoRef.current.srcObject) {
          const stream = videoRef.current.srcObject as MediaStream;
          stream.getTracks().forEach(t => t.stop());
      }
      if (mainLandmarkerRef.current) {
          mainLandmarkerRef.current.close();
      }
    };
  }, [videoRef]);

  return { isCameraReady, handPositionsRef, lastResultsRef, error };
};
