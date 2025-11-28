
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useCallback } from 'react';
import { HandPositions, GameStatus } from '../types';
import { useGameSound } from '../hooks/useGameSound';

interface WiiCursorProps {
    handPositionsRef: React.MutableRefObject<any>;
    isCameraReady: boolean;
    containerScale: number;
    containerRef: React.RefObject<HTMLDivElement>;
    gameStatus: GameStatus; 
}

// Base resolution of the game container
const BASE_WIDTH = 854;
const BASE_HEIGHT = 480;

const DWELL_TIME = 800; // ms to click
const CURSOR_SMOOTHING = 0.25; 

interface InteractiveRect {
    el: HTMLElement;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

const WiiCursor: React.FC<WiiCursorProps> = ({ 
    handPositionsRef, 
    isCameraReady, 
    containerScale, 
    containerRef,
}) => {
    const cursorRef = useRef<HTMLDivElement>(null);
    const handGroupRef = useRef<SVGGElement>(null);
    const ringRef = useRef<SVGCircleElement>(null);
    const badgeRef = useRef<SVGTextElement>(null);
    const badgeBgRef = useRef<SVGRectElement>(null);
    const { playHoverTone } = useGameSound();
    
    // Spatial Index
    const interactivesRef = useRef<InteractiveRect[]>([]);

    const state = useRef({
        x: BASE_WIDTH / 2,
        y: BASE_HEIGHT / 2,
        targetX: BASE_WIDTH / 2,
        targetY: BASE_HEIGHT / 2,
        rotation: 0,
        scale: 1,
        hoverProgress: 0,
        hoverStartTime: 0,
        currentHoverTarget: null as HTMLElement | null,
        isVisible: false,
        isRightHand: true,
    });

    // --- SPATIAL SCANNING ---
    const scanInteractives = useCallback(() => {
        if (!containerRef.current) return;
        
        const containerRect = containerRef.current.getBoundingClientRect();
        const elements = document.querySelectorAll('[data-interactive="true"]');
        const map: InteractiveRect[] = [];

        elements.forEach((el) => {
            const rect = el.getBoundingClientRect();
            // Convert to internal coordinates
            const relativeX = (rect.left - containerRect.left) / containerScale;
            const relativeY = (rect.top - containerRect.top) / containerScale;
            const relativeW = rect.width / containerScale;
            const relativeH = rect.height / containerScale;

            map.push({
                el: el as HTMLElement,
                x1: relativeX,
                y1: relativeY,
                x2: relativeX + relativeW,
                y2: relativeY + relativeH
            });
        });

        interactivesRef.current = map;
    }, [containerScale, containerRef]);

    // --- MUTATION OBSERVER ---
    useEffect(() => {
        if (!containerRef.current) return;

        scanInteractives(); // Initial scan

        const observer = new MutationObserver(() => {
            scanInteractives();
        });

        observer.observe(containerRef.current, {
            childList: true,
            subtree: true,
            attributes: true, 
            attributeFilter: ['class', 'style']
        });

        window.addEventListener('resize', scanInteractives);

        return () => {
            observer.disconnect();
            window.removeEventListener('resize', scanInteractives);
        };
    }, [scanInteractives, containerRef]);


    // --- ANIMATION LOOP ---
    useEffect(() => {
        let rAF: number;
        const CIRCUMFERENCE = 88; // 2 * pi * r (r=14)

        const update = () => {
            if (!cursorRef.current || !isCameraReady) {
                rAF = requestAnimationFrame(update);
                return;
            }

            const hands = handPositionsRef.current as HandPositions;
            const screenInput = hands.rightScreen || hands.leftScreen;
            const isRightHand = !!hands.rightScreen;
            const s = state.current;

            if (screenInput) {
                // Fade in
                if (!s.isVisible) {
                    cursorRef.current.style.opacity = '1';
                    s.isVisible = true;
                }
                
                // Update Player Color/Number
                if (s.isRightHand !== isRightHand) {
                    s.isRightHand = isRightHand;
                    const color = isRightHand ? '#4ec0ff' : '#ff4444';
                    const text = isRightHand ? '1' : '2';
                    if (badgeRef.current) badgeRef.current.textContent = text;
                    if (badgeBgRef.current) badgeBgRef.current.setAttribute('fill', color);
                    if (handGroupRef.current) handGroupRef.current.style.stroke = color;
                    if (ringRef.current) ringRef.current.style.stroke = color;
                }

                // --- MAPPING ---
                let rawX = screenInput.x * BASE_WIDTH;
                let rawY = screenInput.y * BASE_HEIGHT;
                
                // Overscan correction to allow reaching corners easily
                const margin = 50; 
                rawX = (rawX - margin) * (BASE_WIDTH / (BASE_WIDTH - margin * 2));
                rawY = (rawY - margin) * (BASE_HEIGHT / (BASE_HEIGHT - margin * 2));

                s.targetX = Math.max(0, Math.min(BASE_WIDTH, rawX));
                s.targetY = Math.max(0, Math.min(BASE_HEIGHT, rawY));

                // Smoothing
                s.x += (s.targetX - s.x) * CURSOR_SMOOTHING;
                s.y += (s.targetY - s.y) * CURSOR_SMOOTHING;

                // Dynamic Physics
                const targetRotation = ((s.x / BASE_WIDTH) - 0.5) * 30; // Tilt based on screen X
                s.rotation += (targetRotation - s.rotation) * 0.1;

                // --- COLLISION ---
                let hoveredElement: HTMLElement | null = null;
                for (let i = interactivesRef.current.length - 1; i >= 0; i--) {
                    const box = interactivesRef.current[i];
                    if (s.x >= box.x1 && s.x <= box.x2 && s.y >= box.y1 && s.y <= box.y2) {
                        hoveredElement = box.el;
                        break;
                    }
                }

                // Hover Logic
                if (hoveredElement) {
                    if (s.currentHoverTarget !== hoveredElement) {
                        if (s.currentHoverTarget) s.currentHoverTarget.classList.remove('hovered', 'active');
                        s.currentHoverTarget = hoveredElement;
                        s.currentHoverTarget.classList.add('hovered');
                        s.hoverStartTime = performance.now();
                        s.hoverProgress = 0;
                    }
                } else {
                    if (s.currentHoverTarget) {
                        s.currentHoverTarget.classList.remove('hovered', 'active');
                        s.currentHoverTarget = null;
                    }
                }

                // Dwell / Click Logic
                if (s.currentHoverTarget) {
                    const elapsed = performance.now() - s.hoverStartTime;
                    s.hoverProgress = Math.min(100, (elapsed / DWELL_TIME) * 100);
                    
                    // Trigger Audio Feedback
                    playHoverTone(s.hoverProgress);

                    if (s.hoverProgress > 85) {
                        s.currentHoverTarget.classList.add('active');
                        s.scale = 0.9; // Visual press effect
                    } else {
                        s.scale = 1.0;
                    }

                    if (elapsed >= DWELL_TIME) {
                        s.currentHoverTarget.click();
                        // Reset after click
                        if (s.currentHoverTarget) s.currentHoverTarget.classList.remove('hovered', 'active');
                        s.currentHoverTarget = null;
                        s.hoverProgress = 0;
                        s.hoverStartTime = performance.now() + 500; // Cooldown
                        s.scale = 0.8; // Deep press
                    } 
                } else {
                    s.hoverProgress = Math.max(0, s.hoverProgress - 15); // Decay
                    playHoverTone(s.hoverProgress); // Fade out sound
                    s.scale += (1.0 - s.scale) * 0.2; // Return to normal size
                }

                // Apply Transforms
                // Note: The margin offsets (-10px, -2px) align the index finger tip to the exact coordinates
                cursorRef.current.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0) rotate(${s.rotation.toFixed(1)}deg) scale(${s.scale.toFixed(2)})`;

                // --- RENDER RING ---
                if (ringRef.current) {
                    if (s.hoverProgress > 0) {
                        const offset = CIRCUMFERENCE - (CIRCUMFERENCE * s.hoverProgress) / 100;
                        ringRef.current.style.strokeDashoffset = offset.toFixed(1);
                        ringRef.current.style.opacity = '1';
                    } else {
                        ringRef.current.style.opacity = '0';
                    }
                }

            } else {
                // Fade out if hand lost
                if (s.isVisible) {
                    cursorRef.current.style.opacity = '0';
                    s.isVisible = false;
                }
            }

            rAF = requestAnimationFrame(update);
        };

        rAF = requestAnimationFrame(update);
        return () => cancelAnimationFrame(rAF);
    }, [isCameraReady, handPositionsRef, playHoverTone]);

    return (
        <div 
            ref={cursorRef}
            className="absolute top-0 left-0 z-[9999] pointer-events-none transition-opacity duration-200 opacity-0 will-change-transform"
            style={{ 
                // Adjusting alignment so (0,0) of this div aligns with the SVG finger tip
                marginLeft: '-19px', 
                marginTop: '-4px',
                width: '64px',
                height: '80px',
                filter: 'drop-shadow(3px 5px 4px rgba(0,0,0,0.4))'
            }}
        >
            <svg viewBox="0 0 64 80" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full overflow-visible">
                {/* Dwell Ring - Centered on finger tip (approx 20,5) */}
                <circle 
                    ref={ringRef}
                    cx="19" cy="4" r="14" 
                    stroke="#4ec0ff" strokeWidth="4" fill="none" 
                    strokeDasharray="88" 
                    strokeDashoffset="88"
                    strokeLinecap="round"
                    className="transition-opacity duration-100 opacity-0"
                    transform="rotate(-90 19 4)"
                />

                <g ref={handGroupRef} stroke="#4ec0ff" strokeWidth="3.5" strokeLinejoin="round">
                    {/* The Glove Shape: Carefully drawn to match Wii P1 Cursor */}
                    {/* Tip is at roughly (19, 4) */}
                    <path 
                        d="M23 15 L23 35 C23 35 30 35 32 40 C34 45 32 50 30 52 C30 52 32 56 28 60 C24 64 15 65 15 65 L 8 65 C 8 65 0 55 5 45 C 5 45 0 35 8 32 C 8 32 10 30 15 32 L 15 15 C 15 8 23 8 23 15 Z" 
                        fill="white"
                    />
                </g>
                
                {/* Player Number Badge */}
                <g transform="translate(26, 50)">
                    <rect ref={badgeBgRef} x="0" y="0" width="14" height="14" rx="2" fill="#4ec0ff" stroke="white" strokeWidth="1.5" />
                    <text ref={badgeRef} x="7" y="11" textAnchor="middle" fill="white" fontSize="10" fontWeight="bold" fontFamily="Arial">1</text>
                </g>
            </svg>
        </div>
    );
};

export default WiiCursor;
