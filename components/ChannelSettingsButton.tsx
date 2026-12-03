'use client';

import React, { useRef, useState } from 'react';
import { Settings, X, Upload, RotateCcw, Music } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { WalkieChannel, walkieAudio } from '@/lib/walkie-audio';

interface ChannelSettingsButtonProps {
  channels: WalkieChannel[];
  onUpdateChannel: (
    id: string,
    patch: Partial<Pick<WalkieChannel, 'code' | 'name' | 'audioUrl' | 'fileName'>>
  ) => void;
}

export default function ChannelSettingsButton({
  channels,
  onUpdateChannel,
}: ChannelSettingsButtonProps) {
  const [open, setOpen] = useState(false);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const handleFilePick = (channel: WalkieChannel, file: File) => {
    walkieAudio.ensureContext();
    if (channel.audioUrl) {
      URL.revokeObjectURL(channel.audioUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    onUpdateChannel(channel.id, {
      audioUrl: nextUrl,
      fileName: file.name,
    });
  };

  const handleClearAudio = (channel: WalkieChannel) => {
    if (channel.audioUrl) {
      URL.revokeObjectURL(channel.audioUrl);
    }
    onUpdateChannel(channel.id, {
      audioUrl: undefined,
      fileName: undefined,
    });
  };

  return (
    <>
      {/* Small Settings Icon in Corner Outside Device Body */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="إعدادات الموجات الخمس"
        title="إعدادات الموجات"
        className="fixed top-5 left-5 z-40 w-10 h-10 rounded-full flex items-center justify-center bg-[#18191d]/85 hover:bg-[#23252b] border border-white/10 hover:border-white/25 text-stone-300/80 hover:text-white shadow-lg backdrop-blur-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
      >
        <Settings className="w-4.5 h-4.5" strokeWidth={1.8} />
      </button>

      {/* Channel Configuration Modal */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          >
            <motion.div
              dir="rtl"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[86dvh] flex flex-col rounded-2xl bg-[#16171a] border border-white/10 shadow-2xl text-stone-100 overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
                <h2 className="text-base font-semibold text-stone-100">
                  تخصيص الموجات
                </h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="إغلاق"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 5 Channel Slots */}
              <div className="p-5 space-y-3.5 overflow-y-auto">
                {channels.map((ch, idx) => (
                  <div
                    key={ch.id}
                    className="rounded-xl bg-[#101114] border border-white/[0.07] p-3.5 space-y-3"
                  >
                    <div className="flex items-center gap-3">
                      {/* Channel Number Code Input */}
                      <div className="w-24 shrink-0">
                        <label
                          htmlFor={`ch-code-${ch.id}`}
                          className="block text-[11px] text-stone-400 mb-1"
                        >
                          رقم الموجة {idx + 1}
                        </label>
                        <input
                          id={`ch-code-${ch.id}`}
                          dir="ltr"
                          type="text"
                          inputMode="decimal"
                          maxLength={7}
                          value={ch.code}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9.]/g, '');
                            onUpdateChannel(ch.id, { code: digits });
                          }}
                          className="w-full rounded-lg bg-[#191b20] border border-white/10 px-2.5 py-1.5 text-center font-dial-mono text-sm font-bold text-emerald-400 focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      {/* Channel Display Name Input */}
                      <div className="flex-1 min-w-0">
                        <label
                          htmlFor={`ch-name-${ch.id}`}
                          className="block text-[11px] text-stone-400 mb-1"
                        >
                          الاسم الظاهر على الشاشة
                        </label>
                        <input
                          id={`ch-name-${ch.id}`}
                          type="text"
                          maxLength={32}
                          value={ch.name}
                          onChange={(e) =>
                            onUpdateChannel(ch.id, { name: e.target.value })
                          }
                          className="w-full rounded-lg bg-[#191b20] border border-white/10 px-3 py-1.5 text-sm text-stone-100 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Audio File Upload Row */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <input
                        ref={(el) => {
                          fileInputRefs.current[ch.id] = el;
                        }}
                        type="file"
                        accept="audio/*,.mp3,.wav,.ogg,.m4a"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            handleFilePick(ch, file);
                          }
                          e.target.value = '';
                        }}
                        className="hidden"
                      />

                      <div className="flex items-center gap-2 min-w-0 text-xs text-stone-400">
                        <Music className="w-3.5 h-3.5 shrink-0 text-stone-500" />
                        <span className="truncate">
                          {ch.fileName ? ch.fileName : 'صوت مدمج افتراضي'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {ch.audioUrl && (
                          <button
                            type="button"
                            onClick={() => handleClearAudio(ch)}
                            title="العودة للصوت الافتراضي"
                            className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-400 hover:text-stone-100 text-xs flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => fileInputRefs.current[ch.id]?.click()}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>رفع MP3 / WAV</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-white/[0.08] flex justify-end">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-stone-950 font-semibold text-sm transition-colors cursor-pointer"
                >
                  تم
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
