import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  Download,
  Film,
  FolderOpen,
  Layers,
  Music,
  Palette,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Type,
  X,
  Youtube,
} from 'lucide-react';
import { CanvasStage } from './components/CanvasStage';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AiAgentPanel } from './components/panels/AiAgentPanel';
import { FlowBridgePanel } from './components/panels/FlowBridgePanel';
import {
  AudioPanel,
  CanvaElementsPanel,
  EffectsPanel,
  MediaPanel,
  SubtitlesPanel,
  YouTubeKitPanel,
} from './components/panels/StudioAssetPanels';
import { Timeline } from './components/Timeline';
import {
  AIEditPlan,
  AIMessage,
  AspectRatio,
  CanvasElement,
  FlowShotPrompt,
  MediaAsset,
  SelectionTarget,
  SfxTypeId,
  StudioProjectState,
  SubtitleStyleId,
  TimelineClip,
  ToolTabId,
} from './types/studio';
import { audioEngine } from './utils/audioEngine';
import { ingestLocalFile } from './utils/mediaProcessor';
import { createEmptyProject, createSampleProject } from './utils/sampleProject';
import {
  buildSubtitleCue,
  cutRangesFromClips,
  getClipDuration,
  getTotalTimelineDuration,
  repackClips,
  shiftSubtitlesAfterCuts,
  uid,
} from './utils/studioHelpers';

const RAIL_TABS: Array<{ id: ToolTabId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'ai', label: 'AI Agent', icon: Sparkles },
  { id: 'flow', label: 'Flow Hub', icon: Film },
  { id: 'media', label: 'Media', icon: FolderOpen },
  { id: 'subtitles', label: 'Captions', icon: Subtitles },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'elements', label: 'Elements', icon: Layers },
  { id: 'audio', label: 'Audio', icon: Music },
  { id: 'effects', label: 'Effects', icon: Palette },
  { id: 'youtube', label: 'YouTube', icon: Youtube },
];

const MOBILE_TABS: Array<{ id: ToolTabId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'ai', label: 'AI', icon: Sparkles },
  { id: 'flow', label: 'Flow', icon: Film },
  { id: 'media', label: 'Media', icon: FolderOpen },
  { id: 'subtitles', label: 'Captions', icon: Subtitles },
  { id: 'audio', label: 'Audio', icon: Music },
  { id: 'elements', label: 'More', icon: SlidersHorizontal },
];

function createPresetElement(presetId: string, start: number, x = 50, y = 50): CanvasElement {
  const base = {
    id: uid('el'),
    x,
    y,
    rotation: 0,
    opacity: 1,
    start,
    end: start + 6,
  };
  switch (presetId) {
    case 'headline':
      return {
        ...base,
        type: 'text',
        label: 'Bold Title',
        text: 'Big Reveal Title',
        width: 48,
        fontSize: 44,
        color: '#FFFFFF',
        bgColor: 'rgba(11,13,18,0.68)',
        accentColor: '#7C3AED',
      };
    case 'subtitle-card':
      return {
        ...base,
        type: 'text',
        label: 'Section Label',
        text: 'Part 1: Full Breakdown',
        width: 38,
        fontSize: 28,
        color: '#F4F6FB',
        bgColor: 'rgba(124,58,237,0.88)',
        accentColor: '#FFFFFF',
      };
    case 'lower-third':
      return {
        ...base,
        type: 'lower-third',
        label: 'Lower Third',
        text: 'Your Channel Name',
        subtext: 'Creator · Filmmaker',
        x: x === 50 ? 25 : x,
        y: y === 50 ? 80 : y,
        width: 32,
        fontSize: 28,
        color: '#F4F6FB',
        bgColor: 'rgba(14,17,24,0.88)',
        accentColor: '#7C3AED',
      };
    case 'subscribe-cta':
      return {
        ...base,
        type: 'cta',
        label: 'Subscribe CTA',
        text: 'SUBSCRIBE',
        subtext: 'Hit the Bell Icon',
        x: x === 50 ? 80 : x,
        y: y === 50 ? 18 : y,
        width: 24,
        fontSize: 26,
        color: '#FFFFFF',
        bgColor: '#E11D48',
        accentColor: '#FFFFFF',
      };
    case 'badge-4k':
      return {
        ...base,
        type: 'badge',
        label: 'Topic Badge',
        text: 'PRO TIP',
        x: x === 50 ? 16 : x,
        y: y === 50 ? 14 : y,
        width: 16,
        fontSize: 22,
        color: '#0B0D12',
        bgColor: '#FACC15',
        accentColor: '#0B0D12',
      };
    case 'arrow-right':
      return {
        ...base,
        type: 'shape',
        shapeKind: 'arrow-right',
        label: 'Pointer Arrow',
        text: '',
        width: 18,
        fontSize: 20,
        color: '#FFFFFF',
        bgColor: '#FACC15',
        accentColor: '#FACC15',
      };
    case 'highlight-bar':
      return {
        ...base,
        type: 'shape',
        shapeKind: 'highlight-bar',
        label: 'Accent Bar',
        text: '',
        width: 34,
        fontSize: 20,
        color: '#FFFFFF',
        bgColor: '#7C3AED',
        accentColor: '#7C3AED',
      };
    default:
      return {
        ...base,
        type: 'shape',
        shapeKind: 'circle',
        label: 'Spotlight Circle',
        text: '',
        width: 14,
        opacity: 0.75,
        fontSize: 20,
        color: '#FFFFFF',
        bgColor: '#7C3AED',
        accentColor: '#7C3AED',
      };
  }
}

interface HistoryState {
  past: StudioProjectState[];
  present: StudioProjectState;
  future: StudioProjectState[];
}

type HistoryAction =
  | { type: 'COMMIT'; updater: (prev: StudioProjectState) => StudioProjectState; recordHistory: boolean }
  | { type: 'SNAPSHOT' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'RESET'; next: StudioProjectState };

function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'COMMIT': {
      const updated = action.updater(state.present);
      if (updated === state.present) return state;
      const nextPresent = { ...updated, updatedAt: Date.now() };
      if (!action.recordHistory) {
        return { ...state, present: nextPresent };
      }
      return {
        past: [...state.past.slice(-24), state.present],
        present: nextPresent,
        future: [],
      };
    }
    case 'SNAPSHOT':
      return {
        past: [...state.past.slice(-24), state.present],
        present: state.present,
        future: [],
      };
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future.slice(0, 24)],
      };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        past: [...state.past.slice(-24), state.present],
        present: next,
        future: state.future.slice(1),
      };
    }
    case 'RESET':
      return { past: [], present: action.next, future: [] };
  }
}

export default function App() {
  const [history, dispatchHistory] = useReducer(historyReducer, undefined, () => ({
    past: [],
    present: createSampleProject(),
    future: [],
  }));
  const project = history.present;
  const past = history.past;
  const future = history.future;

  const [activeTab, setActiveTab] = useState<ToolTabId>('ai');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileInspectorMode, setMobileInspectorMode] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [zoom, setZoom] = useState(28);
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [importing, setImporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [aiMessages, setAiMessages] = useState<AIMessage[]>([]);
  const [flowShots, setFlowShots] = useState<FlowShotPrompt[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const firedSfxRef = useRef<Set<string>>(new Set());
  const rafRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const totalDurationRef = useRef<number>(0);
  const sfxCuesRef = useRef(project.sfxCues);
  const audioRef = useRef(project.audio);
  const toastTimerRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    return () => window.clearTimeout(toastTimerRef.current);
  }, []);

  const commitProject = useCallback(
    (updater: (prev: StudioProjectState) => StudioProjectState, recordHistory = true) => {
      dispatchHistory({ type: 'COMMIT', updater, recordHistory });
    },
    []
  );

  const commitSnapshot = useCallback(() => {
    dispatchHistory({ type: 'SNAPSHOT' });
  }, []);

  const undo = useCallback(() => {
    if (history.past.length === 0) return;
    dispatchHistory({ type: 'UNDO' });
    showToast('Undid last change');
  }, [history.past.length, showToast]);

  const redo = useCallback(() => {
    if (history.future.length === 0) return;
    dispatchHistory({ type: 'REDO' });
    showToast('Redid change');
  }, [history.future.length, showToast]);

  const totalDuration = useMemo(() => getTotalTimelineDuration(project.clips), [project.clips]);

  const activeClip = useMemo(() => {
    return (
      project.clips.find(
        (c) => currentTime >= c.start && currentTime < c.start + getClipDuration(c)
      ) ||
      project.clips[project.clips.length - 1] ||
      null
    );
  }, [project.clips, currentTime]);

  const activeAsset = useMemo(
    () => (activeClip ? project.assets.find((a) => a.id === activeClip.assetId) || null : null),
    [project.assets, activeClip]
  );

  const activeSubtitle = useMemo(
    () => project.subtitles.find((s) => currentTime >= s.start && currentTime <= s.end) || null,
    [project.subtitles, currentTime]
  );

  // Sync live audio engine volume & ducking
  useEffect(() => {
    audioEngine.setMusicConfig(
      project.audio.musicPreset,
      project.audio.musicVolume,
      project.audio.customMusicUrl
    );
  }, [project.audio.musicPreset, project.audio.musicVolume, project.audio.customMusicUrl]);

  useEffect(() => {
    audioEngine.setDucking(
      Boolean(activeSubtitle),
      project.audio.duckOnSpeech,
      project.audio.duckAmount
    );
  }, [activeSubtitle, project.audio.duckOnSpeech, project.audio.duckAmount]);

  // Keep refs updated so rAF playback loop never restarts mid-playback on edits
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    totalDurationRef.current = totalDuration;
    if (totalDuration > 0 && currentTimeRef.current > totalDuration) {
      setCurrentTime(totalDuration);
    }
  }, [totalDuration]);

  useEffect(() => {
    sfxCuesRef.current = project.sfxCues;
  }, [project.sfxCues]);

  useEffect(() => {
    audioRef.current = project.audio;
  }, [project.audio]);

  const seekTo = useCallback((t: number) => {
    const clamped = Math.max(0, totalDurationRef.current > 0 ? Math.min(totalDurationRef.current, t) : t);
    // Allow SFX after the new playhead position to fire again when replaying
    if (clamped < currentTimeRef.current) {
      firedSfxRef.current.clear();
    }
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
  }, []);

  // Playback engine (60fps rAF loop, decoupled from music/edit state)
  useEffect(() => {
    if (!isPlaying) {
      cancelAnimationFrame(rafRef.current);
      audioEngine.stopMusic();
      return;
    }

    firedSfxRef.current.clear();
    lastTickRef.current = performance.now();
    audioEngine.startMusic(
      audioRef.current.musicPreset,
      audioRef.current.musicVolume,
      audioRef.current.customMusicUrl
    );

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTickRef.current) / 1000);
      lastTickRef.current = now;
      const prev = currentTimeRef.current;
      const next = prev + dt;

      for (const sfx of sfxCuesRef.current) {
        if (!firedSfxRef.current.has(sfx.id) && prev <= sfx.time && next >= sfx.time) {
          firedSfxRef.current.add(sfx.id);
          audioEngine.playSfx(sfx.type, sfx.volume);
        }
      }

      if (totalDurationRef.current > 0 && next >= totalDurationRef.current) {
        currentTimeRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }

      currentTimeRef.current = next;
      setCurrentTime(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      audioEngine.stopMusic();
    };
  }, [isPlaying]);

  const handleDeleteSelected = useCallback(() => {
    if (!selection) return;
    commitProject((prev) => {
      if (selection.kind === 'clip') {
        return { ...prev, clips: repackClips(prev.clips.filter((c) => c.id !== selection.id)) };
      }
      if (selection.kind === 'element') {
        return { ...prev, elements: prev.elements.filter((e) => e.id !== selection.id) };
      }
      if (selection.kind === 'subtitle') {
        return { ...prev, subtitles: prev.subtitles.filter((s) => s.id !== selection.id) };
      }
      return { ...prev, sfxCues: prev.sfxCues.filter((s) => s.id !== selection.id) };
    });
    setSelection(null);
    setMobileInspectorMode(false);
  }, [selection, commitProject]);

  const handleSplitAtPlayhead = useCallback(() => {
    const clip = project.clips.find(
      (c) => currentTime > c.start + 0.2 && currentTime < c.start + getClipDuration(c) - 0.2
    );
    if (!clip) {
      showToast('Move playhead inside a clip to split');
      return;
    }
    const localOffset = (currentTime - clip.start) * clip.speed;
    const splitPoint = clip.inPoint + localOffset;
    const leftClip: TimelineClip = { ...clip, outPoint: Number(splitPoint.toFixed(3)) };
    const rightClip: TimelineClip = {
      ...clip,
      id: uid('clip'),
      start: Number(currentTime.toFixed(3)),
      inPoint: Number(splitPoint.toFixed(3)),
    };
    commitProject((prev) => ({
      ...prev,
      clips: repackClips(
        prev.clips.flatMap((c) => (c.id === clip.id ? [leftClip, rightClip] : [c]))
      ),
    }));
    showToast('Clip split at playhead');
  }, [project.clips, currentTime, commitProject, showToast]);

  // Keyboard shortcuts (Space, Undo, Redo, Delete, Split)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (project.clips.length > 0 && !exportOpen) setIsPlaying((p) => !p);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection && !exportOpen) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey && !e.altKey && !exportOpen) {
        e.preventDefault();
        handleSplitAtPlayhead();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project.clips.length, undo, redo, selection, exportOpen, handleDeleteSelected, handleSplitAtPlayhead]);

  // Zero-copy large file import handler
  const handleImportFiles = useCallback(
    async (files: FileList) => {
      setImporting(true);
      try {
        const list = Array.from(files);
        const imported: MediaAsset[] = [];
        for (const file of list) {
          const asset = await ingestLocalFile(file);
          imported.push(asset);
        }

        commitProject((prev) => {
          const replacingSample =
            prev.id === 'sample_yt_edit' &&
            imported.some((a) => a.type === 'video') &&
            prev.assets.every((a) => a.isSample);

          if (replacingSample) {
            const firstVideo = imported.find((a) => a.type === 'video')!;
            const nextClips: TimelineClip[] = imported
              .filter((a) => a.type === 'video' || a.type === 'image')
              .map((a) => ({
                id: uid('clip'),
                assetId: a.id,
                name: a.name.replace(/\.[^.]+$/, ''),
                start: 0,
                inPoint: 0,
                outPoint: a.duration,
                speed: 1,
                volume: 1,
                muted: false,
                transitionIn: 'none',
                filter: 'none',
                brightness: 0,
                contrast: 0,
                saturation: 0,
                zoomScale: 1,
                fitMode: 'cover',
              }));
            const music = imported.find((a) => a.type === 'audio');
            return {
              ...createEmptyProject(),
              name: firstVideo.name.replace(/\.[^.]+$/, ''),
              aspectRatio: firstVideo.height > firstVideo.width ? '9:16' : '16:9',
              assets: imported,
              clips: repackClips(nextClips),
              audio: music
                ? {
                    ...prev.audio,
                    customMusicUrl: music.url,
                    customMusicName: music.name,
                    musicPreset: 'none',
                  }
                : prev.audio,
            };
          }

          let cursor = getTotalTimelineDuration(prev.clips);
          const addedClips: TimelineClip[] = [];
          let nextAudio = prev.audio;

          for (const a of imported) {
            if (a.type === 'audio') {
              nextAudio = {
                ...nextAudio,
                customMusicUrl: a.url,
                customMusicName: a.name,
                musicPreset: 'none',
              };
            } else {
              addedClips.push({
                id: uid('clip'),
                assetId: a.id,
                name: a.name.replace(/\.[^.]+$/, ''),
                start: cursor,
                inPoint: 0,
                outPoint: a.duration,
                speed: 1,
                volume: 1,
                muted: false,
                transitionIn: 'crossfade',
                filter: 'none',
                brightness: 0,
                contrast: 0,
                saturation: 0,
                zoomScale: 1,
                fitMode: 'cover',
              });
              cursor += a.duration;
            }
          }

          return {
            ...prev,
            assets: [...prev.assets, ...imported],
            clips: [...prev.clips, ...addedClips],
            audio: nextAudio,
          };
        });

        setCurrentTime(0);
        showToast(
          imported.length === 1
            ? `Loaded ${imported[0].name} instantly`
            : `Loaded ${imported.length} files instantly`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not open file');
      } finally {
        setImporting(false);
      }
    },
    [commitProject, showToast]
  );

  const handleAddClipFromAsset = (asset: MediaAsset) => {
    if (asset.type === 'audio') {
      commitProject((prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          customMusicUrl: asset.url,
          customMusicName: asset.name,
          musicPreset: 'none',
        },
      }));
      showToast(`Set ${asset.name} as background music`);
      return;
    }
    commitProject((prev) => {
      const start = getTotalTimelineDuration(prev.clips);
      return {
        ...prev,
        clips: [
          ...prev.clips,
          {
            id: uid('clip'),
            assetId: asset.id,
            name: asset.name.replace(/\.[^.]+$/, ''),
            start,
            inPoint: 0,
            outPoint: asset.duration,
            speed: 1,
            volume: 1,
            muted: false,
            transitionIn: 'crossfade',
            filter: 'none',
            brightness: 0,
            contrast: 0,
            saturation: 0,
            zoomScale: 1,
            fitMode: 'cover',
          },
        ],
      };
    });
    showToast(`Added ${asset.name} to timeline`);
  };

  const handleTrimClip = useCallback(
    (id: string, edge: 'left' | 'right', deltaSec: number) => {
      commitProject((prev) => {
        const assetMap = new Map(prev.assets.map((a) => [a.id, a]));
        const nextClips = prev.clips.map((c) => {
          if (c.id !== id) return c;
          const asset = assetMap.get(c.assetId);
          const maxDur = asset?.type === 'video' ? asset.duration : Math.max(30, c.outPoint + 10);
          if (edge === 'left') {
            const nextIn = Math.max(0, Math.min(c.outPoint - 0.4, c.inPoint + deltaSec * c.speed));
            return { ...c, inPoint: Number(nextIn.toFixed(2)) };
          }
          const nextOut = Math.max(
            c.inPoint + 0.4,
            Math.min(maxDur, c.outPoint + deltaSec * c.speed)
          );
          return { ...c, outPoint: Number(nextOut.toFixed(2)) };
        });
        return { ...prev, clips: repackClips(nextClips) };
      }, false);
    },
    [commitProject]
  );

  const handleRemoveSilences = () => {
    const cuts = project.assets.flatMap((a) =>
      project.clips
        .filter((c) => c.assetId === a.id)
        .flatMap((c) =>
          a.silenceRanges
            .map((r) => ({
              start: c.start + (r.start - c.inPoint) / c.speed,
              end: c.start + (r.end - c.inPoint) / c.speed,
            }))
            .filter((r) => r.end > c.start && r.start < c.start + getClipDuration(c))
        )
    );
    if (cuts.length === 0) {
      showToast('No long silent pauses detected');
      return;
    }
    commitProject((prev) => ({
      ...prev,
      clips: cutRangesFromClips(prev.clips, cuts),
      subtitles: shiftSubtitlesAfterCuts(prev.subtitles, cuts),
    }));
    showToast(`Removed ${cuts.length} silent pause${cuts.length > 1 ? 's' : ''}`);
  };

  const handleDuplicateSelected = () => {
    if (!selection) return;
    commitProject((prev) => {
      if (selection.kind === 'clip') {
        const src = prev.clips.find((c) => c.id === selection.id);
        if (!src) return prev;
        return { ...prev, clips: repackClips([...prev.clips, { ...src, id: uid('clip'), start: src.start + 0.1 }]) };
      }
      if (selection.kind === 'element') {
        const src = prev.elements.find((e) => e.id === selection.id);
        if (!src) return prev;
        return { ...prev, elements: [...prev.elements, { ...src, id: uid('el'), x: Math.min(88, src.x + 5), y: Math.min(88, src.y + 5) }] };
      }
      if (selection.kind === 'subtitle') {
        const src = prev.subtitles.find((s) => s.id === selection.id);
        if (!src) return prev;
        const dur = Math.max(0.5, src.end - src.start);
        return {
          ...prev,
          subtitles: [...prev.subtitles, buildSubtitleCue(src.end + 0.1, src.end + 0.1 + dur, src.text)].sort(
            (a, b) => a.start - b.start
          ),
        };
      }
      const src = prev.sfxCues.find((s) => s.id === selection.id);
      if (!src) return prev;
      return {
        ...prev,
        sfxCues: [...prev.sfxCues, { ...src, id: uid('sfx'), time: Number((src.time + 0.8).toFixed(2)) }],
      };
    });
    showToast('Duplicated selection');
  };

  const handleReorderClip = (fromIndex: number, toIndex: number) => {
    commitProject((prev) => {
      const next = [...prev.clips];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...prev, clips: repackClips(next) };
    });
  };

  const handleApplyAIPlan = (messageId: string, plan: AIEditPlan) => {
    commitProject((prev) => {
      let clips = [...prev.clips];
      let subtitles = [...prev.subtitles];
      let elements = [...prev.elements];
      let sfxCues = [...prev.sfxCues];
      let audio = { ...prev.audio };
      const cuts: Array<{ start: number; end: number }> = [];

      if (plan.trimStart && plan.trimStart > 0) {
        cuts.push({ start: 0, end: plan.trimStart });
      }
      if (plan.trimEnd && plan.trimEnd > 0) {
        const dur = getTotalTimelineDuration(clips);
        cuts.push({ start: Math.max(0, dur - plan.trimEnd), end: dur });
      }
      if (Array.isArray(plan.cutRanges)) {
        plan.cutRanges.forEach((r) => {
          if (r.end > r.start) cuts.push({ start: r.start, end: r.end });
        });
      }
      if (plan.removeSilences) {
        prev.assets.forEach((a) => {
          clips
            .filter((c) => c.assetId === a.id)
            .forEach((c) => {
              a.silenceRanges.forEach((r) => {
                cuts.push({
                  start: c.start + (r.start - c.inPoint) / c.speed,
                  end: c.start + (r.end - c.inPoint) / c.speed,
                });
              });
            });
        });
      }
      if (cuts.length > 0) {
        clips = cutRangesFromClips(clips, cuts);
        subtitles = shiftSubtitlesAfterCuts(subtitles, cuts);
      }

      if (plan.transition) {
        clips = clips.map((c, idx) => (idx > 0 ? { ...c, transitionIn: plan.transition! } : c));
      }
      if (plan.speedMultiplier && plan.speedMultiplier >= 0.5 && plan.speedMultiplier <= 2.5) {
        clips = repackClips(clips.map((c) => ({ ...c, speed: plan.speedMultiplier! })));
      }
      if (plan.musicPreset) {
        audio = {
          ...audio,
          musicPreset: plan.musicPreset,
          musicVolume: plan.musicVolume ?? audio.musicVolume,
          duckOnSpeech: plan.duckOnSpeech ?? audio.duckOnSpeech,
        };
      }
      if (Array.isArray(plan.sfxCues)) {
        sfxCues = [
          ...sfxCues,
          ...plan.sfxCues.map((s) => ({
            id: uid('sfx'),
            time: Math.max(0, s.time),
            type: s.type,
            label: s.label || s.type,
            volume: 0.65,
          })),
        ];
      }
      if (Array.isArray(plan.overlays)) {
        elements = [
          ...elements,
          ...plan.overlays.map((o) => {
            const preset = createPresetElement(
              o.type === 'cta' ? 'subscribe-cta' : o.type === 'lower-third' ? 'lower-third' : o.type === 'badge' ? 'badge-4k' : 'headline',
              o.start,
              o.x ?? 50,
              o.y ?? (o.type === 'lower-third' ? 80 : o.type === 'cta' ? 18 : 22)
            );
            return { ...preset, text: o.text, subtext: o.subtext, end: Math.max(o.start + 1.5, o.end) };
          }),
        ];
      }
      if (Array.isArray(plan.suggestedSubtitles) && plan.suggestedSubtitles.length > 0) {
        const validNew = plan.suggestedSubtitles
          .filter((s) => s && typeof s.text === 'string' && s.text.trim() && Number.isFinite(Number(s.start)) && Number.isFinite(Number(s.end)))
          .map((s) => buildSubtitleCue(Number(s.start), Number(s.end), s.text));
        if (validNew.length > 0) {
          subtitles = validNew.sort((a, b) => a.start - b.start);
        }
      }

      return {
        ...prev,
        clips,
        subtitles,
        elements,
        sfxCues,
        audio,
        aspectRatio: plan.aspectRatio ?? prev.aspectRatio,
        globalFilter: plan.colorFilter ?? prev.globalFilter,
        subtitlesEnabled: plan.enableSubtitles ?? prev.subtitlesEnabled,
        subtitleStyle: plan.subtitleStyle ?? prev.subtitleStyle,
      };
    });

    setAiMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, applied: true } : m))
    );
    showToast('AI edits applied to timeline');
  };

  const renderToolPanel = () => {
    switch (activeTab) {
      case 'ai':
        return (
          <AiAgentPanel
            project={project}
            messages={aiMessages}
            onAddMessage={(msg) => setAiMessages((prev) => [...prev, msg])}
            onApplyPlan={handleApplyAIPlan}
          />
        );
      case 'flow':
        return (
          <FlowBridgePanel
            project={project}
            shots={flowShots}
            onSetShots={setFlowShots}
            onImportFiles={(files) => void handleImportFiles(files)}
          />
        );
      case 'media':
        return (
          <MediaPanel
            assets={project.assets}
            importing={importing}
            onImportFiles={(files) => void handleImportFiles(files)}
            onAddClipFromAsset={handleAddClipFromAsset}
            onDeleteAsset={(id) => {
              const removedClipIds = new Set(project.clips.filter((c) => c.assetId === id).map((c) => c.id));
              if (selection?.kind === 'clip' && removedClipIds.has(selection.id)) {
                setSelection(null);
                setMobileInspectorMode(false);
              }
              commitProject((prev) => ({
                ...prev,
                assets: prev.assets.filter((a) => a.id !== id),
                clips: repackClips(prev.clips.filter((c) => c.assetId !== id)),
              }));
            }}
          />
        );
      case 'subtitles':
        return (
          <SubtitlesPanel
            project={project}
            currentTime={currentTime}
            onToggleEnabled={() =>
              commitProject((prev) => ({ ...prev, subtitlesEnabled: !prev.subtitlesEnabled }))
            }
            onChangeStyle={(style: SubtitleStyleId) =>
              commitProject((prev) => ({ ...prev, subtitleStyle: style }))
            }
            onAddCue={(text, start, end) =>
              commitProject((prev) => ({
                ...prev,
                subtitles: [...prev.subtitles, buildSubtitleCue(start, end, text)].sort(
                  (a, b) => a.start - b.start
                ),
              }))
            }
            onReplaceCues={(cues) => {
              const cleaned = cues
                .filter((c) => c && typeof c.text === 'string' && c.text.trim() && Number.isFinite(Number(c.start)) && Number.isFinite(Number(c.end)))
                .map((c) => buildSubtitleCue(Number(c.start), Number(c.end), c.text))
                .sort((a, b) => a.start - b.start);
              commitProject((prev) => ({
                ...prev,
                subtitlesEnabled: true,
                subtitles: cleaned,
              }));
              showToast(`Added ${cleaned.length} AI captions`);
            }}
            onDeleteCue={(id) => {
              if (selection?.kind === 'subtitle' && selection.id === id) setSelection(null);
              commitProject((prev) => ({
                ...prev,
                subtitles: prev.subtitles.filter((s) => s.id !== id),
              }));
            }}
            onSeek={(t) => seekTo(t)}
          />
        );
      case 'text':
        return (
          <CanvaElementsPanel
            mode="text"
            onInsertPreset={(presetId) => {
              const el = createPresetElement(presetId, currentTime);
              commitProject((prev) => ({ ...prev, elements: [...prev.elements, el] }));
              setSelection({ kind: 'element', id: el.id });
            }}
          />
        );
      case 'elements':
        return (
          <CanvaElementsPanel
            mode="elements"
            onInsertPreset={(presetId) => {
              const el = createPresetElement(presetId, currentTime);
              commitProject((prev) => ({ ...prev, elements: [...prev.elements, el] }));
              setSelection({ kind: 'element', id: el.id });
            }}
          />
        );
      case 'audio':
        return (
          <AudioPanel
            project={project}
            onUpdateAudio={(patch) =>
              commitProject((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }))
            }
            onAddSfx={(type: SfxTypeId, label: string) => {
              commitProject((prev) => ({
                ...prev,
                sfxCues: [
                  ...prev.sfxCues,
                  { id: uid('sfx'), time: Number(currentTime.toFixed(2)), type, label, volume: 0.7 },
                ],
              }));
              showToast(`Added ${label} SFX`);
            }}
            onUploadMusic={(file) => {
              const url = URL.createObjectURL(file);
              commitProject((prev) => ({
                ...prev,
                audio: {
                  ...prev.audio,
                  customMusicUrl: url,
                  customMusicName: file.name,
                  musicPreset: 'none',
                },
              }));
              showToast(`Loaded music: ${file.name}`);
            }}
          />
        );
      case 'effects':
        return (
          <EffectsPanel
            project={project}
            onUpdateGlobal={(patch) => commitProject((prev) => ({ ...prev, ...patch }))}
          />
        );
      case 'youtube':
        return (
          <YouTubeKitPanel
            project={project}
            duration={totalDuration}
            onSetKit={(kit) => commitProject((prev) => ({ ...prev, youtubeKit: kit }))}
            onSeek={(t) => seekTo(t)}
          />
        );
    }
  };

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[#0B0D12] text-[#F4F6FB] overflow-hidden">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="h-[52px] px-3 sm:px-5 border-b border-[#262B3A] bg-[#141720] flex items-center justify-between gap-4 sm:gap-8 shrink-0 z-30">
        {/* Zone 1: Brand Wordmark */}
        <div className="text-base sm:text-lg font-bold tracking-tight text-[#F4F6FB] whitespace-nowrap shrink-0" style={{ fontFamily: 'var(--font-display)' }}>
          FrameCut
        </div>

        {/* Zone 2: Inline Editable Project Title */}
        <input
          type="text"
          value={project.name}
          onChange={(e) => commitProject((prev) => ({ ...prev, name: e.target.value }), false)}
          aria-label="Project title"
          className="min-w-0 max-w-xs sm:max-w-md w-full text-center bg-transparent hover:bg-[#1C202C]/70 focus:bg-[#0B0D12] px-3 py-1 rounded-md text-xs sm:text-sm font-medium text-[#E2E8F0] outline-none truncate transition-colors"
        />

        {/* Zone 3: Install App + Primary Export Action */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setExportOpen(true);
            }}
            className="h-9 px-3.5 sm:px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            Export 4K
          </button>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Canva-Style Icon Rail */}
        <nav className="hidden lg:flex w-[68px] shrink-0 bg-[#11141C] border-r border-[#262B3A] flex-col items-center py-2 gap-1 overflow-y-auto studio-scroll">
          {RAIL_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id && drawerOpen;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (activeTab === id) {
                    setDrawerOpen((o) => !o);
                  } else {
                    setActiveTab(id);
                    setDrawerOpen(true);
                  }
                }}
                className={`w-[58px] py-2 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#7C3AED]/18 text-[#C4B5FD]'
                    : 'text-[#98A2B3] hover:text-[#F4F6FB] hover:bg-[#1C202C]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[10px] font-medium leading-none whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Desktop Collapsible Tool Drawer */}
        {drawerOpen && (
          <aside className="hidden lg:flex w-[290px] xl:w-[308px] shrink-0 bg-[#141720] border-r border-[#262B3A] flex-col min-h-0 overflow-hidden">
            {renderToolPanel()}
          </aside>
        )}

        {/* Center Stage + Bottom Multi-Track Timeline */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <CanvasStage
            project={project}
            currentTime={currentTime}
            totalDuration={totalDuration}
            isPlaying={isPlaying}
            selection={selection}
            snapEnabled={snapEnabled}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            activeClip={activeClip}
            activeAsset={activeAsset}
            activeSubtitle={activeSubtitle}
            videoRef={videoRef}
            onTogglePlay={() => {
              if (project.clips.length > 0) setIsPlaying((p) => !p);
            }}
            onSeek={(t) => seekTo(t)}
            onUndo={undo}
            onRedo={redo}
            onChangeAspect={(ratio: AspectRatio) =>
              commitProject((prev) => ({ ...prev, aspectRatio: ratio }))
            }
            onToggleSnap={() => setSnapEnabled((s) => !s)}
            onSelect={(target) => {
              setSelection(target);
              if (!target) setMobileInspectorMode(false);
            }}
            onCommitSnapshot={commitSnapshot}
            onUpdateElement={(id, patch, commit) => {
              commitProject(
                (prev) => ({
                  ...prev,
                  elements: prev.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
                }),
                Boolean(commit)
              );
            }}
            onDeleteElement={(id) => {
              commitProject((prev) => ({
                ...prev,
                elements: prev.elements.filter((e) => e.id !== id),
              }));
              setSelection(null);
              setMobileInspectorMode(false);
            }}
            onDropPreset={(presetId, xPct, yPct) => {
              const el = createPresetElement(presetId, currentTime, xPct, yPct);
              commitProject((prev) => ({ ...prev, elements: [...prev.elements, el] }));
              setSelection({ kind: 'element', id: el.id });
            }}
            onDropFiles={(files) => void handleImportFiles(files)}
            onLoadSample={() => {
              dispatchHistory({ type: 'RESET', next: createSampleProject() });
              setSelection(null);
              seekTo(0);
              showToast('Sample studio project loaded');
            }}
          />

          <Timeline
            project={project}
            currentTime={currentTime}
            totalDuration={totalDuration}
            selection={selection}
            zoom={zoom}
            onSetZoom={setZoom}
            onSeek={(t) => seekTo(t)}
            onSelect={(target) => {
              setSelection(target);
              if (!target) setMobileInspectorMode(false);
            }}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onDeleteSelected={handleDeleteSelected}
            onDuplicateSelected={handleDuplicateSelected}
            onTrimStart={commitSnapshot}
            onTrimClip={handleTrimClip}
            onRemoveSilences={handleRemoveSilences}
            onReorderClip={handleReorderClip}
          />
        </div>

        {/* Right Contextual Inspector (Desktop lg+) */}
        <InspectorPanel
          project={project}
          selection={selection}
          onClose={() => setSelection(null)}
          onUpdateClip={(id, patch) => {
            commitProject((prev) => ({
              ...prev,
              clips: repackClips(prev.clips.map((c) => (c.id === id ? { ...c, ...patch } : c))),
            }));
          }}
          onUpdateElement={(id, patch, commit) => {
            commitProject(
              (prev) => ({
                ...prev,
                elements: prev.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
              }),
              Boolean(commit)
            );
          }}
          onUpdateSubtitle={(id, text, start, end) => {
            commitProject((prev) => ({
              ...prev,
              subtitles: prev.subtitles
                .map((s) => (s.id === id ? buildSubtitleCue(start, end, text, id) : s))
                .sort((a, b) => a.start - b.start),
            }));
          }}
          onUpdateSfx={(id, patch) => {
            commitProject((prev) => ({
              ...prev,
              sfxCues: prev.sfxCues.map((s) => (s.id === id ? { ...s, ...patch } : s)),
            }));
          }}
          onDeleteSelected={handleDeleteSelected}
        />
      </div>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (< 1024px) */}
      <nav className="lg:hidden h-14 pb-safe bg-[#141720]/95 backdrop-blur-md border-t border-[#262B3A] grid grid-cols-6 shrink-0 z-30">
        {MOBILE_TABS.map(({ id, label, icon: Icon }) => {
          const active = mobileSheetOpen && !mobileInspectorMode && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMobileInspectorMode(false);
                setActiveTab(id);
                setMobileSheetOpen(true);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                active ? 'text-[#C4B5FD]' : 'text-[#98A2B3]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Quick Edit Button when an item is selected */}
      {selection && !mobileSheetOpen && (
        <button
          type="button"
          onClick={() => {
            setMobileInspectorMode(true);
            setMobileSheetOpen(true);
          }}
          className="lg:hidden fixed right-3 bottom-[210px] z-30 h-9 px-3 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium shadow-lg flex items-center gap-1.5 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Edit Selected
        </button>
      )}

      {/* Mobile Slide-Up Bottom Sheet */}
      {mobileSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="h-[64dvh] bg-[#141720] rounded-t-3xl border-t border-[#262B3A] flex flex-col overflow-hidden animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2.5 pb-1 flex items-center justify-between px-4 shrink-0">
              <div className="w-8" />
              <div className="w-10 h-1 rounded-full bg-[#3B4256]" />
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#98A2B3] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Quick switcher for extra tools + Edit tab inside sheet */}
            <div className="px-3 pb-2 flex items-center gap-1 overflow-x-auto border-b border-[#262B3A] shrink-0">
              {selection && (
                <button
                  type="button"
                  onClick={() => setMobileInspectorMode(true)}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    mobileInspectorMode
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-[#1C202C] text-[#C4B5FD]'
                  }`}
                >
                  Edit Selected
                </button>
              )}
              {RAIL_TABS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMobileInspectorMode(false);
                    setActiveTab(id);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    !mobileInspectorMode && activeTab === id
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-[#1C202C] text-[#98A2B3]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              {mobileInspectorMode && selection ? (
                <InspectorPanel
                  mobileMode
                  project={project}
                  selection={selection}
                  onClose={() => {
                    setMobileInspectorMode(false);
                    setMobileSheetOpen(false);
                  }}
                  onUpdateClip={(id, patch) => {
                    commitProject((prev) => ({
                      ...prev,
                      clips: repackClips(prev.clips.map((c) => (c.id === id ? { ...c, ...patch } : c))),
                    }));
                  }}
                  onUpdateElement={(id, patch, commit) => {
                    commitProject(
                      (prev) => ({
                        ...prev,
                        elements: prev.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
                      }),
                      Boolean(commit)
                    );
                  }}
                  onUpdateSubtitle={(id, text, start, end) => {
                    commitProject((prev) => ({
                      ...prev,
                      subtitles: prev.subtitles
                        .map((s) => (s.id === id ? buildSubtitleCue(start, end, text, id) : s))
                        .sort((a, b) => a.start - b.start),
                    }));
                  }}
                  onUpdateSfx={(id, patch) => {
                    commitProject((prev) => ({
                      ...prev,
                      sfxCues: prev.sfxCues.map((s) => (s.id === id ? { ...s, ...patch } : s)),
                    }));
                  }}
                  onDeleteSelected={handleDeleteSelected}
                />
              ) : (
                renderToolPanel()
              )}
            </div>
          </div>
        </div>
      )}

      {/* Watermark-Free 4K Export Modal */}
      {exportOpen && <ExportModal project={project} onClose={() => setExportOpen(false)} />}

      {/* Transient Studio Toast */}
      {toast && (
        <div className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#1C202C] border border-[#3B4256] text-xs font-medium text-[#F4F6FB] shadow-xl whitespace-nowrap animate-modal-in">
          {toast}
        </div>
      )}

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />
    </div>
  );
}
