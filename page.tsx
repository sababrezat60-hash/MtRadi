'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import PoliceWalkieTalkie from '@/components/PoliceWalkieTalkie';
import ChannelSettingsButton from '@/components/ChannelSettingsButton';
import {
  DEFAULT_WALKIE_CHANNELS,
  WalkieChannel,
  walkieAudio,
} from '@/lib/walkie-audio';

export default function HomePage() {
  const [channels, setChannels] = useState<WalkieChannel[]>(DEFAULT_WALKIE_CHANNELS);
  const [powerOn, setPowerOn] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.72);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [visitedChannelIds, setVisitedChannelIds] = useState<Set<string>>(() => new Set());
  const [isHacked, setIsHacked] = useState<boolean>(false);

  const hackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    walkieAudio.syncChannels(channels);
  }, [channels]);

  useEffect(() => {
    return () => {
      if (hackTimerRef.current !== null) {
        clearTimeout(hackTimerRef.current);
      }
      walkieAudio.dispose();
    };
  }, []);

  const handlePowerChange = useCallback((nextPower: boolean) => {
    setPowerOn(nextPower);
    if (!nextPower && hackTimerRef.current !== null) {
      clearTimeout(hackTimerRef.current);
      hackTimerRef.current = null;
    }
  }, []);

  const handleSelectChannel = useCallback(
    (ch: WalkieChannel | null) => {
      setActiveChannelId(ch?.id ?? null);

      if (!ch) return;

      setVisitedChannelIds((prev) => {
        const next = new Set(prev);
        next.add(ch.id);

        // Required channels: all media-bound channels (15.5, 24.4, 99.9, 10, 67.8)
        // or all channels if none have attached audio files
        const mediaChannels = channels.filter((item) => Boolean(item.audioUrl));
        const required = mediaChannels.length > 0 ? mediaChannels : channels;

        const allEntered =
          required.length > 0 && required.every((item) => next.has(item.id));

        if (allEntered && !isHacked) {
          if (hackTimerRef.current !== null) {
            clearTimeout(hackTimerRef.current);
          }
          hackTimerRef.current = window.setTimeout(() => {
            setActiveChannelId(null);
            setIsHacked(true);
            walkieAudio.playHackAlarm();
          }, 1600);
        }

        return next;
      });
    },
    [channels, isHacked]
  );

  const handleUpdateChannel = useCallback(
    (
      id: string,
      patch: Partial<Pick<WalkieChannel, 'code' | 'name' | 'audioUrl' | 'fileName'>>
    ) => {
      setChannels((prev) =>
        prev.map((ch) => (ch.id === id ? { ...ch, ...patch } : ch))
      );
    },
    []
  );

  const handleReboot = useCallback(() => {
    if (hackTimerRef.current !== null) {
      clearTimeout(hackTimerRef.current);
      hackTimerRef.current = null;
    }
    walkieAudio.playPowerSwitch(true);
    setIsHacked(false);
    setVisitedChannelIds(new Set());
    setActiveChannelId(null);
  }, []);

  const activeChannel =
    !isHacked && activeChannelId
      ? channels.find((c) => c.id === activeChannelId) ?? null
      : null;

  return (
    <main
      className="relative h-dvh w-screen overflow-hidden flex items-center justify-center"
      style={{
        backgroundColor: '#0b0c0f',
        backgroundImage: `
          radial-gradient(ellipse 68% 58% at 50% 44%, rgba(44, 52, 64, 0.28) 0%, rgba(16, 18, 22, 0.8) 58%, #07080a 100%),
          linear-gradient(180deg, #101216 0%, #0b0c0f 65%, #060708 100%)
        `,
      }}
    >
      {/* Subtle studio tabletop surface below */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] border-t border-white/[0.025]"
        style={{
          background:
            'linear-gradient(180deg, rgba(20, 23, 28, 0.4) 0%, rgba(7, 8, 10, 0.94) 100%)',
        }}
      />

      {/* Minimal Settings Icon in Corner Outside Device */}
      <ChannelSettingsButton
        channels={channels}
        onUpdateChannel={handleUpdateChannel}
      />

      {/* Sole Centerpiece Hero: Police Walkie-Talkie */}
      <PoliceWalkieTalkie
        channels={channels}
        powerOn={powerOn && !isHacked}
        onPowerChange={handlePowerChange}
        volume={volume}
        onVolumeChange={setVolume}
        activeChannel={activeChannel}
        onSelectChannel={handleSelectChannel}
      />

      {/* Full-Screen Red Alert Overlay When All Channels Are Entered */}
      <AnimatePresence>
        {isHacked && (
          <motion.div
            dir="rtl"
            role="alertdialog"
            aria-modal="true"
            aria-label="تم تهكير الراديو"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center select-none"
            style={{
              backgroundColor: '#8b0000',
              backgroundImage: `
                radial-gradient(circle at 50% 45%, rgba(220, 38, 38, 0.92) 0%, rgba(127, 29, 29, 0.96) 55%, rgba(45, 5, 5, 1) 100%),
                repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.14) 0px, rgba(0, 0, 0, 0.14) 1px, transparent 1px, transparent 4px)
              `,
            }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col items-center gap-6 max-w-xl"
            >
              <div className="w-20 h-20 rounded-full bg-black/30 border-2 border-red-200/50 flex items-center justify-center shadow-[0_0_45px_rgba(254,202,202,0.45)]">
                <ShieldAlert className="w-11 h-11 text-red-50" strokeWidth={2} />
              </div>

              <h1
                className="text-4xl sm:text-6xl font-bold text-white tracking-tight drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
                style={{ textWrap: 'balance' }}
              >
                تم تهكير الراديو
              </h1>

              <button
                type="button"
                onClick={handleReboot}
                className="mt-4 px-6 py-3 rounded-xl bg-black/45 hover:bg-black/65 border border-red-200/30 text-red-50 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <RotateCcw className="w-4 h-4" />
                <span>إعادة تشغيل الجهاز</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
