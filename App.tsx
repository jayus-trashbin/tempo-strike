
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useState, useEffect, useLayoutEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { GameStatus, FruitData, FruitType } from './types';
import { MAX_LIVES, SONG_URL } from './constants';
import { useMediaPipe } from './hooks/useMediaPipe';
import { useGameSound } from './hooks/useGameSound';
import GameScene from './components/GameScene';
import WebcamPreview from './components/WebcamPreview';
import WiiCursor from './components/WiiCursor';
import WeatherChannel from './components/WeatherChannel';
import { Play, RotateCcw, AlertTriangle, Pause, Mail, Settings, User } from 'lucide-react';

// Fixed resolution for Wii/SD Aspect Ratio
const TARGET_WIDTH = 854;
const TARGET_HEIGHT = 480;

const App: React.FC = () => {
  const [gameStatus, setGameStatus] = useState<GameStatus>(GameStatus.LOADING);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [lives, setLives] = useState(MAX_LIVES);
  const [lastEvent, setLastEvent] = useState<{text: string, scale: number} | null>(null);
  const [flash, setFlash] = useState(false);
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(false);
  const [countdown, setCountdown] = useState(3);
  
  // Juice Splatter State
  const [splatter, setSplatter] = useState<{x: number, y: number, color: string}[]>([]);

  // Fever Mode
  const [combo, setCombo] = useState(0);
  const isFever = combo > 10;
  
  // Layout Scaling - Calculate immediately to prevent "broken" first frame
  const getInitialScale = () => {
    if (typeof window !== 'undefined') {
        const scaleX = window.innerWidth / TARGET_WIDTH;
        const scaleY = window.innerHeight / TARGET_HEIGHT;
        return Math.min(scaleX, scaleY) * 0.98;
    }
    return 1;
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scaleFactor, setScaleFactor] = useState(getInitialScale);
  
  const audioRef = useRef<HTMLAudioElement>(new Audio(SONG_URL));
  const videoRef = useRef<HTMLVideoElement>(null);
  
  const { isCameraReady, handPositionsRef, lastResultsRef, error: cameraError } = useMediaPipe(videoRef);
  const { playSlice, playBomb, playMiss, playUiClick, playGoldenHit, playCountdown, connectMusic, updateMusicEnergy } = useGameSound();

  // --- SAFETY ORANGE VIGNETTE LOGIC ---
  const [safetyOpacity, setSafetyOpacity] = useState(0);

  // Hook up audio filter
  useEffect(() => {
    if (audioRef.current) {
        audioRef.current.crossOrigin = "anonymous";
        audioRef.current.loop = true;
        audioRef.current.volume = 0.5;
        // Try to connect to WebAudio for filtering
        connectMusic(audioRef.current);
    }
  }, [connectMusic]);

  // Update Music Energy based on Combo
  useEffect(() => {
      updateMusicEnergy(combo);
  }, [combo, updateMusicEnergy]);

  // Check edges
  useEffect(() => {
      const interval = setInterval(() => {
          if (!isCameraReady || !handPositionsRef.current) return;
          const hands = handPositionsRef.current;
          let maxDist = 0;

          // Check Left Hand
          if (hands.leftScreen) {
              const dx = Math.abs(hands.leftScreen.x - 0.5) * 2; // 0..1 (center to edge)
              const dy = Math.abs(hands.leftScreen.y - 0.5) * 2;
              maxDist = Math.max(maxDist, dx, dy);
          }
          // Check Right Hand
          if (hands.rightScreen) {
              const dx = Math.abs(hands.rightScreen.x - 0.5) * 2;
              const dy = Math.abs(hands.rightScreen.y - 0.5) * 2;
              maxDist = Math.max(maxDist, dx, dy);
          }
          
          // If close to edge (>0.85), fade in warning
          if (maxDist > 0.85) {
              setSafetyOpacity(prev => Math.min(0.6, prev + 0.1));
          } else {
              setSafetyOpacity(prev => Math.max(0, prev - 0.05));
          }
      }, 100);
      return () => clearInterval(interval);
  }, [isCameraReady]);

  // --- ROBUST RESIZE LOGIC (ResizeObserver) ---
  useLayoutEffect(() => {
    const updateScale = () => {
        if (!wrapperRef.current) return;
        const { clientWidth, clientHeight } = wrapperRef.current;
        if (clientWidth === 0 || clientHeight === 0) return;
        const scaleX = clientWidth / TARGET_WIDTH;
        const scaleY = clientHeight / TARGET_HEIGHT;
        const newScale = Math.min(scaleX, scaleY) * 0.98; 
        setScaleFactor(newScale);
    };

    updateScale();

    const observer = new ResizeObserver(() => {
        requestAnimationFrame(updateScale);
    });

    if (wrapperRef.current) {
        observer.observe(wrapperRef.current);
    }
    window.addEventListener('resize', updateScale);
    window.dispatchEvent(new Event('resize'));

    return () => {
        observer.disconnect();
        window.removeEventListener('resize', updateScale);
    };
  }, []);

  // Interaction Sound Listener for UI
  useEffect(() => {
      const handleGlobalClick = (e: MouseEvent) => {
          const target = e.target as HTMLElement;
          if (target.closest('.wii-btn') || target.closest('.wii-round-btn') || target.closest('.wii-channel') || target.tagName === 'BUTTON') {
              playUiClick();
          }
      };
      window.addEventListener('click', handleGlobalClick);
      return () => window.removeEventListener('click', handleGlobalClick);
  }, [playUiClick]);

  // Countdown Logic
  useEffect(() => {
      if (gameStatus === GameStatus.COUNTDOWN) {
          let count = 3;
          setCountdown(count);
          playCountdown(false); // 3

          const interval = setInterval(() => {
              count--;
              if (count > 0) {
                  setCountdown(count);
                  playCountdown(false); // 2, 1
              } else {
                  clearInterval(interval);
                  playCountdown(true); // GO!
                  setGameStatus(GameStatus.PLAYING);
                  if (audioRef.current) {
                      audioRef.current.currentTime = 0;
                      audioRef.current.play().catch(() => {});
                  }
              }
          }, 1000);

          return () => clearInterval(interval);
      }
  }, [gameStatus]);

  const triggerEvent = (text: string, scale: number = 1) => {
      setLastEvent({ text, scale });
      setTimeout(() => setLastEvent(null), 800);
  };

  const triggerJuice = (color: string) => {
      const x = 20 + Math.random() * 60; // 20-80% Screen X
      const y = 20 + Math.random() * 60; // 20-80% Screen Y
      setSplatter(prev => [...prev, {x, y, color}]);
      setTimeout(() => setSplatter(prev => prev.slice(1)), 2000);
  };

  const handleFruitHit = (fruit: FruitData, currentCombo: number) => {
      if (navigator.vibrate) navigator.vibrate(20);
      setCombo(currentCombo);

      if (fruit.type === FruitType.GOLDEN_APPLE) {
          playGoldenHit();
          setScore(s => s + 50);
          triggerEvent('Golden!', 2.0);
          triggerJuice('#FFD700');
          return;
      }

      playSlice(currentCombo, fruit.type);

      // Check for camera splatter
      if (fruit.position.z > -2.5) {
          let color = '#ff9900'; // Orange
          if (fruit.type === FruitType.WATERMELON) color = '#ff3333';
          else if (fruit.type === FruitType.LEMON) color = '#ffff00';
          triggerJuice(color);
      }

      let points = 10;
      if (currentCombo > 1) {
          points += currentCombo * 5;
          if (currentCombo >= 3) triggerEvent(`${currentCombo} Combo!`, 1.5);
      }
      setScore(s => s + points);
  };

  const handleFruitMiss = (fruit: FruitData) => {
      setCombo(0);
      playMiss();
      // Golden apples don't cost lives to miss
      if (fruit.type === FruitType.GOLDEN_APPLE) return;

      setLives(l => {
          const newLives = l - 1;
          if (newLives <= 0) {
              endGame();
              return 0;
          }
          return newLives;
      });
      triggerEvent('Miss', 0.8);
  };

  const handleBombHit = () => {
      playBomb();
      if (navigator.vibrate) navigator.vibrate([100, 50, 100, 50, 500]);
      setFlash(true);
      setTimeout(() => setFlash(false), 200);
      setLives(0);
      endGame();
  };

  const handleStartRequest = () => {
    if (!isCameraReady) return;
    setScore(0);
    setLives(MAX_LIVES);
    setCombo(0);
    setGameStatus(GameStatus.COUNTDOWN);
  };

  const pauseGame = () => {
      setGameStatus(GameStatus.PAUSED);
      if (audioRef.current) audioRef.current.pause();
  };

  const resumeGame = () => {
      setGameStatus(GameStatus.PLAYING);
      if (audioRef.current) audioRef.current.play().catch(() => {});
  };

  const endGame = () => {
      setGameStatus(GameStatus.GAME_OVER);
      setHighScore(prev => Math.max(prev, score));
      if (audioRef.current) audioRef.current.pause();
  };

  useEffect(() => {
      if (gameStatus === GameStatus.LOADING && isCameraReady) {
          setGameStatus(GameStatus.IDLE);
      }
  }, [isCameraReady, gameStatus]);

  return (
    // WRAPPER DIV: The "Living Room" background
    <div ref={wrapperRef} className="w-screen h-screen relative overflow-hidden bg-[#e0e0e0] flex items-center justify-center">
      
      {/* Wii Menu Animated Background Pattern */}
      <div className="absolute inset-0 z-0 opacity-20 pointer-events-none wii-grid-bg"></div>
      
      {/* Hidden Video for CV */}
      <video 
        ref={videoRef} 
        className="fixed opacity-0 pointer-events-none top-0 left-0"
        playsInline
        muted
        autoPlay
        width="320"
        height="240"
      />

      {/* GAME CONTAINER - Absolutely Centered & Scaled */}
      <div 
        id="game-container" 
        ref={containerRef}
        style={{
            width: `${TARGET_WIDTH}px`,
            height: `${TARGET_HEIGHT}px`,
            transform: `translate(-50%, -50%) scale(${scaleFactor})`,
            position: 'absolute',
            top: '50%',
            left: '50%',
            willChange: 'transform',
            backgroundColor: 'white',
            boxShadow: '0 20px 50px -12px rgba(0,0,0,0.5)'
        }}
      >
        {/* CRT Scanlines & Grain */}
        <div className="scanlines"></div>
        <div className="noise-overlay"></div>
        
        {/* Fever Mode Vignette Overlay */}
        <div 
            className={`absolute inset-0 pointer-events-none z-[5] transition-opacity duration-500 mix-blend-overlay ${isFever ? 'opacity-40 animate-pulse' : 'opacity-0'}`}
            style={{
                background: 'radial-gradient(circle, transparent 60%, #ff5500 100%)'
            }}
        ></div>

        {/* SAFETY ORANGE VIGNETTE */}
        <div 
            className="absolute inset-0 pointer-events-none z-[80] transition-opacity duration-200"
            style={{
                opacity: safetyOpacity,
                background: 'radial-gradient(circle, transparent 70%, #ff4400 100%)',
                mixBlendMode: 'multiply'
            }}
        ></div>

        {/* Global Virtual Cursor */}
        {(gameStatus !== GameStatus.PLAYING && gameStatus !== GameStatus.COUNTDOWN) && isCameraReady && (
          <WiiCursor 
            handPositionsRef={handPositionsRef} 
            isCameraReady={isCameraReady} 
            containerScale={scaleFactor}
            containerRef={containerRef}
            gameStatus={gameStatus}
          />
        )}

        {/* Bomb Flash */}
        <div className={`absolute inset-0 bg-white z-[80] pointer-events-none transition-opacity duration-150 ${flash ? 'opacity-100' : 'opacity-0'}`}></div>

        {/* JUICE SPLATTER OVERLAY */}
        <div className="absolute inset-0 z-[40] pointer-events-none overflow-hidden">
            {splatter.map((s, i) => (
                <div 
                    key={i}
                    className="absolute rounded-full opacity-80 mix-blend-multiply filter blur-[2px]"
                    style={{
                        left: `${s.x}%`,
                        top: `${s.y}%`,
                        width: '120px',
                        height: '120px',
                        backgroundColor: s.color,
                        transform: 'scale(1)',
                        animation: 'drip 2s forwards',
                    }}
                >
                    <svg viewBox="0 0 100 100" className="w-full h-full opacity-60">
                         <path d="M50 0 C20 0 0 20 0 50 C0 80 20 100 50 100 C80 100 100 80 100 50 C100 20 80 0 50 0 Z" fill={s.color} />
                    </svg>
                </div>
            ))}
        </div>

        {/* 3D SCENE */}
        {(gameStatus === GameStatus.PLAYING || gameStatus === GameStatus.PAUSED || gameStatus === GameStatus.COUNTDOWN) && isCameraReady && (
            <div className="absolute inset-0 animate-[fadeIn_0.5s]" style={{ width: '100%', height: '100%' }}>
                <Canvas 
                    shadows={false} 
                    dpr={1} 
                    resize={{ scroll: false, offsetSize: true }}
                    style={{ width: '100%', height: '100%' }}
                    gl={{ 
                        antialias: false,
                        powerPreference: "high-performance",
                        alpha: false,
                        stencil: false,
                        depth: true,
                    }}
                >
                    <GameScene 
                        gameStatus={gameStatus}
                        handPositionsRef={handPositionsRef}
                        onFruitHit={handleFruitHit}
                        onFruitMiss={handleFruitMiss}
                        onBombHit={handleBombHit}
                        isFever={isFever}
                    />
                </Canvas>
            </div>
        )}

        {/* UI LAYER */}
        <div className="absolute inset-0 pointer-events-none flex flex-col z-10 font-sans">
            
            {/* --- GAMEPLAY HUD --- */}
            {(gameStatus === GameStatus.PLAYING || gameStatus === GameStatus.PAUSED || gameStatus === GameStatus.COUNTDOWN) && (
                <div className="w-full h-full p-6 flex justify-between items-start pointer-events-auto">
                   {/* Lives */}
                   <div className="flex gap-3">
                      {[...Array(MAX_LIVES)].map((_, i) => (
                          <div key={i} className={`w-12 h-12 rounded-full border-4 border-white shadow-lg transition-all duration-300 flex items-center justify-center bg-gradient-to-br from-[#f0f0f0] to-[#ccc] ${i < lives ? 'scale-100' : 'scale-90 opacity-40 grayscale'}`}>
                              <div className={`w-8 h-8 rounded-full shadow-inner ${i < lives ? 'bg-gradient-to-br from-[#ff5555] to-[#cc0000]' : 'bg-gray-400'}`}></div>
                          </div>
                      ))}
                   </div>

                   {/* Countdown */}
                   {gameStatus === GameStatus.COUNTDOWN && (
                       <div className="absolute inset-0 flex items-center justify-center z-50 pointer-events-none">
                           <h1 className="text-[12rem] font-black text-white stroke-black drop-shadow-2xl animate-ping-short">
                               {countdown}
                           </h1>
                       </div>
                   )}

                   {/* Combo */}
                   <div className="absolute top-1/3 left-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none text-center">
                      {lastEvent && (
                          <div 
                              className="text-6xl font-black italic text-white whitespace-nowrap drop-shadow-[0_4px_4px_rgba(0,0,0,0.5)]"
                              style={{ 
                                  textShadow: '3px 3px 0 #4ec0ff, -1px -1px 0 #000',
                                  transform: `scale(${lastEvent.scale}) rotate(-5deg)`,
                                  transition: 'transform 0.1s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
                              }}
                          >
                              {lastEvent.text}
                          </div>
                      )}
                   </div>

                   {/* Score & Pause */}
                   <div className="flex flex-col items-end gap-3">
                       <div className={`bg-white/95 px-8 py-2 rounded-full border-4 border-[#ddd] shadow-lg ${isFever ? 'border-[#ff5500] shadow-[#ff5500] animate-pulse' : ''}`}>
                          <span className="text-4xl font-bold text-[#555] tracking-widest font-mono drop-shadow-sm">{score.toString().padStart(3, '0')}</span>
                       </div>
                       
                       {gameStatus === GameStatus.PLAYING && (
                           <button 
                               data-interactive="true"
                               onClick={pauseGame}
                               className="wii-round-btn w-14 h-14"
                           >
                               <Pause fill="#555" stroke="none" size={24} />
                           </button>
                       )}
                   </div>
                </div>
            )}

            {/* --- PAUSE MENU --- */}
            {gameStatus === GameStatus.PAUSED && (
                <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] pointer-events-auto flex items-center justify-center z-50">
                    <div className="bg-white p-1 rounded-[24px] shadow-2xl w-80 transform animate-[zoomIn_0.3s]">
                        <div className="border-[4px] border-[#e0e0e0] rounded-[20px] overflow-hidden bg-[#fafafa]">
                            <div className="bg-gradient-to-b from-[#eee] to-[#ddd] p-3 text-center border-b border-[#ccc] shadow-sm">
                               <h2 className="text-xl font-bold text-[#666] tracking-wide">PAUSE</h2>
                            </div>
                            <div className="p-6 flex flex-col gap-4">
                                <button 
                                    data-interactive="true"
                                    onClick={resumeGame}
                                    className="wii-btn w-full py-3 text-lg font-bold text-[#555]"
                                >
                                    <div className="gloss-overlay"></div>
                                    Resume
                                </button>
                                <button 
                                    data-interactive="true"
                                    onClick={() => setGameStatus(GameStatus.IDLE)}
                                    className="wii-btn w-full py-3 text-lg font-bold text-[#555]"
                                >
                                    <div className="gloss-overlay"></div>
                                    Quit
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* --- STRAP WARNING / HEALTH & SAFETY --- */}
            {gameStatus === GameStatus.IDLE && !safetyAcknowledged && (
                <div className="absolute inset-0 z-[60] flex flex-col pointer-events-auto cursor-none bg-white">
                     <div className="flex-1 flex flex-col items-center justify-center p-12 text-center">
                         
                         {/* Header */}
                         <div className="w-full flex justify-center mb-8">
                            <div className="bg-[#ccc] px-12 py-1 rounded-sm">
                                <h1 className="text-xl text-white font-bold tracking-widest uppercase">Health and Safety</h1>
                            </div>
                         </div>
                         
                         {/* Content Box */}
                         <div className="max-w-2xl w-full border-2 border-[#ddd] p-8 rounded-lg shadow-sm bg-[#f9f9f9] flex flex-col items-center">
                             <div className="mb-6 flex gap-8 items-center">
                                 {/* Icon 1: Space */}
                                 <div className="flex flex-col items-center gap-2">
                                     <div className="w-32 h-32 border-4 border-[#555] rounded-xl flex items-center justify-center bg-white relative">
                                         {/* Simple Vector Art for Person + Space */}
                                         <div className="w-8 h-8 rounded-full bg-[#555] absolute top-6"></div>
                                         <div className="w-16 h-12 rounded-t-xl bg-[#555] absolute bottom-6"></div>
                                         <div className="absolute inset-0 border-[6px] border-dashed border-[#ccc] rounded-lg m-1"></div>
                                     </div>
                                 </div>
                                 
                                 {/* Icon 2: Monitor Hit */}
                                 <div className="flex flex-col items-center gap-2">
                                     <div className="w-32 h-32 border-4 border-[#555] rounded-xl flex items-center justify-center bg-white relative overflow-hidden">
                                          <div className="w-20 h-16 border-4 border-[#555] rounded mb-4"></div>
                                          <div className="absolute top-1/2 left-1/2 w-24 h-2 bg-red-500 transform -rotate-45 translate-x-[-50%] translate-y-[-50%]"></div>
                                          <div className="absolute top-1/2 left-1/2 w-24 h-2 bg-red-500 transform rotate-45 translate-x-[-50%] translate-y-[-50%]"></div>
                                     </div>
                                 </div>
                             </div>

                             <p className="text-2xl text-[#555] font-bold mb-4">Please ensure meaningful space around you.</p>
                             <p className="text-xl text-[#ff4444] font-black uppercase tracking-wide">Do not hit your monitor.</p>
                         </div>

                         {/* Footer Action */}
                         <div className="mt-12 animate-pulse-slow">
                            <button 
                                data-interactive="true"
                                onClick={() => {
                                    setSafetyAcknowledged(true);
                                    playUiClick();
                                }}
                                className="text-2xl text-[#888] font-bold bg-transparent border-none outline-none hover:scale-105 transition-transform"
                            >
                                Press A to continue
                            </button>
                         </div>
                     </div>
                </div>
            )}

            {/* --- MAIN MENU (CHANNELS) --- */}
            {gameStatus === GameStatus.IDLE && safetyAcknowledged && (
               <div className="absolute inset-0 flex flex-col pointer-events-auto bg-gradient-to-b from-[#eef] to-[#fff]">
                   
                   {/* Date/Time Bar */}
                   <div className="h-12 w-full flex items-center justify-center border-b border-[#ddd] bg-[#fdfdfd] shadow-sm z-20">
                        <span className="text-2xl text-[#aaa] font-light tracking-widest font-mono">
                            {new Date().toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: '2-digit' })}
                        </span>
                   </div>

                   {/* Channel Grid Container */}
                   <div className="flex-1 flex items-center justify-center w-full relative z-10">
                        <div className="wii-channel-container">
                            
                            {/* 1. DISC CHANNEL (START GAME) */}
                            <button 
                                data-interactive="true" 
                                onClick={handleStartRequest}
                                className="wii-channel group"
                            >
                                <div className="gloss-overlay"></div>
                                <div className="absolute inset-0 bg-[#f0f0f0] z-0"></div>
                                {/* Animated Disc Graphics */}
                                <div className="relative z-10 flex flex-col items-center">
                                    <div className="w-20 h-20 rounded-full border-4 border-[#ddd] bg-white flex items-center justify-center shadow-inner mb-2 group-hover:animate-spin">
                                        <div className="w-8 h-8 rounded-full bg-[#eee] border border-[#ccc]"></div>
                                        <div className="absolute inset-0 rounded-full border-t-4 border-[#4ec0ff] opacity-0 group-hover:opacity-100"></div>
                                    </div>
                                    <span className="text-lg font-bold text-[#666] group-hover:text-[#4ec0ff]">Disc Channel</span>
                                </div>
                            </button>

                            {/* 2. WEATHER CHANNEL */}
                            <div className="wii-channel group" data-interactive="true">
                                <div className="gloss-overlay"></div>
                                <div className="absolute inset-0 z-0">
                                    <WeatherChannel />
                                </div>
                            </div>

                            {/* 3. MII CHANNEL (RECORDS) */}
                            <button className="wii-channel group" data-interactive="true">
                                <div className="gloss-overlay"></div>
                                <div className="absolute inset-0 bg-[#e0f7fa] z-0"></div>
                                <div className="relative z-10 flex flex-col items-center">
                                    <div className="flex -space-x-2 mb-2">
                                        <div className="w-10 h-10 rounded-full bg-[#4ec0ff] border-2 border-white"></div>
                                        <div className="w-10 h-10 rounded-full bg-[#ff4444] border-2 border-white"></div>
                                    </div>
                                    <span className="text-lg font-bold text-[#666] group-hover:text-[#4ec0ff]">Mii Plaza</span>
                                    <span className="text-xs text-[#888]">Records</span>
                                </div>
                            </button>
                            
                            {/* 4. SETTINGS */}
                            <button className="wii-channel group" data-interactive="true">
                                <div className="gloss-overlay"></div>
                                <div className="absolute inset-0 bg-[#f5f5f5] z-0"></div>
                                <div className="relative z-10 flex flex-col items-center">
                                    <Settings className="text-[#888] mb-2 group-hover:text-[#4ec0ff] transition-transform group-hover:rotate-90" size={48} />
                                    <span className="text-lg font-bold text-[#666]">Settings</span>
                                </div>
                            </button>

                        </div>
                   </div>

                   {/* Footer */}
                   <div className="h-16 bg-[#f0f0f0] border-t-[3px] border-[#dcdcdc] rounded-t-[50%] flex items-center justify-between px-12 shadow-[0_-5px_15px_rgba(0,0,0,0.03)] relative z-20">
                       <button className="wii-round-btn w-10 h-10 group" data-interactive="true">
                          <span className="text-[#aaa] font-bold text-md group-hover:text-[#4ec0ff]">Wii</span>
                       </button>
                       <div className="text-xs text-[#ccc] font-medium tracking-wider">Created for Google Gemini API</div>
                       <button className="wii-round-btn w-10 h-10 group" data-interactive="true">
                          <Mail className="text-[#aaa] group-hover:text-[#4ec0ff]" size={20} />
                       </button>
                   </div>
               </div>
            )}

            {/* --- LOADING (DISC ICON) --- */}
            {gameStatus === GameStatus.LOADING && (
                <div className="absolute inset-0 bg-black flex flex-col items-center justify-center z-50">
                     {/* Bottom Right Disc Loader */}
                     <div className="absolute bottom-10 right-10 flex items-center gap-4">
                        <span className="text-white font-mono text-xs uppercase tracking-widest animate-pulse">Reading Disc...</span>
                        <div className="wii-disc-loader"></div>
                     </div>
                     
                     {cameraError && <p className="text-red-500 mt-2 text-xs font-mono">{cameraError}</p>}
                </div>
            )}

            {/* --- RESULTS --- */}
            {gameStatus === GameStatus.GAME_OVER && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[4px] pointer-events-auto z-50">
                    <div className="bg-white p-1 rounded-[30px] shadow-2xl w-[400px] transform animate-[zoomIn_0.3s]">
                        <div className="border-[4px] border-[#e0e0e0] rounded-[26px] overflow-hidden bg-[#fafafa]">
                            <div className="bg-[#eee] p-4 text-center border-b border-[#ddd]">
                               <h2 className="text-2xl font-bold text-[#666] tracking-widest">RESULTS</h2>
                            </div>
                            
                            <div className="p-6 flex flex-col gap-5">
                                <div className="flex justify-between items-end border-b-2 border-dashed border-[#ccc] pb-3">
                                    <span className="text-xl text-[#888] font-bold">Score</span>
                                    <span className="text-5xl font-black text-[#4ec0ff] drop-shadow-sm">{score}</span>
                                </div>
                                <div className="flex justify-between items-center bg-[#f0f0f0] p-3 rounded-lg">
                                    <span className="text-sm text-[#888] uppercase tracking-bold font-bold">Personal Best</span>
                                    <span className="text-xl font-bold text-[#aaa]">{highScore}</span>
                                </div>

                                <div className="flex gap-3 mt-2">
                                    <button 
                                        data-interactive="true"
                                        onClick={() => setGameStatus(GameStatus.IDLE)}
                                        className="wii-btn flex-1 py-3 text-md font-bold text-[#666]"
                                    >
                                        <div className="gloss-overlay"></div>
                                        <RotateCcw size={18} className="mr-2"/> Menu
                                    </button>
                                    <button 
                                        data-interactive="true"
                                        onClick={handleStartRequest}
                                        className="wii-btn flex-1 py-3 text-md font-bold text-[#666]"
                                    >
                                        <div className="gloss-overlay"></div>
                                        <Play size={18} className="mr-2" fill="currentColor"/> Retry
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <WebcamPreview 
                videoRef={videoRef} 
                resultsRef={lastResultsRef} 
                isCameraReady={isCameraReady} 
            />
            
            <style>{`
                @keyframes drip {
                    0% { transform: scale(0.5); opacity: 0.8; top: 20%; }
                    100% { transform: scale(1.5) scaleY(2); opacity: 0; top: 120%; }
                }
            `}</style>
        </div>
      </div>
    </div>
  );
};

export default App;
