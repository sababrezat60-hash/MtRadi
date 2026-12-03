'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WalkieChannel, walkieAudio } from '@/lib/walkie-audio';

interface PoliceWalkieTalkieProps {
  channels: WalkieChannel[];
  powerOn: boolean;
  onPowerChange: (on: boolean) => void;
  volume: number;
  onVolumeChange: (vol: number) => void;
  activeChannel: WalkieChannel | null;
  onSelectChannel: (channel: WalkieChannel | null) => void;
}

const VOL_MIN_DEG = -135;
const VOL_ON_THRESHOLD_DEG = -105;
const VOL_MAX_DEG = 135;

function clamp(val: number, min: number, max: number) {
  return Math.min(max, Math.max(min, val));
}

export default function PoliceWalkieTalkie({
  channels,
  powerOn,
  onPowerChange,
  volume,
  onVolumeChange,
  activeChannel,
  onSelectChannel,
}: PoliceWalkieTalkieProps) {
  const [typedCode, setTypedCode] = useState<string>('');
  const [noSignal, setNoSignal] = useState<boolean>(false);
  const [pttPressed, setPttPressed] = useState<boolean>(false);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [isDraggingKnob, setIsDraggingKnob] = useState<boolean>(false);

  // Sync audio engine
  useEffect(() => {
    walkieAudio.updateState({
      powerOn,
      volume,
      activeChannel,
      pttPressed,
    });
  }, [powerOn, volume, activeChannel, pttPressed]);
useEffect(() => {
    walkieAudio.syncChannels(channels);
  }, [channels]);
  // Keep activeChannel synced if user edits channel name/code in settings
  const resolvedActiveChannel = activeChannel
    ? channels.find((c) => c.id === activeChannel.id) ?? null
    : null;

  // --- TOP POWER & VOLUME KNOB ---
  const knobRef = useRef<HTMLDivElement | null>(null);
  const knobDragRef = useRef<{
    active: boolean;
    moved: boolean;
    prevX: number;
    prevY: number;
    virtualDeg: number;
    startPower: boolean;
  }>({
    active: false,
    moved: false,
    prevX: 0,
    prevY: 0,
    virtualDeg: powerOn
      ? VOL_ON_THRESHOLD_DEG + volume * (VOL_MAX_DEG - VOL_ON_THRESHOLD_DEG)
      : VOL_MIN_DEG,
    startPower: powerOn,
  });

  const knobRotation = powerOn
    ? VOL_ON_THRESHOLD_DEG + volume * (VOL_MAX_DEG - VOL_ON_THRESHOLD_DEG)
    : VOL_MIN_DEG;

  const togglePower = useCallback(
    (next: boolean) => {
      walkieAudio.playPowerSwitch(next);
      onPowerChange(next);
      if (!next) {
        setTypedCode('');
        setNoSignal(false);
        onSelectChannel(null);
        setPttPressed(false);
      } else if (volume < 0.15) {
        onVolumeChange(0.7);
      }
    },
    [onPowerChange, onSelectChannel, onVolumeChange, volume]
  );

  const handleKnobPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    walkieAudio.ensureContext();
    e.currentTarget.setPointerCapture(e.pointerId);
    knobDragRef.current = {
      active: true,
      moved: false,
      prevX: e.clientX,
      prevY: e.clientY,
      virtualDeg: knobRotation,
      startPower: powerOn,
    };
    setIsDraggingKnob(true);
  };

  const handleKnobPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!knobDragRef.current.active) return;
    const dx = e.clientX - knobDragRef.current.prevX;
    const dy = e.clientY - knobDragRef.current.prevY;
    const deltaDeg = (dx - dy) * 1.4;

    if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) {
      knobDragRef.current.moved = true;
    }

    knobDragRef.current.prevX = e.clientX;
    knobDragRef.current.prevY = e.clientY;
    knobDragRef.current.virtualDeg = clamp(
      knobDragRef.current.virtualDeg + deltaDeg,
      VOL_MIN_DEG,
      VOL_MAX_DEG
    );

    const deg = knobDragRef.current.virtualDeg;

    if (!knobDragRef.current.startPower && deg >= VOL_ON_THRESHOLD_DEG) {
      knobDragRef.current.startPower = true;
      walkieAudio.playPowerSwitch(true);
      onPowerChange(true);
      const nextVol = clamp(
        (deg - VOL_ON_THRESHOLD_DEG) / (VOL_MAX_DEG - VOL_ON_THRESHOLD_DEG),
        0.1,
        1
      );
      onVolumeChange(nextVol);
    } else if (knobDragRef.current.startPower && deg < VOL_ON_THRESHOLD_DEG - 8) {
      knobDragRef.current.startPower = false;
      walkieAudio.playPowerSwitch(false);
      onPowerChange(false);
      setTypedCode('');
      setNoSignal(false);
      onSelectChannel(null);
    } else if (knobDragRef.current.startPower) {
      const nextVol = clamp(
        (deg - VOL_ON_THRESHOLD_DEG) / (VOL_MAX_DEG - VOL_ON_THRESHOLD_DEG),
        0.06,
        1
      );
      onVolumeChange(nextVol);
    }
  };

  const handleKnobPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!knobDragRef.current.active) return;
    const wasMoved = knobDragRef.current.moved;
    knobDragRef.current.active = false;
    setIsDraggingKnob(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (!wasMoved) {
      togglePower(!powerOn);
    }
  };

  const handleKnobWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    walkieAudio.ensureContext();
    const step = e.deltaY > 0 ? -0.07 : 0.07;
    if (!powerOn && step > 0) {
      togglePower(true);
      onVolumeChange(0.35);
      return;
    }
    if (powerOn) {
      const next = volume + step;
      if (next <= 0.02) {
        togglePower(false);
      } else {
        onVolumeChange(clamp(next, 0.06, 1));
      }
    }
  };

  // --- KEYPAD ACTIONS ---
  const handleDigitPress = useCallback(
    (digit: string) => {
      if (!powerOn) return;
      walkieAudio.ensureContext();
      walkieAudio.playKeyBeep('digit');
      setNoSignal(false);
      setTypedCode((prev) => {
        if (prev.length >= 7) return prev;
        if (digit === '.') {
          if (prev.includes('.')) return prev;
          return prev.length === 0 ? '0.' : `${prev}.`;
        }
        return prev + digit;
      });
    },
    [powerOn]
  );

  const handleBackspacePress = useCallback(() => {
    if (!powerOn) return;
    walkieAudio.ensureContext();
    walkieAudio.playKeyBeep('clear');
    setNoSignal(false);
    setTypedCode((prev) => prev.slice(0, -1));
  }, [powerOn]);

  const handleClearPress = useCallback(() => {
    if (!powerOn) return;
    walkieAudio.ensureContext();
    walkieAudio.playKeyBeep('clear');
    setNoSignal(false);
    if (typedCode.length > 0) {
      setTypedCode('');
    } else if (resolvedActiveChannel) {
      // If already on a channel and input empty, clearing drops back to static standby
      onSelectChannel(null);
    }
  }, [onSelectChannel, powerOn, resolvedActiveChannel, typedCode.length]);

  const handleConfirmPress = useCallback(() => {
    if (!powerOn) return;
    walkieAudio.ensureContext();
    const candidate = typedCode.trim();
    if (!candidate) {
      walkieAudio.playNoSignalBeep();
      setNoSignal(true);
      onSelectChannel(null);
      return;
    }

    const matched = channels.find((ch) => ch.code.trim() === candidate) ?? null;
    if (matched) {
      walkieAudio.playChannelConnectBeep();
      setNoSignal(false);
      setTypedCode('');
      onSelectChannel(matched);
    } else {
      walkieAudio.playNoSignalBeep();
      setNoSignal(true);
      setTypedCode('');
      onSelectChannel(null);
    }
  }, [channels, onSelectChannel, powerOn, typedCode]);

  const triggerKeyVisual = (key: string) => {
    setPressedKey(key);
    window.setTimeout(() => {
      setPressedKey((curr) => (curr === key ? null : curr));
    }, 110);
  };

  // --- SIDE PTT BUTTON ---
  const handlePttDown = useCallback(() => {
    walkieAudio.ensureContext();
    if (!powerOn) {
      // Pressing PTT also powers on the unit intuitively
      togglePower(true);
      return;
    }
    if (!pttPressed) {
      setPttPressed(true);
      walkieAudio.playPttPress();
    }
  }, [powerOn, pttPressed, togglePower]);

  const handlePttUp = useCallback(() => {
    if (pttPressed) {
      setPttPressed(false);
      walkieAudio.playPttRelease();
    }
  }, [pttPressed]);

  // --- KEYBOARD SHORTCUTS (0-9, Enter, Backspace, Escape, Space for PTT) ---
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        triggerKeyVisual(e.key);
        handleDigitPress(e.key);
      } else if (e.key === '.' || e.key === ',') {
        triggerKeyVisual('.');
        handleDigitPress('.');
      } else if (e.key === 'Enter' || e.key === '#') {
        e.preventDefault();
        triggerKeyVisual('#');
        handleConfirmPress();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        triggerKeyVisual('DEL');
        handleBackspacePress();
      } else if (e.key === 'Escape' || e.key === '*') {
        e.preventDefault();
        triggerKeyVisual('*');
        handleClearPress();
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        handlePttDown();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        handlePttUp();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleBackspacePress, handleClearPress, handleConfirmPress, handleDigitPress, handlePttDown, handlePttUp]);

  // Format LCD code display: "----" when empty, filling slots as digits are pressed
  const formattedDigits =
    typedCode.length === 0
      ? '----'
      : typedCode.length <= 4
      ? typedCode.padEnd(4, '-')
      : typedCode;

  // LED State: OFF = dark, Valid Channel = Green, Static/No Signal = Red
  const isGreenLed = powerOn && Boolean(resolvedActiveChannel);
  const isRedLed = powerOn && !resolvedActiveChannel;

  // Knob cylinder grip offset visual
  const gripShift = ((knobRotation - VOL_MIN_DEG) / (VOL_MAX_DEG - VOL_MIN_DEG)) * 18;

  const keypadRows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['*', '0', '#'],
  ];

  return (
    <div
      dir="ltr"
      className="relative flex flex-col items-center justify-center select-none scale-[0.84] sm:scale-[0.92] lg:scale-100 origin-center"
    >
      {/* --- TOP ANTENNA & TOP POWER/VOLUME KNOB --- */}
      <div className="relative w-[276px] sm:w-[310px] h-[116px] sm:h-[138px] flex items-end justify-between px-7 sm:px-8 pointer-events-none">
        {/* Long Matte Black Helical Police Antenna (Left Shoulder) */}
        <div className="relative flex flex-col items-center pointer-events-auto">
          {/* Rounded Rubber Tip */}
          <div className="w-[10px] h-[10px] rounded-t-full bg-gradient-to-r from-[#2c2e33] via-[#1c1d21] to-[#0a0b0d]" />
          {/* Tapered Long Whip Shaft */}
          <div
            className="w-[11px] sm:w-[12px] h-[86px] sm:h-[106px] -mt-1"
            style={{
              clipPath: 'polygon(14% 0%, 86% 0%, 100% 100%, 0% 100%)',
              background:
                'linear-gradient(90deg, #111214 0%, #2d3036 28%, #1a1b1f 62%, #090a0c 100%)',
            }}
          />
          {/* Ribbed Strain Relief Neck */}
          <div
            className="w-[17px] sm:w-[19px] h-[16px] -mt-0.5 rounded-t-sm"
            style={{
              background:
                'repeating-linear-gradient(180deg, #27292e 0px, #27292e 2px, #0d0e10 2px, #0d0e10 4px)',
            }}
          />
          {/* SMA Threaded Brass/Black Base Collar */}
          <div
            className="w-[24px] sm:w-[26px] h-[11px] rounded-t-[3px] border-t border-white/10"
            style={{
              background:
                'linear-gradient(90deg, #18191c 0%, #3a3d45 35%, #1d1f24 72%, #0c0d0f 100%)',
            }}
          />
        </div>

        {/* Top Rotary Power / Volume Knob (Right Shoulder) */}
        <div className="relative flex flex-col items-center mr-1 pointer-events-auto">
          {/* Indicator Dial Ring */}
          <div className="mb-1 flex items-center gap-1.5 text-[8px] font-dial tracking-wider text-stone-400/70">
            <span className={!powerOn ? 'text-red-400 font-bold' : ''}>OFF</span>
            <span>·</span>
            <span className={powerOn ? 'text-emerald-400 font-bold' : ''}>VOL</span>
          </div>

          <div
            ref={knobRef}
            onPointerDown={handleKnobPointerDown}
            onPointerMove={handleKnobPointerMove}
            onPointerUp={handleKnobPointerUp}
            onPointerCancel={handleKnobPointerUp}
            onWheel={handleKnobWheel}
            role="slider"
            aria-label="بكرة التشغيل ومستوى الصوت"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={powerOn ? Math.round(volume * 100) : 0}
            tabIndex={0}
            className={`relative w-[34px] sm:w-[38px] h-[30px] sm:h-[34px] rounded-t-[6px] border-t border-white/15 shadow-lg overflow-hidden touch-none focus-visible:ring-2 focus-visible:ring-amber-500 outline-none ${
              isDraggingKnob ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{
              background:
                'linear-gradient(90deg, #101113 0%, #2d3036 30%, #1a1c20 68%, #0a0b0d 100%)',
            }}
          >
            {/* Moving Vertical Knurl Ridges simulating rotation */}
            <div
              className="absolute inset-0 opacity-75"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1.5px, transparent 1.5px, transparent 5px)',
                backgroundPositionX: `${gripShift}px`,
              }}
            />
            {/* Top Orange/White Power Indicator Dot */}
            <div
              className="absolute top-1.5 w-1.5 h-1.5 rounded-full transition-all duration-100"
              style={{
                left: `${18 + ((knobRotation - VOL_MIN_DEG) / (VOL_MAX_DEG - VOL_MIN_DEG)) * 64}%`,
                transform: 'translateX(-50%)',
                backgroundColor: powerOn ? '#22c55e' : '#ef4444',
                boxShadow: powerOn ? '0 0 6px #22c55e' : '0 0 4px #ef4444',
              }}
            />
          </div>
          {/* Metal Shaft Collar */}
          <div className="w-[28px] sm:w-[32px] h-[6px] bg-gradient-to-r from-[#23252a] via-[#4d515b] to-[#1a1c20]" />
        </div>
      </div>

      {/* --- MAIN WALKIE-TALKIE BODY WITH SIDE PTT --- */}
      <div className="relative flex items-start justify-center">
        {/* LARGE SIDE PTT BUTTON (Left Side Wall) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            handlePttDown();
          }}
          onPointerUp={(e) => {
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            handlePttUp();
          }}
          onPointerCancel={handlePttUp}
          aria-label="زر التحدث والتشغيل الجانبي PTT"
          className={`relative -mr-2 mt-16 sm:mt-20 w-[22px] sm:w-[26px] h-[106px] sm:h-[122px] rounded-l-[10px] border border-r-0 border-white/10 shadow-xl transition-transform duration-75 cursor-pointer touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
            pttPressed ? 'translate-x-[5px]' : 'translate-x-0 hover:-translate-x-[1px]'
          }`}
          style={{
            background:
              'linear-gradient(90deg, #1b1c20 0%, #2b2d33 45%, #121316 100%)',
          }}
        >
          {/* High-visibility Tactical Orange Accent Groove on PTT */}
          <div
            className={`absolute left-1 top-3 bottom-3 w-[4px] rounded-full transition-colors ${
              pttPressed ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]' : 'bg-amber-600/90'
            }`}
          />
          {/* Tactile horizontal ribs */}
          <div
            className="absolute right-1.5 top-4 bottom-4 w-2 opacity-60"
            style={{
              backgroundImage:
                'repeating-linear-gradient(180deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 2px, transparent 2px, transparent 6px)',
            }}
          />
          {/* Subtle embossed PTT letters */}
          <span className="absolute inset-0 flex items-center justify-center -rotate-90 font-dial text-[8px] font-bold tracking-[0.2em] text-stone-300/60 pointer-events-none pl-1">
            PTT
          </span>
        </button>

        {/* RUGGED MATTE BLACK CHASSIS */}
        <div
          className="walkie-chassis relative z-10 w-[276px] sm:w-[310px] rounded-t-[26px] rounded-b-[32px] p-4 sm:p-5 border border-white/[0.08]"
          style={{
            boxShadow: `
              0 36px 70px -14px rgba(0, 0, 0, 0.92),
              0 16px 32px -8px rgba(0, 0, 0, 0.72),
              inset 0 2px 3px rgba(255, 255, 255, 0.08),
              inset 0 -6px 12px rgba(0, 0, 0, 0.75)
            `,
          }}
        >
          {/* Rubberized Side Bumper Grips (Left & Right) */}
          <div className="rubber-grip absolute left-0 top-14 bottom-12 w-2 rounded-l-md opacity-85 pointer-events-none" />
          <div className="rubber-grip absolute right-0 top-14 bottom-12 w-2 rounded-r-md opacity-85 pointer-events-none" />

          {/* Corner Hex Screws (Top Left/Right) */}
          <div className="flex items-center justify-between px-1 mb-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-[#101113] border border-white/10 shadow-inner flex items-center justify-center">
              <div className="w-1 h-1 rounded-xs bg-[#2c2f36]" />
            </div>

            {/* Small Front LED Indicator + Tactical Badge */}
            <div className="flex items-center gap-2.5">
              <span className="font-dial text-[9px] tracking-[0.26em] text-stone-400/75 font-semibold">
                TAC-COM
              </span>
              {/* Recessed LED Dome */}
              <div className="p-[2px] rounded-full bg-[#0b0c0e] border border-white/10 shadow-inner">
                <div
                  aria-label={
                    !powerOn
                      ? 'المؤشر مطفأ'
                      : isGreenLed
                      ? 'موجة صحيحة متصلة'
                      : 'تشويش أو لا توجد إشارة'
                  }
                  className="w-3 h-3 rounded-full transition-all duration-150"
                  style={{
                    backgroundColor: !powerOn
                      ? '#1f2024'
                      : isGreenLed
                      ? '#22c55e'
                      : '#ef4444',
                    boxShadow: !powerOn
                      ? 'inset 0 1px 2px rgba(0,0,0,0.8)'
                      : isGreenLed
                      ? '0 0 12px rgba(34,197,94,0.95), inset 0 1px 2px rgba(255,255,255,0.65)'
                      : '0 0 12px rgba(239,68,68,0.95), inset 0 1px 2px rgba(255,255,255,0.5)',
                  }}
                />
              </div>
            </div>

            <div className="w-2.5 h-2.5 rounded-full bg-[#101113] border border-white/10 shadow-inner flex items-center justify-center">
              <div className="w-1 h-1 rounded-xs bg-[#2c2f36]" />
            </div>
          </div>

          {/* 1. FRONT SPEAKER GRILLE */}
          <div
            className="relative h-[88px] sm:h-[98px] rounded-xl overflow-hidden border border-black/80 mb-3.5"
            style={{
              boxShadow:
                'inset 0 5px 12px rgba(0,0,0,0.9), 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            {/* Speaker Cone Depth Silhouette */}
            <div
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at center, #060607 0%, #141518 52%, #0a0b0c 100%)',
              }}
            >
              <div className="w-20 h-20 rounded-full border border-white/[0.03] bg-black/50" />
            </div>

            {/* Perforated Mesh */}
            <div className="walkie-speaker absolute inset-0" />

            {/* Rugged Horizontal Protective Slats */}
            <div className="absolute inset-0 flex flex-col justify-evenly py-1.5 pointer-events-none">
              {[0, 1, 2, 3, 4].map((bar) => (
                <div
                  key={bar}
                  className="h-[3px] w-full bg-gradient-to-b from-[#2a2c31] via-[#1b1c20] to-[#0a0b0d] opacity-85 shadow-sm"
                />
              ))}
            </div>

            {/* Pinhole Mic Slot at bottom right of grille */}
            <div className="absolute bottom-2 right-3 flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-black border border-white/10" />
              <span className="font-dial text-[7px] tracking-widest text-stone-500">MIC</span>
            </div>
          </div>

          {/* 2. CENTER LCD SCREEN */}
          <div
            className="relative rounded-xl p-[4px] mb-4 border border-white/[0.06]"
            style={{
              background: 'linear-gradient(180deg, #0b0c0e 0%, #181a1e 100%)',
              boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.9), 0 1px 0 rgba(255,255,255,0.05)',
            }}
          >
            <div
              className="relative h-[86px] sm:h-[94px] rounded-lg overflow-hidden px-3 py-2 flex flex-col justify-between transition-all duration-200"
              style={{
                backgroundColor: powerOn ? '#8da786' : '#171b18',
                backgroundImage: powerOn
                  ? 'radial-gradient(ellipse at 50% 45%, #a7c29f 0%, #7f9a78 85%)'
                  : 'linear-gradient(180deg, #131614 0%, #1b201c 100%)',
                boxShadow: powerOn
                  ? 'inset 0 3px 10px rgba(18, 34, 18, 0.35), 0 0 18px rgba(141, 167, 134, 0.18)'
                  : 'inset 0 4px 12px rgba(0, 0, 0, 0.85)',
              }}
            >
              {/* Subtle LCD Matrix Grid */}
              <div className="lcd-pixel-grid absolute inset-0 pointer-events-none opacity-65" />

              {powerOn ? (
                <>
                  {/* Top LCD Status Strip */}
                  <div className="relative z-10 flex items-center justify-between text-[10px] font-dial-mono font-bold text-[#142316]/85">
                    <div className="flex items-center gap-1.5">
                      {/* Signal Strength Bars */}
                      <div className="flex items-end gap-[2px] h-2.5">
                        {[1, 2, 3, 4].map((bar) => (
                          <div
                            key={bar}
                            className={`w-[2.5px] rounded-t-[1px] ${
                              resolvedActiveChannel
                                ? 'bg-[#142316]'
                                : bar === 1
                                ? 'bg-[#142316]/35'
                                : 'bg-[#142316]/15'
                            }`}
                            style={{ height: `${bar * 2.5}px` }}
                          />
                        ))}
                      </div>
                      {pttPressed && (
                        <span className="px-1 bg-[#142316] text-[#9cb895] rounded-[2px] text-[8px] leading-tight">
                          TX
                        </span>
                      )}
                    </div>

                    <span>
                      {resolvedActiveChannel ? `CH ${resolvedActiveChannel.code}` : 'VHF'}
                    </span>

                    <span>VOL {Math.round(volume * 100)}%</span>
                  </div>

                  {/* Main LCD Center Readout */}
                  <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center">
                    {typedCode.length > 0 ? (
                      <div className="font-dial-mono text-2xl sm:text-[26px] font-bold tracking-[0.22em] text-[#111f13] leading-none">
                        {formattedDigits}
                      </div>
                    ) : noSignal ? (
                      <div className="font-dial-mono text-lg sm:text-xl font-bold tracking-[0.14em] text-[#111f13] animate-pulse">
                        NO SIGNAL
                      </div>
                    ) : resolvedActiveChannel ? (
                      <div className="flex flex-col items-center gap-0.5 max-w-full">
                        <span
                          dir="rtl"
                          className="text-sm sm:text-[15px] font-bold text-[#111f13] truncate max-w-[220px]"
                        >
                          {resolvedActiveChannel.name}
                        </span>
                        <span className="font-dial-mono text-[10px] font-bold tracking-[0.2em] text-[#142316]/75">
                          FREQ {resolvedActiveChannel.code} · LOCKED
                        </span>
                      </div>
                    ) : (
                      <div className="font-dial-mono text-2xl sm:text-[26px] font-bold tracking-[0.24em] text-[#111f13]/90 leading-none">
                        ----
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="relative z-10 flex-1 flex items-center justify-center">
                  <span className="font-dial-mono text-xs tracking-[0.3em] text-white/[0.06]">
                    ----
                  </span>
                </div>
              )}

              {/* Protective Glass Specular Highlight */}
              <div
                className="absolute inset-0 pointer-events-none z-20"
                style={{
                  background:
                    'linear-gradient(130deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 35%, transparent 60%)',
                }}
              />
            </div>
          </div>

          {/* 2.5 TACTICAL SOFT-KEYS BAR (BACKSPACE / DECIMAL '.' / CLEAR) */}
          <div className="grid grid-cols-3 gap-2 mb-2.5 px-1">
            <button
              type="button"
              onPointerDown={() => setPressedKey('DEL')}
              onPointerUp={() => setPressedKey(null)}
              onPointerLeave={() => setPressedKey(null)}
              onClick={handleBackspacePress}
              aria-label="حذف آخر رقم"
              className={`h-7 rounded-md border border-white/[0.08] bg-gradient-to-b from-[#25272d] to-[#17181c] text-stone-300 font-dial-mono text-xs font-bold flex items-center justify-center transition-all duration-75 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                pressedKey === 'DEL'
                  ? 'translate-y-[1px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]'
                  : 'shadow-[0_2px_0_#070809,inset_0_1px_0_rgba(255,255,255,0.08)] hover:brightness-110'
              }`}
            >
              ◀
            </button>

            <button
              type="button"
              onPointerDown={() => setPressedKey('.')}
              onPointerUp={() => setPressedKey(null)}
              onPointerLeave={() => setPressedKey(null)}
              onClick={() => handleDigitPress('.')}
              aria-label="نقطة عشرية"
              className={`h-7 rounded-md border border-white/[0.1] bg-gradient-to-b from-[#2c2f36] to-[#1a1c20] text-amber-200 font-dial-mono text-lg font-bold leading-none flex items-center justify-center pb-1 transition-all duration-75 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                pressedKey === '.'
                  ? 'translate-y-[1px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]'
                  : 'shadow-[0_2px_0_#070809,inset_0_1px_0_rgba(255,255,255,0.1)] hover:brightness-110'
              }`}
            >
              .
            </button>

            <button
              type="button"
              onPointerDown={() => setPressedKey('CLR')}
              onPointerUp={() => setPressedKey(null)}
              onPointerLeave={() => setPressedKey(null)}
              onClick={handleClearPress}
              aria-label="مسح الكل"
              className={`h-7 rounded-md border border-white/[0.08] bg-gradient-to-b from-[#25272d] to-[#17181c] text-stone-300 font-dial text-[10px] tracking-wider font-bold flex items-center justify-center transition-all duration-75 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                pressedKey === 'CLR'
                  ? 'translate-y-[1px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]'
                  : 'shadow-[0_2px_0_#070809,inset_0_1px_0_rgba(255,255,255,0.08)] hover:brightness-110'
              }`}
            >
              CLR
            </button>
          </div>

          {/* 3. FULL NUMERIC KEYPAD (0-9, * CLEAR, # CONFIRM) */}
          <div className="rounded-2xl bg-[#111215] p-2.5 sm:p-3 border border-white/[0.05] shadow-[inset_0_3px_8px_rgba(0,0,0,0.8)]">
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
              {keypadRows.flat().map((key) => {
                const isConfirm = key === '#';
                const isClear = key === '*';
                const isPressed = pressedKey === key;

                return (
                  <button
                    key={key}
                    type="button"
                    onPointerDown={() => setPressedKey(key)}
                    onPointerUp={() => setPressedKey(null)}
                    onPointerLeave={() => setPressedKey(null)}
                    onClick={() => {
                      if (isConfirm) {
                        handleConfirmPress();
                      } else if (isClear) {
                        handleClearPress();
                      } else {
                        handleDigitPress(key);
                      }
                    }}
                    aria-label={
                      isConfirm
                        ? 'تأكيد وإرسال'
                        : isClear
                        ? 'مسح'
                        : `رقم ${key}`
                    }
                    className={`relative h-10 sm:h-11 rounded-lg border flex flex-col items-center justify-center transition-all duration-75 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                      isPressed
                        ? 'translate-y-[1.5px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]'
                        : 'shadow-[0_3px_0_#070809,0_4px_6px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.1)] hover:brightness-110'
                    } ${
                      isConfirm
                        ? 'bg-gradient-to-b from-[#1f4d32] to-[#133320] border-emerald-500/35 text-emerald-100'
                        : isClear
                        ? 'bg-gradient-to-b from-[#542121] to-[#361313] border-red-500/35 text-red-100'
                        : 'bg-gradient-to-b from-[#2b2d33] to-[#1c1d22] border-white/[0.08] text-stone-100'
                    }`}
                  >
                    <span className="font-dial-mono text-base sm:text-lg font-bold leading-none">
                      {key}
                    </span>
                    {(isConfirm || isClear) && (
                      <span
                        className={`mt-1 w-4 h-[2px] rounded-full ${
                          isConfirm ? 'bg-emerald-400' : 'bg-red-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lower Recessed Grip Chin */}
          <div className="mt-3.5 flex items-center justify-center gap-1.5 opacity-40">
            <div className="w-8 h-1 rounded-full bg-black shadow-inner" />
            <div className="w-2 h-1 rounded-full bg-black shadow-inner" />
            <div className="w-8 h-1 rounded-full bg-black shadow-inner" />
          </div>
        </div>
      </div>

      {/* Tabletop Contact Shadow */}
      <div
        className="mt-2 w-[230px] sm:w-[260px] h-5 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.38) 55%, transparent 78%)',
          filter: 'blur(6px)',
        }}
      />
    </div>
  );
}
