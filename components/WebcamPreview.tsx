
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef } from 'react';
import { HandLandmarkerResult } from '@mediapipe/tasks-vision';

interface WebcamPreviewProps {
    videoRef: React.RefObject<HTMLVideoElement | null>;
    resultsRef: React.MutableRefObject<HandLandmarkerResult | null>;
    isCameraReady: boolean;
}

const WebcamPreview: React.FC<WebcamPreviewProps> = ({ videoRef, resultsRef, isCameraReady }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const displayVideoRef = useRef<HTMLVideoElement>(null);
    const lastRenderTime = useRef(0);

    // Sync the invisible computer vision video with this display video
    useEffect(() => {
        if (isCameraReady && videoRef.current && displayVideoRef.current) {
            const stream = videoRef.current.srcObject as MediaStream;
            if (stream) {
                displayVideoRef.current.srcObject = stream;
            }
        }
    }, [isCameraReady, videoRef]);

    // Draw Skeleton overlay only
    useEffect(() => {
        if (!isCameraReady) return;
        let frameId: number;

        const render = (time: number) => {
            frameId = requestAnimationFrame(render);

            // Throttle drawing to 30fps to save CPU/GPU for the game
            if (time - lastRenderTime.current < 33) return;
            lastRenderTime.current = time;

            const canvas = canvasRef.current;
            if (canvas) {
                const ctx = canvas.getContext('2d', { alpha: true });
                if (ctx) {
                    ctx.clearRect(0, 0, canvas.width, canvas.height);

                    // Draw Skeletons
                    if (resultsRef.current && resultsRef.current.landmarks) {
                        ctx.lineWidth = 2;
                        
                        const len = resultsRef.current.landmarks.length;
                        for (let i = 0; i < len; i++) {
                            const landmarks = resultsRef.current.landmarks[i];
                            const handInfo = resultsRef.current.handedness[i];
                            if (!handInfo) continue;
                            
                            const isRight = handInfo[0].categoryName === 'Right';
                            const color = isRight ? '#00ccff' : '#ff4444';
                            
                            ctx.strokeStyle = color;
                            ctx.fillStyle = color;

                            ctx.beginPath();
                            const drawLine = (startIdx: number, endIdx: number) => {
                                const start = landmarks[startIdx];
                                const end = landmarks[endIdx];
                                ctx.moveTo((1 - start.x) * canvas.width, start.y * canvas.height);
                                ctx.lineTo((1 - end.x) * canvas.width, end.y * canvas.height);
                            };

                            // Thumb
                            drawLine(0, 1); drawLine(1, 2); drawLine(2, 3); drawLine(3, 4);
                            // Index
                            drawLine(0, 5); drawLine(5, 6); drawLine(6, 7); drawLine(7, 8);
                            // Pinky (Orientation)
                            drawLine(0, 17); drawLine(17, 18); drawLine(18, 19); drawLine(19, 20);
                            ctx.stroke();
                            
                            // Tip
                            const tip = landmarks[8];
                            ctx.beginPath();
                            ctx.arc((1 - tip.x) * canvas.width, tip.y * canvas.height, 4, 0, 6.28);
                            ctx.fill();
                        }
                    }
                }
            }
        };
        frameId = requestAnimationFrame(render);

        return () => cancelAnimationFrame(frameId);
    }, [isCameraReady, resultsRef]);

    if (!isCameraReady) return null;

    return (
        <div className="absolute bottom-6 right-8 w-56 h-32 rounded-full overflow-hidden border-4 border-[#333] shadow-inner bg-black z-40 flex items-center justify-center pointer-events-none">
             {/* Sensor Bar visual cue */}
            <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/10 to-transparent pointer-events-none z-20"></div>
            
            {/* 1. Native Video Element (Background) - Prevents flashing */}
            <video 
                ref={displayVideoRef}
                autoPlay 
                muted 
                playsInline 
                className="absolute inset-0 w-full h-full object-cover opacity-60 scale-x-[-1]"
            />

            {/* 2. Transparent Canvas (Overlay) - Skeletons only */}
            <canvas 
                ref={canvasRef} 
                width={320} 
                height={240} 
                className="absolute inset-0 w-full h-full object-cover z-10" 
            />
            
            <div className="absolute bottom-2 text-[10px] text-gray-400 font-mono tracking-widest uppercase z-30 drop-shadow-md">Sensor View</div>
        </div>
    );
};

export default WebcamPreview;
