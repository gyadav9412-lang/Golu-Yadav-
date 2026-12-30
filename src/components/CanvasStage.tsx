import React, { useEffect, useRef, useState } from 'react';
import {
  Magnet,
  Pause,
  Play,
  Redo2,
  SkipBack,
  SkipForward,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  AspectRatio,
  CanvasElement,
  MediaAsset,
  SelectionTarget,
  StudioProjectState,
  SubtitleCue,
  TimelineClip,
} from '../types/studio';
import {
  composeFilterCss,
  formatTimecode,
  getAspectDimensions,
  getClipDuration,
} from '../utils/studioHelpers';

interface CanvasStageProps {
  project: StudioProjectState;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  selection: SelectionTarget;
  snapEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  activeClip: TimelineClip | null;
  activeAsset: MediaAsset | null;
  activeSubtitle: SubtitleCue | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onChangeAspect: (ratio: AspectRatio) => void;
  onToggleSnap: () => void;
  onSelect: (target: SelectionTarget) => void;
  onCommitSnapshot: () => void;
  onUpdateElement: (id: string, patch: Partial<CanvasElement>, commit?: boolean) => void;
  onDeleteElement: (id: string) => void;
  onDropPreset: (payload: string, xPct: number, yPct: number) => void;
  onDropFiles: (files: FileList) => void;
  onLoadSample: () => void;
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  project,
  currentTime,
  totalDuration,
  isPlaying,
  selection,
  snapEnabled,
  canUndo,
  canRedo,
  activeClip,
  activeAsset,
  activeSubtitle,
  videoRef,
  onTogglePlay,
  onSeek,
  onUndo,
  onRedo,
  onChangeAspect,
  onToggleSnap,
  onSelect,
  onCommitSnapshot,
  onUpdateElement,
  onDeleteElement,
  onDropPreset,
  onDropFiles,
  onLoadSample,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragCommittedRef = useRef(false);
  const [dragState, setDragState] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    mode: 'move' | 'resize';
    origW: number;
  } | null>(null);
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [isFileHover, setIsFileHover] = useState(false);

  const dims = getAspectDimensions(project.aspectRatio);
  const visibleElements = project.elements.filter(
    (el) => currentTime >= el.start && currentTime <= el.end
  );

  // Sync video element time when scrubbed/paused or clip changes
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeClip || activeAsset?.type !== 'video') return;
    const localTime = Math.max(0, currentTime - activeClip.start);
    const targetSrcTime = Math.min(
      activeClip.outPoint,
      activeClip.inPoint + localTime * activeClip.speed
    );
    if (Math.abs(vid.currentTime - targetSrcTime) > (isPlaying ? 0.32 : 0.04)) {
      try {
        vid.currentTime = targetSrcTime;
      } catch {
        // Ignore seek while loading metadata
      }
    }
    vid.playbackRate = Math.max(0.25, Math.min(4, activeClip.speed));
    vid.muted = activeClip.muted;
    vid.volume = Math.max(0, Math.min(1, activeClip.volume));
    if (isPlaying && vid.paused) {
      void vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
  }, [currentTime, activeClip, activeAsset, isPlaying, videoRef]);

  // Global pointer drag handling for smooth Canva-style dragging on mouse + touch
  useEffect(() => {
    if (!dragState) return;
    dragCommittedRef.current = false;
    const handleMove = (e: PointerEvent) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dxPx = e.clientX - dragState.startX;
      const dyPx = e.clientY - dragState.startY;
      if (!dragCommittedRef.current && Math.hypot(dxPx, dyPx) < 3) return;
      if (!dragCommittedRef.current) {
        dragCommittedRef.current = true;
        onCommitSnapshot();
      }
      const dxPct = (dxPx / rect.width) * 100;
      const dyPct = (dyPx / rect.height) * 100;

      if (dragState.mode === 'move') {
        let nx = Math.max(6, Math.min(94, dragState.origX + dxPct));
        let ny = Math.max(6, Math.min(94, dragState.origY + dyPct));
        let sx = false;
        let sy = false;
        if (snapEnabled) {
          if (Math.abs(nx - 50) < 2.2) {
            nx = 50;
            sx = true;
          }
          if (Math.abs(ny - 50) < 2.2) {
            ny = 50;
            sy = true;
          }
        }
        setSnapGuide({ x: sx, y: sy });
        onUpdateElement(dragState.id, { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) }, false);
      } else {
        const nw = Math.max(10, Math.min(82, dragState.origW + dxPct * 1.6));
        onUpdateElement(dragState.id, { width: Number(nw.toFixed(2)) }, false);
      }
    };
    const handleUp = () => {
      setSnapGuide({ x: false, y: false });
      dragCommittedRef.current = false;
      setDragState(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragState, snapEnabled, onUpdateElement, onCommitSnapshot]);

  const filterCss = activeClip
    ? composeFilterCss(
        activeClip.filter !== 'none' ? activeClip.filter : project.globalFilter,
        activeClip.brightness + project.globalBrightness,
        activeClip.contrast + project.globalContrast,
        activeClip.saturation + project.globalSaturation
      )
    : 'none';

  // Compute subtle live zoom/transition motion
  let dynamicTransform = 'scale(1)';
  let dynamicOpacity = 1;
  if (activeClip) {
    const local = Math.max(0, currentTime - activeClip.start);
    const dur = getClipDuration(activeClip);
    const kb = activeAsset?.type === 'image' ? (local / dur) * 0.035 : 0;
    let scale = activeClip.zoomScale + kb;
    if (activeClip.transitionIn === 'zoom-punch' && local < 0.32) {
      scale *= 1 + (1 - local / 0.32) * 0.14;
    } else if (activeClip.transitionIn === 'crossfade' && local < 0.38) {
      dynamicOpacity = Math.max(0.25, local / 0.38);
    } else if (activeClip.transitionIn === 'whip-slide' && local < 0.28) {
      const shift = (1 - local / 0.28) * 10;
      dynamicTransform = `scale(${scale.toFixed(3)}) translateX(${shift.toFixed(2)}%)`;
    }
    if (dynamicTransform === 'scale(1)') {
      dynamicTransform = `scale(${scale.toFixed(3)})`;
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes('Files')) {
      setIsFileHover(true);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsFileHover(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
      return;
    }
    const preset = e.dataTransfer.getData('application/x-framecut-preset');
    if (preset && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      const xPct = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(10, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100));
      onDropPreset(preset, xPct, yPct);
    }
  };

  const hasMedia = project.clips.length > 0;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 stage-grid-bg">
      {/* Main Centered Canvas Viewport */}
      <div
        className="flex-1 flex items-center justify-center p-3 sm:p-5 lg:p-6 min-h-0 overflow-hidden relative"
        onDragOver={handleDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsFileHover(false);
          }
        }}
        onDrop={handleDrop}
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelect(null);
        }}
      >
        <div
          ref={stageRef}
          className="relative bg-[#07080B] overflow-hidden shadow-2xl shadow-black/60 border border-[#262B3A]/80 select-none"
          style={{
            aspectRatio: `${dims.w} / ${dims.h}`,
            maxHeight: '100%',
            maxWidth: '100%',
            width: project.aspectRatio === '16:9' ? '100%' : 'auto',
            height: project.aspectRatio === '9:16' ? '100%' : 'auto',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelect(null);
          }}
        >
          {/* Active Media Layer */}
          {!hasMedia ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#11141E] to-[#0B0D12]">
              <div className="w-12 h-12 rounded-2xl bg-[#1C202C] border border-[#262B3A] flex items-center justify-center mb-4">
                <Upload className="w-5 h-5 text-[#A78BFA]" />
              </div>
              <h2 className="text-lg sm:text-xl font-semibold text-[#F4F6FB] tracking-tight max-w-md [text-wrap:balance]">
                Drop your YouTube video here
              </h2>
              <p className="text-xs sm:text-sm text-[#98A2B3] mt-1.5 max-w-sm">
                Instant local loading for large 4K & 20-minute+ files. Zero upload wait and no watermark on export.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
                <label className="cursor-pointer min-h-[40px] px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0">
                  <Upload className="w-4 h-4" />
                  Select Video / Media
                  <input
                    type="file"
                    accept="video/*,audio/*,image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) onDropFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={onLoadSample}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1C202C] hover:bg-[#252A3A] border border-[#262B3A] text-[#F4F6FB] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  Open Sample Project
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeAsset?.type === 'video' && (
                <video
                  ref={videoRef}
                  src={activeAsset.url}
                  playsInline
                  preload="auto"
                  className={`w-full h-full ${activeClip?.fitMode === 'contain' ? 'object-contain' : 'object-cover'} transition-opacity duration-150`}
                  style={{
                    filter: filterCss,
                    transform: dynamicTransform,
                    opacity: dynamicOpacity,
                  }}
                />
              )}
              {activeAsset?.type === 'image' && (
                <img
                  src={activeAsset.url}
                  alt={activeAsset.name}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full ${activeClip?.fitMode === 'contain' ? 'object-contain' : 'object-cover'} pointer-events-none transition-opacity duration-150`}
                  style={{
                    filter: filterCss,
                    transform: dynamicTransform,
                    opacity: dynamicOpacity,
                  }}
                />
              )}
            </>
          )}

          {/* Subtle Cinematic Vignette */}
          {hasMedia && project.vignette && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at center, rgba(0,0,0,0) 48%, rgba(0,0,0,0.48) 100%)',
              }}
            />
          )}

          {/* Snap Center Guides */}
          {snapGuide.x && (
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-[#7C3AED]/90 pointer-events-none z-30" />
          )}
          {snapGuide.y && (
            <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-[#7C3AED]/90 pointer-events-none z-30" />
          )}

          {/* Canva-Style Drag-and-Drop Overlay Elements */}
          {visibleElements.map((el) => {
            const isSelected = selection?.kind === 'element' && selection.id === el.id;
            return (
              <div
                key={el.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelect({ kind: 'element', id: el.id });
                  setDragState({
                    id: el.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: el.x,
                    origY: el.y,
                    origW: el.width,
                    mode: 'move',
                  });
                }}
                style={{
                  left: `${el.x}%`,
                  top: `${el.y}%`,
                  width: `${el.width}%`,
                  opacity: el.opacity,
                  transform: `translate(-50%, -50%) rotate(${el.rotation}deg)`,
                }}
                className={`absolute cursor-grab active:cursor-grabbing touch-none z-20 transition-shadow ${
                  isSelected ? 'ring-2 ring-[#7C3AED] ring-offset-1 ring-offset-black/40 rounded-lg' : ''
                }`}
              >
                {el.type === 'lower-third' && (
                  <div
                    className="px-3.5 py-2 rounded-lg backdrop-blur-md flex items-center gap-2.5 shadow-lg"
                    style={{ backgroundColor: el.bgColor }}
                  >
                    <div
                      className="w-1 self-stretch rounded-full shrink-0"
                      style={{ backgroundColor: el.accentColor }}
                    />
                    <div className="min-w-0 text-left">
                      <div
                        className="font-bold leading-tight truncate text-xs sm:text-sm md:text-base"
                        style={{ color: el.color, fontFamily: 'var(--font-display)' }}
                      >
                        {el.text}
                      </div>
                      {el.subtext && (
                        <div className="text-[10px] sm:text-xs text-slate-300 truncate leading-tight mt-0.5">
                          {el.subtext}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {(el.type === 'cta' || el.type === 'badge') && (
                  <div
                    className="px-3 py-1.5 rounded-lg text-center shadow-lg"
                    style={{ backgroundColor: el.bgColor, color: el.color }}
                  >
                    <div
                      className="font-extrabold tracking-wide leading-tight text-[11px] sm:text-xs md:text-sm"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {el.text}
                    </div>
                    {el.subtext && (
                      <div className="text-[9px] sm:text-[10px] opacity-90 leading-tight">
                        {el.subtext}
                      </div>
                    )}
                  </div>
                )}

                {el.type === 'text' && (
                  <div
                    className="px-3 py-1.5 rounded-lg text-center font-extrabold leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]"
                    style={{
                      color: el.color,
                      backgroundColor: el.bgColor,
                      fontSize: 'clamp(13px, 2.2vw, 28px)',
                      fontFamily: 'var(--font-display)',
                    }}
                  >
                    {el.text}
                  </div>
                )}

                {el.type === 'shape' && (
                  <div
                    className="w-full"
                    style={{
                      height: el.shapeKind === 'highlight-bar' ? '12px' : '48px',
                      backgroundColor: el.bgColor || el.accentColor,
                      borderRadius: el.shapeKind === 'circle' ? '9999px' : '12px',
                      aspectRatio: el.shapeKind === 'circle' ? '1 / 1' : undefined,
                      clipPath:
                        el.shapeKind === 'arrow-right'
                          ? 'polygon(0% 30%, 62% 30%, 62% 4%, 100% 50%, 62% 96%, 62% 70%, 0% 70%)'
                          : undefined,
                    }}
                  />
                )}

                {el.type === 'image' && el.imageUrl && (
                  <img
                    src={el.imageUrl}
                    alt={el.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto rounded-lg pointer-events-none shadow-lg"
                  />
                )}

                {/* Selection handles (resize & delete) */}
                {isSelected && (
                  <>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteElement(el.id);
                      }}
                      title="Remove element"
                      className="absolute -top-3 -right-3 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-md cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDragState({
                          id: el.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: el.x,
                          origY: el.y,
                          origW: el.width,
                          mode: 'resize',
                        });
                      }}
                      title="Drag to resize"
                      className="absolute -bottom-4 -right-4 w-9 h-9 flex items-center justify-center cursor-nwse-resize touch-none"
                    >
                      <div className="w-3.5 h-3.5 rounded-full bg-white border-2 border-[#7C3AED] shadow" />
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {/* Animated Hinglish / English Word-by-Word Subtitles */}
          {project.subtitlesEnabled && activeSubtitle && (
            <div
              key={activeSubtitle.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ kind: 'subtitle', id: activeSubtitle.id });
              }}
              className={`absolute left-1/2 -translate-x-1/2 z-20 max-w-[90%] text-center cursor-pointer animate-caption-pop ${
                project.subtitleStyle === 'minimal-bottom' ? 'bottom-[7%]' : 'bottom-[11%]'
              }`}
            >
              <div
                className={`inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 px-3 py-1.5 rounded-lg leading-snug ${
                  project.subtitleStyle === 'creator-pop'
                    ? 'bg-[#0B0D12]/80 backdrop-blur-sm'
                    : project.subtitleStyle === 'clean-doc'
                    ? 'bg-[#0E1118]/78 backdrop-blur-sm'
                    : project.subtitleStyle === 'minimal-bottom'
                    ? 'bg-black/65'
                    : 'bg-transparent'
                }`}
              >
                {(activeSubtitle.words.length > 0
                  ? activeSubtitle.words
                  : [{ text: activeSubtitle.text, start: activeSubtitle.start, end: activeSubtitle.end }]
                ).map((word, idx) => {
                  const active = currentTime >= word.start && currentTime <= word.end + 0.08;
                  const isHormozi = project.subtitleStyle === 'hormozi';
                  const isPop = project.subtitleStyle === 'creator-pop';
                  return (
                    <span
                      key={idx}
                      style={{ fontFamily: 'var(--font-display)' }}
                      className={`transition-transform duration-100 ${
                        isHormozi
                          ? 'text-base sm:text-xl md:text-2xl font-extrabold uppercase tracking-wide [text-shadow:0_2px_0_#000,0_0_8px_rgba(0,0,0,0.95)]'
                          : isPop
                          ? 'text-sm sm:text-lg md:text-xl font-bold [text-shadow:0_1px_4px_rgba(0,0,0,0.85)]'
                          : 'text-xs sm:text-sm md:text-base font-medium'
                      } ${
                        active
                          ? isHormozi
                            ? 'text-amber-300 scale-105'
                            : isPop
                            ? 'text-[#C4B5FD] scale-105'
                            : 'text-white'
                          : 'text-[#F4F6FB]/92'
                      }`}
                    >
                      {word.text}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Drag-Over Instant Import Shield */}
          {isFileHover && (
            <div className="absolute inset-0 z-40 bg-[#7C3AED]/20 backdrop-blur-sm border-2 border-dashed border-[#A78BFA] flex flex-col items-center justify-center pointer-events-none">
              <Upload className="w-8 h-8 text-white mb-2" />
              <div className="text-sm sm:text-base font-semibold text-white">
                Drop large video, audio, or image to add instantly
              </div>
              <div className="text-xs text-violet-100 mt-1">
                Zero upload wait · Plays directly from your device
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Stage Transport & Canvas Controls */}
      <div className="h-12 px-3 sm:px-5 border-t border-[#262B3A] bg-[#141720] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#CBD5E1] hover:bg-[#1C202C] disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#CBD5E1] hover:bg-[#1C202C] disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <div className="hidden sm:block w-px h-5 bg-[#262B3A] mx-1" />
          <button
            type="button"
            onClick={onToggleSnap}
            title="Toggle center snap guides"
            className={`hidden sm:flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              snapEnabled
                ? 'bg-[#7C3AED]/20 text-[#C4B5FD]'
                : 'text-[#98A2B3] hover:bg-[#1C202C]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            Snap
          </button>
        </div>

        {/* Center Playback Controls + Tabular Timecode */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTime - 5))}
            title="Back 5 seconds"
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#CBD5E1] hover:bg-[#1C202C] transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!hasMedia}
            title="Play / Pause (Space)"
            className="w-9 h-9 rounded-full bg-[#F4F6FB] hover:bg-white text-[#0B0D12] flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40 cursor-pointer shrink-0"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(totalDuration, currentTime + 5))}
            title="Forward 5 seconds"
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#CBD5E1] hover:bg-[#1C202C] transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
          <div className="ml-1.5 font-mono text-[11px] sm:text-xs tabular-nums text-[#F4F6FB] whitespace-nowrap shrink-0">
            <span>{formatTimecode(currentTime, true)}</span>
            <span className="text-[#64748B] mx-1">/</span>
            <span className="text-[#98A2B3]">{formatTimecode(totalDuration, true)}</span>
          </div>
        </div>

        {/* Aspect Ratio Switcher (16:9 YouTube, 9:16 Shorts, 1:1 Square) */}
        <button
          type="button"
          onClick={() => {
            const order: AspectRatio[] = ['16:9', '9:16', '1:1'];
            const next = order[(order.indexOf(project.aspectRatio) + 1) % order.length];
            onChangeAspect(next);
          }}
          title="Switch aspect ratio"
          className="md:hidden h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] text-[11px] font-mono tabular-nums text-[#F4F6FB] shrink-0 cursor-pointer"
        >
          {project.aspectRatio}
        </button>
        <div className="hidden md:flex items-center gap-0.5 p-0.5 bg-[#0B0D12] rounded-lg border border-[#262B3A]">
          {(['16:9', '9:16', '1:1'] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onChangeAspect(ratio)}
              className={`px-2.5 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                project.aspectRatio === ratio
                  ? 'bg-[#7C3AED] text-white'
                  : 'text-[#98A2B3] hover:text-[#F4F6FB]'
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
