
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useCallback, useEffect, useRef } from 'react';
import { FruitType } from '../types';

export const useGameSound = () => {
  const ctxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const musicNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const musicFilterRef = useRef<BiquadFilterNode | null>(null);
  
  // Hover sound state
  const hoverOscRef = useRef<OscillatorNode | null>(null);
  const hoverGainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    const initAudio = () => {
        if (!ctxRef.current) {
            const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
            if (AudioContext) {
                ctxRef.current = new AudioContext();
                masterGainRef.current = ctxRef.current.createGain();
                masterGainRef.current.gain.value = 0.5;
                masterGainRef.current.connect(ctxRef.current.destination);
                
                // Init music filter structure
                musicFilterRef.current = ctxRef.current.createBiquadFilter();
                musicFilterRef.current.type = 'lowpass';
                musicFilterRef.current.frequency.value = 800; // Start muffled
                musicFilterRef.current.Q.value = 1.0;
                musicFilterRef.current.connect(masterGainRef.current);
            }
        }
        if (ctxRef.current?.state === 'suspended') {
            ctxRef.current.resume();
        }
    };
    
    window.addEventListener('click', initAudio, { once: true });
    window.addEventListener('touchstart', initAudio, { once: true });
    initAudio();

    return () => {
        ctxRef.current?.close();
    };
  }, []);

  const connectMusic = useCallback((audioElement: HTMLAudioElement) => {
      if (!ctxRef.current || !musicFilterRef.current) return;
      
      // Prevent double connection
      if (musicNodeRef.current) return;

      try {
          const source = ctxRef.current.createMediaElementSource(audioElement);
          musicNodeRef.current = source;
          source.connect(musicFilterRef.current);
      } catch (e) {
          console.warn("Audio Context connection failed (CORS likely):", e);
      }
  }, []);

  const updateMusicEnergy = useCallback((combo: number) => {
      if (!ctxRef.current || !musicFilterRef.current) return;
      
      const t = ctxRef.current.currentTime;
      // "Dancing" Filter: Opens up as combo increases
      // Base freq 800hz. Max freq 20000hz.
      const targetFreq = Math.min(20000, 800 + (combo * 500));
      
      musicFilterRef.current.frequency.setTargetAtTime(targetFreq, t, 0.5);
      // Add a bit of resonance at high combos
      const targetQ = Math.min(5, 1 + (combo * 0.1));
      musicFilterRef.current.Q.setTargetAtTime(targetQ, t, 0.5);
  }, []);

  const playSwoosh = useCallback((velocity: number) => {
      const ctx = ctxRef.current;
      const master = masterGainRef.current;
      if (!ctx || !master) return;

      const t = ctx.currentTime;
      // Air friction noise
      const bufferSize = ctx.sampleRate * 0.2; // 0.2s buffer
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      // Pitch based on velocity
      filter.frequency.setValueAtTime(Math.min(800, 200 + velocity * 10), t);
      filter.Q.value = 1;

      const gain = ctx.createGain();
      // Volume based on velocity
      const vol = Math.min(0.2, velocity * 0.005);
      
      // Dynamic Envelope
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.05); // Attack
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2); // Decay

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      noise.start(t);
  }, []);

  const playHoverTone = useCallback((progress: number) => {
      const ctx = ctxRef.current;
      const master = masterGainRef.current;
      if (!ctx || !master) return;

      // Initialize if not exists
      if (!hoverOscRef.current) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.start();
          osc.connect(gain);
          gain.connect(master);
          gain.gain.value = 0;
          
          hoverOscRef.current = osc;
          hoverGainRef.current = gain;
      }

      const t = ctx.currentTime;
      const osc = hoverOscRef.current;
      const gain = hoverGainRef.current;

      if (progress > 0) {
          // Hum pitch rises 200Hz -> 600Hz
          const freq = 200 + (progress * 4);
          osc.frequency.setTargetAtTime(freq, t, 0.05);
          
          // Volume swells
          const vol = Math.min(0.1, progress / 500);
          gain.gain.setTargetAtTime(vol, t, 0.05);
      } else {
          gain.gain.setTargetAtTime(0, t, 0.1);
      }
  }, []);

  const playSlice = useCallback((combo: number = 0, fruitType: FruitType = FruitType.ORANGE) => {
      const ctx = ctxRef.current;
      const master = masterGainRef.current;
      if (!ctx || !master) return;

      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      // Varied Texture based on Fruit
      let freqStart = 800;
      let type: OscillatorType = 'sawtooth';
      
      if (fruitType === FruitType.WATERMELON) {
          freqStart = 400; // Deep thud
          type = 'triangle';
      } else if (fruitType === FruitType.LEMON) {
          freqStart = 1200; // High squelch
          type = 'square';
      } else if (fruitType === FruitType.COCONUT) {
          freqStart = 600; // Hollow
          type = 'sine';
      }

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart + (combo * 50), t);
      osc.frequency.exponentialRampToValueAtTime(50, t + 0.15);

      gain.gain.setValueAtTime(0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.15);

      osc.connect(gain);
      gain.connect(master);

      osc.start(t);
      osc.stop(t + 0.15);
  }, []);

  // Re-export other sounds
  const playBomb = useCallback(() => {
      const ctx = ctxRef.current;
      const master = masterGainRef.current;
      if (!ctx || !master) return;
      const t = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(100, t);
      osc1.frequency.exponentialRampToValueAtTime(10, t + 0.5);
      gain1.gain.setValueAtTime(1, t);
      gain1.gain.exponentialRampToValueAtTime(0.01, t + 0.5);
      osc1.connect(gain1);
      gain1.connect(master);
      osc1.start(t);
      osc1.stop(t + 0.5);
  }, []);

  const playMiss = useCallback(() => {
    const ctx = ctxRef.current;
    const master = masterGainRef.current;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.linearRampToValueAtTime(100, t + 0.2);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.2);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 0.2);
  }, []);

  const playUiClick = useCallback(() => {
    const ctx = ctxRef.current;
    const master = masterGainRef.current;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, t);
    osc.frequency.exponentialRampToValueAtTime(600, t + 0.1);
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 0.1);
  }, []);

  const playGoldenHit = useCallback(() => {
      const ctx = ctxRef.current;
      const master = masterGainRef.current;
      if (!ctx || !master) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1200, t);
      osc.frequency.linearRampToValueAtTime(1800, t + 0.1);
      osc.frequency.linearRampToValueAtTime(2400, t + 0.3);
      gain.gain.setValueAtTime(0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.5);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 0.5);
  }, []);

  const playCountdown = useCallback((isGo: boolean) => {
    const ctx = ctxRef.current;
    const master = masterGainRef.current;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 1200 : 800, t); 
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 0.3);
  }, []);


  return { 
      playSlice, 
      playBomb, 
      playMiss, 
      playUiClick, 
      playGoldenHit, 
      playCountdown,
      playSwoosh,
      playHoverTone,
      connectMusic,
      updateMusicEnergy
  };
};
