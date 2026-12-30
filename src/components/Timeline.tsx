import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Layers,
  Music,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  MediaAsset,
  SelectionTarget,
  StudioProjectState,
  TimelineClip,
} from '../types/studio';
import { formatTimecode, getClipDuration } from '../utils/studioHelpers';

interface TimelineProps {
  project: StudioProjectState;
  currentTime: number;
  totalDuration: number;
  selection: SelectionTarget;
  zoom: number; // pixels per second
  onSetZoom: (z: number) => void;
  onSeek: (t: number) => void;
  onSelect: (target: SelectionTarget) => void;
  onSplitAtPlayhead: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onTrimStart: () => void;
  onTrimClip: (id: string, edge: 'left' | 'right', deltaSec: number) => void;
  onRemoveSilences: () => void;
  onReorderClip: (fromIndex: number, toIndex: number) => void;
}

export const Timeline: React.FC<TimelineProps> = ({
  project,
  currentTime,
  totalDuration,
  selection,
  zoom,
  onSetZoom,
  onSeek,
  onSelect,
  onSplitAtPlayhead,
  onDeleteSelected,
  onDuplicateSelected,
  onTrimStart,
  onTrimClip,
  onRemoveSilences,
  onReorderClip,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const rulerTrackRef = useRef<HTMLDivElement | null>(null);
  const rulerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragClipIdx, setDragClipIdx] = useState<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [viewWindow, setViewWindow] = useState<{ left: number; width: number }>({
    left: 0,
    width: 1400,
  });
  const [trimming, setTrimming] = useState<{
    id: string;
    edge: 'left' | 'right';
    startX: number;
    accum: number;
  } | null>(null);

  const assetMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    project.assets.forEach((a) => map.set(a.id, a));
    return map;
  }, [project.assets]);

  const effectiveDuration = Math.max(20, totalDuration + 4);
  const timelineWidth = Math.max(760, Math.ceil(effectiveDuration * zoom));

  // Track visible scroll viewport so ruler ticks render accurately at ANY video length (20m–2h+)
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const sync = () => {
      const overscan = 240;
      const left = Math.max(0, Math.floor(scroller.scrollLeft - overscan));
      const width = Math.max(400, Math.ceil(scroller.clientWidth + overscan * 2));
      setViewWindow((prev) =>
        Math.abs(prev.left - left) < 40 && Math.abs(prev.width - width) < 40
          ? prev
          : { left, width }
      );
    };
    sync();
    scroller.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      scroller.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [timelineWidth, zoom]);

  // Crisp virtualized Canvas ruler ticks for unlimited timeline length
  useEffect(() => {
    const canvas = rulerCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const startX = Math.max(0, Math.min(viewWindow.left, timelineWidth));
    const width = Math.max(100, Math.min(viewWindow.width, timelineWidth - startX));
    const height = 26;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.style.left = `${startX}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0E1118';
    ctx.fillRect(0, 0, width, height);

    const majorStep = zoom >= 45 ? 2 : zoom >= 20 ? 5 : zoom >= 10 ? 10 : zoom >= 4 ? 30 : 60;
    const minorStep = majorStep / 5;
    const firstTick = Math.max(0, Math.floor(startX / zoom / minorStep) * minorStep);
    const lastTick = Math.min(effectiveDuration, (startX + width) / zoom + minorStep);

    ctx.strokeStyle = '#262B3A';
    ctx.fillStyle = '#98A2B3';
    ctx.font = '500 10px "JetBrains Mono", monospace';

    for (let t = firstTick; t <= lastTick; t += minorStep) {
      const localX = t * zoom - startX;
      if (localX < -20 || localX > width + 20) continue;
      const isMajor = Math.abs(Math.round(t / majorStep) * majorStep - t) < 0.01;
      ctx.beginPath();
      ctx.moveTo(localX, isMajor ? 10 : 18);
      ctx.lineTo(localX, height);
      ctx.stroke();
      if (isMajor) {
        ctx.fillText(formatTimecode(t, false), localX + 4, 12);
      }
    }
  }, [timelineWidth, effectiveDuration, zoom, viewWindow]);

  // Trim drag handler
  useEffect(() => {
    if (!trimming) return;
    const move = (e: PointerEvent) => {
      const deltaPx = e.clientX - trimming.startX;
      const deltaSec = deltaPx / zoom;
      const diff = deltaSec - trimming.accum;
      if (Math.abs(diff) >= 0.08) {
        onTrimClip(trimming.id, trimming.edge, diff);
        setTrimming((prev) => (prev ? { ...prev, accum: deltaSec } : null));
      }
    };
    const up = () => setTrimming(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [trimming, zoom, onTrimClip]);

  const seekFromClientX = (clientX: number) => {
    const trackEl = rulerTrackRef.current;
    if (!trackEl) return;
    // trackEl is inside the scrollable container so its bounding rect.left already reflects scrollLeft!
    const rect = trackEl.getBoundingClientRect();
    const x = clientX - rect.left;
    const t = Math.max(0, Math.min(totalDuration || effectiveDuration, x / zoom));
    onSeek(t);
  };

  // Continuous pointer-drag scrubbing on timecode ruler
  useEffect(() => {
    if (!scrubbing) return;
    const move = (e: PointerEvent) => seekFromClientX(e.clientX);
    const up = () => setScrubbing(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  });

  const totalSilences = useMemo(
    () => project.assets.reduce((acc, a) => acc + a.silenceRanges.length, 0),
    [project.assets]
  );

  return (
    <div className="h-[195px] sm:h-[220px] lg:h-[238px] bg-[#11141C] border-t border-[#262B3A] flex flex-col shrink-0 select-none">
      {/* Timeline Action Bar */}
      <div className="h-10 px-3 sm:px-4 border-b border-[#262B3A] bg-[#141720] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            disabled={project.clips.length === 0}
            className="h-7 px-2.5 rounded-md bg-[#1C202C] hover:bg-[#252B3B] text-[#F4F6FB] text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3.5 h-3.5" />
            Split
          </button>
          <button
            type="button"
            onClick={onDuplicateSelected}
            disabled={!selection}
            className="h-7 px-2.5 rounded-md hover:bg-[#1C202C] text-[#CBD5E1] text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Duplicate</span>
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!selection}
            className="h-7 px-2.5 rounded-md hover:bg-rose-500/15 text-[#CBD5E1] hover:text-rose-300 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Delete</span>
          </button>
          <div className="w-px h-4 bg-[#262B3A] mx-1" />
          <button
            type="button"
            onClick={onRemoveSilences}
            disabled={project.clips.length === 0}
            className="h-7 px-2.5 rounded-md bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-[#C4B5FD] text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Cut Silences{totalSilences > 0 ? ` (${totalSilences})` : ''}
          </button>
        </div>

        {/* Zoom Control */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSetZoom(Math.max(4, zoom - 8))}
            title="Zoom out timeline"
            className="w-7 h-7 rounded-md hover:bg-[#1C202C] text-[#98A2B3] hover:text-[#F4F6FB] flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={4}
            max={90}
            value={zoom}
            onChange={(e) => onSetZoom(Number(e.target.value))}
            className="studio-slider w-16 sm:w-24"
          />
          <button
            type="button"
            onClick={() => onSetZoom(Math.min(90, zoom + 8))}
            title="Zoom in timeline"
            className="w-7 h-7 rounded-md hover:bg-[#1C202C] text-[#98A2B3] hover:text-[#F4F6FB] flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Track Headers + Scrollable Multi-Track Lane */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Track Labels */}
        <div className="w-[74px] sm:w-[96px] shrink-0 bg-[#141720] border-r border-[#262B3A] flex flex-col text-[11px] text-[#98A2B3]">
          <div className="h-[26px] border-b border-[#262B3A]" />
          <div className="h-11 px-2.5 flex items-center gap-1.5 border-b border-[#262B3A]/70 font-medium text-[#CBD5E1]">
            <Layers className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
            <span className="truncate">Video</span>
          </div>
          <div className="h-8 px-2.5 flex items-center gap-1.5 border-b border-[#262B3A]/70">
            <Type className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Captions</span>
          </div>
          <div className="h-8 px-2.5 flex items-center gap-1.5 border-b border-[#262B3A]/70">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">Overlays</span>
          </div>
          <div className="flex-1 min-h-[28px] px-2.5 flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">Audio</span>
          </div>
        </div>

        {/* Scrollable Track Area */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-x-auto overflow-y-hidden studio-scroll relative bg-[#0B0D12]"
        >
          <div className="relative flex flex-col h-full" style={{ width: `${timelineWidth}px` }}>
            {/* Timecode Ruler (drag to scrub) */}
            <div
              ref={rulerTrackRef}
              className="h-[26px] border-b border-[#262B3A] bg-[#0E1118] cursor-ew-resize relative shrink-0 touch-none"
              onPointerDown={(e) => {
                setScrubbing(true);
                seekFromClientX(e.clientX);
              }}
            >
              <canvas ref={rulerCanvasRef} className="absolute top-0 h-[26px] pointer-events-none" />
            </div>

            {/* Video Track */}
            <div className="h-11 relative border-b border-[#262B3A]/60 shrink-0">
              {project.clips.map((clip: TimelineClip, idx: number) => {
                const dur = getClipDuration(clip);
                const left = clip.start * zoom;
                const width = Math.max(24, dur * zoom);
                const asset = assetMap.get(clip.assetId);
                const isSelected = selection?.kind === 'clip' && selection.id === clip.id;

                const allPeaks = asset?.peaks || [];
                const peakStart =
                  asset && asset.duration > 0
                    ? Math.floor((clip.inPoint / asset.duration) * allPeaks.length)
                    : 0;
                const peakEnd =
                  asset && asset.duration > 0
                    ? Math.max(peakStart + 1, Math.ceil((clip.outPoint / asset.duration) * allPeaks.length))
                    : allPeaks.length;
                const slicedPeaks = allPeaks.slice(peakStart, peakEnd);
                const maxBars = Math.min(48, Math.max(6, Math.floor(width / 4)));
                const peakStep = Math.max(1, Math.floor(slicedPeaks.length / maxBars));
                const displayPeaks = slicedPeaks.filter((_, i) => i % peakStep === 0).slice(0, maxBars);

                return (
                  <div
                    key={clip.id}
                    draggable={!trimming}
                    onDragStart={(e) => {
                      if (trimming) {
                        e.preventDefault();
                        return;
                      }
                      setDragClipIdx(idx);
                    }}
                    onDragEnd={() => setDragClipIdx(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragClipIdx !== null && dragClipIdx !== idx) {
                        onReorderClip(dragClipIdx, idx);
                      }
                      setDragClipIdx(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ kind: 'clip', id: clip.id });
                    }}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`absolute top-1 bottom-1 rounded-md overflow-hidden cursor-pointer group border transition-colors ${
                      isSelected
                        ? 'border-[#A78BFA] ring-1 ring-[#7C3AED]/70 z-10'
                        : 'border-[#333A4F] hover:border-[#4B5572]'
                    }`}
                  >
                    {/* Thumbnail backdrop */}
                    {asset?.thumbnailUrl ? (
                      <div
                        className="absolute inset-0 bg-repeat-x opacity-65"
                        style={{
                          backgroundImage: `url(${asset.thumbnailUrl})`,
                          backgroundSize: 'auto 100%',
                        }}
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-r from-[#2D2A5E] to-[#1E2538]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

                    {/* Clip Name & Waveform mini preview */}
                    <div className="relative z-10 h-full px-2 flex flex-col justify-between py-0.5 pointer-events-none">
                      <div className="text-[10px] font-medium text-white truncate drop-shadow">
                        {clip.name}
                      </div>
                      <div className="flex items-end gap-[1px] h-2.5 opacity-80 overflow-hidden">
                        {displayPeaks.map((p, i) => (
                          <div
                            key={i}
                            className="w-[2px] bg-violet-200/80 rounded-full shrink-0"
                            style={{ height: `${Math.max(15, Math.round(p * 100))}%` }}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Left & Right Trim Handles */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelect({ kind: 'clip', id: clip.id });
                        onTrimStart();
                        setTrimming({ id: clip.id, edge: 'left', startX: e.clientX, accum: 0 });
                      }}
                      className="absolute left-0 top-0 bottom-0 w-2.5 bg-transparent group-hover:bg-[#7C3AED]/70 cursor-ew-resize z-20 touch-none"
                    />
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelect({ kind: 'clip', id: clip.id });
                        onTrimStart();
                        setTrimming({ id: clip.id, edge: 'right', startX: e.clientX, accum: 0 });
                      }}
                      className="absolute right-0 top-0 bottom-0 w-2.5 bg-transparent group-hover:bg-[#7C3AED]/70 cursor-ew-resize z-20 touch-none"
                    />
                  </div>
                );
              })}
            </div>

            {/* Subtitles Track */}
            <div className="h-8 relative border-b border-[#262B3A]/60 shrink-0">
              {project.subtitlesEnabled &&
                project.subtitles.map((cue) => {
                  const left = cue.start * zoom;
                  const width = Math.max(20, (cue.end - cue.start) * zoom);
                  const isSelected = selection?.kind === 'subtitle' && selection.id === cue.id;
                  return (
                    <div
                      key={cue.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ kind: 'subtitle', id: cue.id });
                        onSeek(cue.start);
                      }}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      className={`absolute top-1 bottom-1 px-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border text-[10px] text-amber-100 flex items-center truncate cursor-pointer ${
                        isSelected ? 'border-amber-300' : 'border-amber-500/40'
                      }`}
                    >
                      {cue.text}
                    </div>
                  );
                })}
            </div>

            {/* Overlays Track */}
            <div className="h-8 relative border-b border-[#262B3A]/60 shrink-0">
              {project.elements.map((el) => {
                const left = el.start * zoom;
                const width = Math.max(20, (el.end - el.start) * zoom);
                const isSelected = selection?.kind === 'element' && selection.id === el.id;
                return (
                  <div
                    key={el.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ kind: 'element', id: el.id });
                      onSeek(el.start);
                    }}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`absolute top-1 bottom-1 px-1.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border text-[10px] text-sky-100 flex items-center truncate cursor-pointer ${
                      isSelected ? 'border-sky-300' : 'border-sky-500/40'
                    }`}
                  >
                    {el.label || el.text}
                  </div>
                );
              })}
            </div>

            {/* Background Music + SFX Track (shows auto-ducking indicator) */}
            <div className="flex-1 min-h-[28px] relative">
              {(project.audio.musicPreset !== 'none' || project.audio.customMusicUrl) &&
                totalDuration > 0 && (
                  <div
                    style={{ width: `${Math.max(40, totalDuration * zoom)}px` }}
                    className="absolute top-1 bottom-1 left-0 rounded bg-emerald-500/18 border border-emerald-500/40 px-2 flex items-center justify-between overflow-hidden"
                  >
                    <span className="text-[10px] font-medium text-emerald-200 flex items-center gap-1 truncate">
                      <Volume2 className="w-3 h-3 shrink-0" />
                      {project.audio.customMusicName || project.audio.musicPreset.replace('-', ' ')}
                      {project.audio.duckOnSpeech ? ' · Auto-duck' : ''}
                    </span>
                  </div>
                )}

              {project.sfxCues.map((sfx) => {
                const isSelected = selection?.kind === 'sfx' && selection.id === sfx.id;
                return (
                  <div
                    key={sfx.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ kind: 'sfx', id: sfx.id });
                      onSeek(sfx.time);
                    }}
                    style={{ left: `${sfx.time * zoom}px` }}
                    title={`${sfx.label} (${formatTimecode(sfx.time, true)})`}
                    className={`absolute top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-[#7C3AED]/85 text-[9px] font-medium text-white cursor-pointer whitespace-nowrap z-10 ${
                      isSelected ? 'ring-2 ring-white' : ''
                    }`}
                  >
                    {sfx.type}
                  </div>
                );
              })}
            </div>

            {/* Playhead Indicator */}
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-[#A78BFA] pointer-events-none z-30"
              style={{ left: `${currentTime * zoom}px` }}
            >
              <div className="w-3 h-3 -ml-[5px] bg-[#A78BFA] rounded-b-sm shadow" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
