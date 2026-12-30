import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Mic,
  Music,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  ColorFilterId,
  MediaAsset,
  MusicPresetId,
  SfxTypeId,
  StudioProjectState,
  SubtitleStyleId,
  YouTubeKit,
} from '../../types/studio';
import { audioEngine } from '../../utils/audioEngine';
import { extractCompactAudioBase64 } from '../../utils/mediaProcessor';
import {
  COLOR_FILTERS,
  formatBytes,
  formatTimecode,
  MUSIC_PRESETS,
} from '../../utils/studioHelpers';

/* ── MEDIA PANEL (ZERO-COPY DRAG & DROP) ── */
export const MediaPanel: React.FC<{
  assets: MediaAsset[];
  importing: boolean;
  onImportFiles: (files: FileList) => void;
  onAddClipFromAsset: (asset: MediaAsset) => void;
  onDeleteAsset: (id: string) => void;
}> = ({ assets, importing, onImportFiles, onAddClipFromAsset, onDeleteAsset }) => {
  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A]">
        <div className="text-sm font-semibold text-[#F4F6FB]">Media Library</div>
        <p className="text-xs text-[#98A2B3] mt-0.5">
          Large 4K files bind directly from your device with zero upload wait.
        </p>
      </div>
      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-3">
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) onImportFiles(e.dataTransfer.files);
          }}
          className="block rounded-xl border border-dashed border-[#3B4256] hover:border-[#7C3AED] bg-[#0B0D12]/60 p-4 text-center cursor-pointer transition-colors"
        >
          {importing ? (
            <Loader2 className="w-5 h-5 text-[#A78BFA] mx-auto mb-1.5 animate-spin" />
          ) : (
            <Upload className="w-5 h-5 text-[#A78BFA] mx-auto mb-1.5" />
          )}
          <div className="text-xs font-medium text-[#F4F6FB]">
            {importing ? 'Binding local file...' : 'Drop video, audio or images'}
          </div>
          <div className="text-[11px] text-[#98A2B3] mt-0.5">MP4, MOV, WebM, MKV, MP3, WAV</div>
          <input
            type="file"
            accept="video/*,audio/*,image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) onImportFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>

        <div className="space-y-2">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="group rounded-lg bg-[#1C202C] border border-[#262B3A] p-2 flex items-center gap-2.5"
            >
              <div className="w-16 h-10 rounded overflow-hidden bg-[#0B0D12] shrink-0 flex items-center justify-center">
                {asset.thumbnailUrl ? (
                  <img
                    src={asset.thumbnailUrl}
                    alt={asset.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Music className="w-4 h-4 text-[#98A2B3]" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium text-[#F4F6FB] truncate">{asset.name}</div>
                <div className="font-mono text-[10px] text-[#98A2B3] tabular-nums">
                  {formatTimecode(asset.duration, false)} · {formatBytes(asset.fileSize)}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onAddClipFromAsset(asset)}
                  title="Add to timeline"
                  className="w-7 h-7 rounded-md bg-[#7C3AED] hover:bg-[#6D28D9] text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteAsset(asset.id)}
                  title="Remove"
                  className="w-7 h-7 rounded-md hover:bg-rose-500/20 text-[#98A2B3] hover:text-rose-300 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ── SUBTITLES PANEL ── */
export const SubtitlesPanel: React.FC<{
  project: StudioProjectState;
  currentTime: number;
  onToggleEnabled: () => void;
  onChangeStyle: (s: SubtitleStyleId) => void;
  onAddCue: (text: string, start: number, end: number) => void;
  onReplaceCues: (cues: Array<{ start: number; end: number; text: string }>) => void;
  onDeleteCue: (id: string) => void;
  onSeek: (t: number) => void;
}> = ({
  project,
  currentTime,
  onToggleEnabled,
  onChangeStyle,
  onAddCue,
  onReplaceCues,
  onDeleteCue,
  onSeek,
}) => {
  const [newText, setNewText] = useState('');
  const [lang, setLang] = useState('Hinglish');
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAutoTranscribe = async () => {
    setError(null);
    const audioAsset = project.assets.find((a) => a.fileRef && (a.type === 'video' || a.type === 'audio'));
    if (!audioAsset?.fileRef) {
      setError('Upload a local video or audio file first to auto-transcribe real speech captions.');
      return;
    }
    setTranscribing(true);
    try {
      const slice = await extractCompactAudioBase64(audioAsset.fileRef, 90);
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: slice.base64,
          mimeType: slice.mimeType,
          duration: slice.analyzedDuration,
          language: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Auto-caption failed.');
      if (Array.isArray(data.subtitles) && data.subtitles.length > 0) {
        onReplaceCues(data.subtitles);
      } else {
        setError('No clear speech detected in the first 90 seconds.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription error.');
    } finally {
      setTranscribing(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A] flex items-center justify-between">
        <div className="text-sm font-semibold text-[#F4F6FB]">Subtitles</div>
        <button
          type="button"
          onClick={onToggleEnabled}
          className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
            project.subtitlesEnabled
              ? 'bg-[#7C3AED] text-white'
              : 'bg-[#1C202C] text-[#98A2B3]'
          }`}
        >
          {project.subtitlesEnabled ? 'On' : 'Off'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
        {/* Auto Transcribe */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="flex-1 h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] text-xs text-[#F4F6FB]"
            >
              <option>Hinglish</option>
              <option>Hindi</option>
              <option>English</option>
            </select>
            <button
              type="button"
              onClick={() => void runAutoTranscribe()}
              disabled={transcribing}
              className="h-8 px-3 rounded-md bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              {transcribing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
              Auto Caption
            </button>
          </div>
          {error && (
            <div className="rounded-lg bg-amber-500/15 border border-amber-500/30 p-2 text-[11px] text-amber-200">
              {error}
            </div>
          )}
        </div>

        {/* Style Presets */}
        <div className="space-y-1.5">
          <div className="text-[11px] text-[#98A2B3]">Caption Style</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['creator-pop', 'Creator Pop'],
                ['hormozi', 'Bold Impact'],
                ['clean-doc', 'Clean Doc'],
                ['minimal-bottom', 'Minimal'],
              ] as Array<[SubtitleStyleId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeStyle(id)}
                className={`h-8 rounded-md text-xs font-medium cursor-pointer border transition-colors ${
                  project.subtitleStyle === id
                    ? 'bg-[#7C3AED]/20 border-[#7C3AED] text-white'
                    : 'bg-[#1C202C] border-[#262B3A] text-[#98A2B3] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Manual Add */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newText.trim()) return;
            onAddCue(newText.trim(), currentTime, currentTime + 3.2);
            setNewText('');
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Add caption at playhead..."
            className="flex-1 h-8 px-2.5 rounded-md bg-[#0B0D12] border border-[#262B3A] text-xs text-[#F4F6FB] outline-none"
          />
          <button
            type="submit"
            className="h-8 px-2.5 rounded-md bg-[#1C202C] hover:bg-[#252A3A] text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        {/* Caption Cue List */}
        <div className="space-y-1.5">
          {project.subtitles.map((cue) => (
            <div
              key={cue.id}
              onClick={() => onSeek(cue.start)}
              className="rounded-lg bg-[#1C202C] hover:bg-[#232838] border border-[#262B3A] px-2.5 py-2 cursor-pointer flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-mono text-[10px] text-[#98A2B3] tabular-nums">
                  {formatTimecode(cue.start, true)} – {formatTimecode(cue.end, true)}
                </div>
                <div className="text-xs text-[#F4F6FB] mt-0.5 leading-snug">{cue.text}</div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteCue(cue.id);
                }}
                className="text-[#64748B] hover:text-rose-300 cursor-pointer shrink-0 p-0.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ── TEXT & ELEMENTS DRAG-AND-DROP PANEL (CANVA STYLE) ── */
const ELEMENT_PRESETS = [
  { id: 'headline', category: 'text', label: 'Bold Title', desc: 'High-impact intro text' },
  { id: 'subtitle-card', category: 'text', label: 'Section Label', desc: 'Subtle topic banner' },
  { id: 'lower-third', category: 'elements', label: 'Creator Lower-Third', desc: 'Name + role bar' },
  { id: 'subscribe-cta', category: 'elements', label: 'Subscribe Button', desc: 'Red call-to-action' },
  { id: 'badge-4k', category: 'elements', label: 'Topic Badge', desc: 'Crisp corner label' },
  { id: 'arrow-right', category: 'elements', label: 'Pointer Arrow', desc: 'Callout arrow shape' },
  { id: 'highlight-bar', category: 'elements', label: 'Accent Bar', desc: 'Violet underline shape' },
  { id: 'circle', category: 'elements', label: 'Spotlight Circle', desc: 'Soft shape layer' },
];

export const CanvaElementsPanel: React.FC<{
  mode: 'text' | 'elements';
  onInsertPreset: (presetId: string) => void;
}> = ({ mode, onInsertPreset }) => {
  const items = ELEMENT_PRESETS.filter((p) =>
    mode === 'text' ? p.category === 'text' || p.id === 'lower-third' : p.category === 'elements'
  );

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A]">
        <div className="text-sm font-semibold text-[#F4F6FB]">
          {mode === 'text' ? 'Text Styles' : 'Elements & Overlays'}
        </div>
        <p className="text-xs text-[#98A2B3] mt-0.5">
          Drag directly onto the video stage or tap to place.
        </p>
      </div>
      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 grid grid-cols-1 gap-2 content-start">
        {items.map((item) => (
          <div
            key={item.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-framecut-preset', item.id);
            }}
            onClick={() => onInsertPreset(item.id)}
            className="rounded-xl bg-[#1C202C] hover:bg-[#252A3A] border border-[#262B3A] p-3 cursor-grab active:cursor-grabbing flex items-center justify-between gap-3 transition-colors"
          >
            <div>
              <div className="text-xs font-semibold text-[#F4F6FB]">{item.label}</div>
              <div className="text-[11px] text-[#98A2B3] mt-0.5">{item.desc}</div>
            </div>
            <Plus className="w-4 h-4 text-[#A78BFA] shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
};

/* ── AUDIO, MUSIC, AUTO-DUCKING & SFX PANEL ── */
const SFX_LIST: Array<{ type: SfxTypeId; label: string }> = [
  { type: 'whoosh', label: 'Whoosh' },
  { type: 'pop', label: 'Pop' },
  { type: 'ding', label: 'Ding' },
  { type: 'chime', label: 'Chime' },
  { type: 'riser', label: 'Riser' },
  { type: 'bass-drop', label: 'Bass Drop' },
];

export const AudioPanel: React.FC<{
  project: StudioProjectState;
  onUpdateAudio: (patch: Partial<StudioProjectState['audio']>) => void;
  onAddSfx: (type: SfxTypeId, label: string) => void;
  onUploadMusic: (file: File) => void;
}> = ({ project, onUpdateAudio, onAddSfx, onUploadMusic }) => {
  const [previewing, setPreviewing] = useState<MusicPresetId | null>(null);
  const previewingRef = useRef<MusicPresetId | null>(null);
  previewingRef.current = previewing;

  useEffect(() => {
    return () => {
      if (previewingRef.current) audioEngine.stopMusic();
    };
  }, []);

  const togglePreview = (id: MusicPresetId) => {
    if (previewing === id) {
      audioEngine.stopMusic();
      setPreviewing(null);
    } else {
      audioEngine.startMusic(id, project.audio.musicVolume);
      setPreviewing(id);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A]">
        <div className="text-sm font-semibold text-[#F4F6FB]">Music & SFX</div>
        <p className="text-xs text-[#98A2B3] mt-0.5">
          Royalty-free built-in tracks with smart speech auto-ducking.
        </p>
      </div>
      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
        {/* Music Volume & Ducking */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#CBD5E1] flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5" />
              Music Volume
            </span>
            <span className="font-mono tabular-nums text-[#F4F6FB]">
              {Math.round(project.audio.musicVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={0.8}
            step={0.02}
            value={project.audio.musicVolume}
            onChange={(e) => onUpdateAudio({ musicVolume: Number(e.target.value) })}
            className="studio-slider w-full"
          />
          <label className="flex items-center justify-between text-xs text-[#CBD5E1] cursor-pointer pt-1">
            <span>Auto-duck when speaking</span>
            <input
              type="checkbox"
              checked={project.audio.duckOnSpeech}
              onChange={(e) => onUpdateAudio({ duckOnSpeech: e.target.checked })}
              className="accent-[#7C3AED]"
            />
          </label>
        </div>

        {/* Built-in Music Presets */}
        <div className="space-y-1.5">
          <div className="text-[11px] text-[#98A2B3]">Studio Tracks</div>
          {MUSIC_PRESETS.map((track) => {
            const active = project.audio.musicPreset === track.id && !project.audio.customMusicUrl;
            return (
              <div
                key={track.id}
                onClick={() => {
                  if (previewing && previewing !== track.id) {
                    audioEngine.stopMusic();
                    setPreviewing(null);
                  }
                  onUpdateAudio({
                    musicPreset: track.id,
                    customMusicUrl: undefined,
                    customMusicName: undefined,
                  });
                }}
                className={`rounded-lg p-2.5 border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#7C3AED]/18 border-[#7C3AED]'
                    : 'bg-[#1C202C] border-[#262B3A] hover:border-[#3B4256]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#F4F6FB] truncate">{track.label}</div>
                  <div className="text-[10px] text-[#98A2B3] truncate">
                    {track.mood}
                    {track.bpm > 0 ? ` · ${track.bpm} BPM` : ''}
                  </div>
                </div>
                {track.id !== 'none' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePreview(track.id);
                    }}
                    title="Preview track"
                    className="w-7 h-7 rounded-md bg-[#0B0D12] text-[#F4F6FB] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Play className={`w-3 h-3 ${previewing === track.id ? 'text-[#A78BFA] fill-current' : ''}`} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Active Custom Music Track */}
        {project.audio.customMusicUrl && (
          <div className="rounded-lg bg-emerald-500/12 border border-emerald-500/35 px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] text-emerald-300">Custom Track Active</div>
              <div className="text-xs text-[#F4F6FB] font-medium truncate">
                {project.audio.customMusicName || 'Uploaded Audio'}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateAudio({ customMusicUrl: undefined, customMusicName: undefined, musicPreset: 'none' })
              }
              title="Remove custom music"
              className="w-7 h-7 rounded-md hover:bg-rose-500/20 text-[#98A2B3] hover:text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Custom MP3/WAV */}
        <label className="block text-center rounded-lg border border-dashed border-[#3B4256] hover:border-[#7C3AED] p-2.5 text-xs text-[#CBD5E1] cursor-pointer">
          Upload own MP3 / WAV
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) {
                if (previewing) {
                  audioEngine.stopMusic();
                  setPreviewing(null);
                }
                onUploadMusic(e.target.files[0]);
              }
              e.target.value = '';
            }}
          />
        </label>

        {/* Sound Effects Pad */}
        <div className="space-y-2 pt-2 border-t border-[#262B3A]">
          <div className="text-[11px] text-[#98A2B3]">Sound Effects (adds at playhead)</div>
          <div className="grid grid-cols-2 gap-1.5">
            {SFX_LIST.map((sfx) => (
              <button
                key={sfx.type}
                type="button"
                onClick={() => {
                  audioEngine.playSfx(sfx.type, 0.7);
                  onAddSfx(sfx.type, sfx.label);
                }}
                className="h-8 rounded-md bg-[#1C202C] hover:bg-[#252A3A] border border-[#262B3A] text-xs text-[#F4F6FB] cursor-pointer transition-colors"
              >
                {sfx.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ── EFFECTS & COLOR GRADING PANEL ── */
export const EffectsPanel: React.FC<{
  project: StudioProjectState;
  onUpdateGlobal: (patch: Partial<StudioProjectState>) => void;
}> = ({ project, onUpdateGlobal }) => {
  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A]">
        <div className="text-sm font-semibold text-[#F4F6FB]">Effects & Color</div>
        <p className="text-xs text-[#98A2B3] mt-0.5">Live grading applied across preview & 4K export.</p>
      </div>
      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(COLOR_FILTERS) as ColorFilterId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onUpdateGlobal({ globalFilter: id })}
              className={`rounded-lg overflow-hidden border text-left cursor-pointer transition-colors ${
                project.globalFilter === id ? 'border-[#A78BFA] ring-1 ring-[#7C3AED]' : 'border-[#262B3A]'
              }`}
            >
              <div className={`h-11 bg-gradient-to-br ${COLOR_FILTERS[id].previewBg}`} />
              <div className="px-2 py-1.5 text-[11px] font-medium text-[#F4F6FB] bg-[#1C202C]">
                {COLOR_FILTERS[id].label}
              </div>
            </button>
          ))}
        </div>

        <div className="space-y-3 pt-2 border-t border-[#262B3A] text-xs">
          {(
            [
              ['Brightness', 'globalBrightness', -30, 30],
              ['Contrast', 'globalContrast', -30, 30],
              ['Saturation', 'globalSaturation', -40, 40],
            ] as const
          ).map(([label, key, min, max]) => (
            <div key={key} className="space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#CBD5E1]">{label}</span>
                <span className="font-mono tabular-nums text-[#F4F6FB]">{project[key]}</span>
              </div>
              <input
                type="range"
                min={min}
                max={max}
                value={project[key]}
                onChange={(e) => onUpdateGlobal({ [key]: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>
          ))}
          <label className="flex items-center justify-between text-[#CBD5E1] cursor-pointer pt-1">
            <span>Cinematic Vignette</span>
            <input
              type="checkbox"
              checked={project.vignette}
              onChange={(e) => onUpdateGlobal({ vignette: e.target.checked })}
              className="accent-[#7C3AED]"
            />
          </label>
        </div>
      </div>
    </div>
  );
};

/* ── AI YOUTUBE KIT PANEL ── */
export const YouTubeKitPanel: React.FC<{
  project: StudioProjectState;
  duration: number;
  onSetKit: (kit: YouTubeKit) => void;
  onSeek: (t: number) => void;
}> = ({ project, duration, onSetKit, onSeek }) => {
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const generate = async () => {
    setError(null);
    setLoading(true);
    try {
      const transcript = project.subtitles.map((s) => s.text).join(' ');
      const res = await fetch('/api/youtube-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: project.name,
          duration,
          topic: topic.trim(),
          transcript,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not generate YouTube Kit.');
      onSetKit(data.kit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate YouTube Kit.');
    } finally {
      setLoading(false);
    }
  };

  const copyText = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore
    }
  };

  const kit = project.youtubeKit;

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A]">
        <div className="text-sm font-semibold text-[#F4F6FB]">YouTube Kit</div>
        <p className="text-xs text-[#98A2B3] mt-0.5">
          AI titles, chapters, description & tags ready to publish.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-3.5">
        <div className="space-y-2">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Video topic (optional)..."
            className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-[#262B3A] text-xs text-[#F4F6FB] outline-none"
          />
          <button
            type="button"
            onClick={() => void generate()}
            disabled={loading}
            className="w-full h-9 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate Packaging
          </button>
          {error && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-2 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        {kit && (
          <div className="space-y-3.5 text-xs">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#98A2B3]">Title Ideas</div>
              {kit.titles.map((t, i) => (
                <div
                  key={i}
                  onClick={() => void copyText(`t-${i}`, t)}
                  className="p-2 rounded-lg bg-[#1C202C] hover:bg-[#252A3A] border border-[#262B3A] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-[#F4F6FB] leading-snug">{t}</span>
                  {copiedKey === `t-${i}` ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#98A2B3]">Chapters</span>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      'chapters',
                      kit.chapters.map((c) => `${c.time} ${c.title}`).join('\n')
                    )
                  }
                  className="text-[10px] text-[#A78BFA] hover:underline cursor-pointer"
                >
                  {copiedKey === 'chapters' ? 'Copied' : 'Copy all'}
                </button>
              </div>
              <div className="rounded-lg bg-[#1C202C] border border-[#262B3A] divide-y divide-[#262B3A]">
                {kit.chapters.map((ch, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSeek(ch.seconds)}
                    className="w-full px-2.5 py-2 flex items-center gap-2 text-left hover:bg-[#252A3A] cursor-pointer"
                  >
                    <span className="font-mono text-[11px] text-[#A78BFA] tabular-nums">{ch.time}</span>
                    <span className="text-[#E2E8F0] truncate">{ch.title}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#98A2B3]">Description</span>
                <button
                  type="button"
                  onClick={() => void copyText('desc', kit.description)}
                  className="text-[10px] text-[#A78BFA] hover:underline cursor-pointer"
                >
                  {copiedKey === 'desc' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="p-2.5 rounded-lg bg-[#1C202C] border border-[#262B3A] text-[11px] text-[#CBD5E1] leading-relaxed whitespace-pre-wrap">
                {kit.description}
              </p>
            </div>

            {kit.hookIdea && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#98A2B3]">Opening Hook</span>
                  <button
                    type="button"
                    onClick={() => void copyText('hook', kit.hookIdea)}
                    className="text-[10px] text-[#A78BFA] hover:underline cursor-pointer"
                  >
                    {copiedKey === 'hook' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="p-2.5 rounded-lg bg-[#7C3AED]/12 border border-[#7C3AED]/30 text-[11px] text-[#E9D5FF] leading-relaxed">
                  {kit.hookIdea}
                </p>
              </div>
            )}

            {Array.isArray(kit.tags) && kit.tags.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#98A2B3]">Tags</span>
                  <button
                    type="button"
                    onClick={() => void copyText('tags', kit.tags.join(', '))}
                    className="text-[10px] text-[#A78BFA] hover:underline cursor-pointer"
                  >
                    {copiedKey === 'tags' ? 'Copied' : 'Copy all'}
                  </button>
                </div>
                <div className="p-2.5 rounded-lg bg-[#1C202C] border border-[#262B3A] text-[11px] text-[#CBD5E1] leading-relaxed">
                  {kit.tags.join(', ')}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
