export type AspectRatio = '16:9' | '9:16' | '1:1';

export type ColorFilterId =
  | 'none'
  | 'cinematic'
  | 'warm-vlog'
  | 'cool-tech'
  | 'crisp-pop'
  | 'moody-dark'
  | 'vintage';

export type TransitionId = 'none' | 'crossfade' | 'zoom-punch' | 'whip-slide';

export type SubtitleStyleId = 'creator-pop' | 'hormozi' | 'clean-doc' | 'minimal-bottom';

export type MusicPresetId =
  | 'none'
  | 'lofi-chill'
  | 'upbeat-vlog'
  | 'cinematic-ambient'
  | 'tech-pulse'
  | 'dramatic-tension';

export type SfxTypeId = 'whoosh' | 'pop' | 'ding' | 'chime' | 'riser' | 'bass-drop';

export type ToolTabId =
  | 'ai'
  | 'flow'
  | 'media'
  | 'subtitles'
  | 'text'
  | 'elements'
  | 'audio'
  | 'effects'
  | 'youtube';

export interface FlowShotPrompt {
  id: string;
  title: string;
  suggestedTime: string;
  duration: string;
  camera: string;
  prompt: string;
  imported?: boolean;
}

export interface TimeRange {
  start: number;
  end: number;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: 'video' | 'image' | 'audio';
  url: string;
  duration: number; // seconds
  width: number;
  height: number;
  fileSize: number; // bytes
  mimeType: string;
  isSample?: boolean;
  peaks: number[]; // downsampled 0..1 waveform peaks
  silenceRanges: TimeRange[];
  fileRef?: File; // kept strictly in memory for zero-copy streaming & audio extraction
  thumbnailUrl?: string;
}

export interface TimelineClip {
  id: string;
  assetId: string;
  name: string;
  start: number; // timeline start seconds
  inPoint: number; // source start seconds
  outPoint: number; // source end seconds
  speed: number;
  volume: number; // 0..1.5
  muted: boolean;
  transitionIn: TransitionId;
  filter: ColorFilterId;
  brightness: number; // -30..30
  contrast: number; // -30..30
  saturation: number; // -40..40
  zoomScale: number; // 1.0..1.6
  fitMode: 'cover' | 'contain';
}

export interface SubtitleWord {
  text: string;
  start: number;
  end: number;
}

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
  words: SubtitleWord[];
}

export type CanvasElementType = 'text' | 'lower-third' | 'cta' | 'badge' | 'shape' | 'image';

export interface CanvasElement {
  id: string;
  type: CanvasElementType;
  label: string;
  text: string;
  subtext?: string;
  imageUrl?: string;
  x: number; // center X % (0..100)
  y: number; // center Y % (0..100)
  width: number; // % of stage width
  rotation: number; // degrees
  opacity: number; // 0..1
  start: number; // timeline sec
  end: number; // timeline sec
  fontSize: number; // base px relative to 1080p height
  color: string;
  bgColor: string;
  accentColor: string;
  shapeKind?: 'rounded-rect' | 'circle' | 'arrow-right' | 'highlight-bar';
}

export interface SfxCue {
  id: string;
  time: number;
  type: SfxTypeId;
  label: string;
  volume: number;
}

export interface AudioTrackState {
  musicPreset: MusicPresetId;
  customMusicName?: string;
  customMusicUrl?: string;
  musicVolume: number; // 0..1
  duckOnSpeech: boolean;
  duckAmount: number; // 0.1..0.8 (multiplier when speaking)
  voiceBoost: boolean;
  fadeOutTail: boolean;
}

export interface YouTubeKit {
  titles: string[];
  hookIdea: string;
  description: string;
  chapters: Array<{ seconds: number; time: string; title: string }>;
  tags: string[];
}

export interface AIEditPlan {
  summary: string;
  actions: string[];
  removeSilences?: boolean;
  trimStart?: number;
  trimEnd?: number;
  cutRanges?: Array<{ start: number; end: number; reason?: string }>;
  aspectRatio?: AspectRatio;
  musicPreset?: MusicPresetId;
  musicVolume?: number;
  duckOnSpeech?: boolean;
  colorFilter?: ColorFilterId;
  transition?: TransitionId;
  speedMultiplier?: number;
  enableSubtitles?: boolean;
  subtitleStyle?: SubtitleStyleId;
  sfxCues?: Array<{ time: number; type: SfxTypeId; label?: string }>;
  overlays?: Array<{
    type: 'text' | 'lower-third' | 'cta' | 'badge';
    text: string;
    subtext?: string;
    start: number;
    end: number;
    x?: number;
    y?: number;
  }>;
  suggestedSubtitles?: Array<{
    start: number;
    end: number;
    text: string;
  }>;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  plan?: AIEditPlan;
  applied?: boolean;
  timestamp: number;
}

export interface StudioProjectState {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  assets: MediaAsset[];
  clips: TimelineClip[];
  subtitles: SubtitleCue[];
  subtitlesEnabled: boolean;
  subtitleStyle: SubtitleStyleId;
  elements: CanvasElement[];
  sfxCues: SfxCue[];
  audio: AudioTrackState;
  globalFilter: ColorFilterId;
  globalBrightness: number;
  globalContrast: number;
  globalSaturation: number;
  vignette: boolean;
  youtubeKit: YouTubeKit | null;
  updatedAt: number;
}

export type SelectionTarget =
  | { kind: 'clip'; id: string }
  | { kind: 'element'; id: string }
  | { kind: 'subtitle'; id: string }
  | { kind: 'sfx'; id: string }
  | null;
