import {
  AspectRatio,
  ColorFilterId,
  MusicPresetId,
  SubtitleCue,
  SubtitleWord,
  TimeRange,
  TimelineClip,
} from '../types/studio';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function formatTimecode(seconds: number, showFrames = false): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  const tenths = Math.floor((safe % 1) * 10);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(remMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${showFrames ? `.${tenths}` : ''}`;
  }
  return `${String(remMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${showFrames ? `.${tenths}` : ''}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Sample';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i >= 3 ? 2 : 1)} ${units[i]}`;
}

export const COLOR_FILTERS: Record<
  ColorFilterId,
  { label: string; css: string; previewBg: string }
> = {
  none: { label: 'Original', css: 'none', previewBg: 'from-slate-600 to-slate-800' },
  cinematic: {
    label: 'Cinematic',
    css: 'contrast(1.12) saturate(0.88) sepia(0.14) brightness(0.96)',
    previewBg: 'from-amber-700/70 to-slate-900',
  },
  'warm-vlog': {
    label: 'Warm Vlog',
    css: 'brightness(1.06) saturate(1.18) sepia(0.12)',
    previewBg: 'from-orange-500/70 to-rose-900/70',
  },
  'cool-tech': {
    label: 'Cool Tech',
    css: 'contrast(1.1) saturate(1.06) hue-rotate(-8deg) brightness(1.02)',
    previewBg: 'from-sky-500/70 to-indigo-900',
  },
  'crisp-pop': {
    label: 'Crisp Pop',
    css: 'contrast(1.18) saturate(1.24) brightness(1.04)',
    previewBg: 'from-violet-500/70 to-fuchsia-900/70',
  },
  'moody-dark': {
    label: 'Moody',
    css: 'contrast(1.22) brightness(0.86) saturate(0.82)',
    previewBg: 'from-zinc-700 to-black',
  },
  vintage: {
    label: 'Vintage',
    css: 'sepia(0.36) contrast(0.95) brightness(1.02) saturate(0.85)',
    previewBg: 'from-yellow-700/60 to-stone-900',
  },
};

export function composeFilterCss(
  filter: ColorFilterId,
  brightness = 0,
  contrast = 0,
  saturation = 0
): string {
  const parts: string[] = [];
  if (filter && filter !== 'none') {
    parts.push(COLOR_FILTERS[filter].css);
  }
  if (brightness !== 0) {
    parts.push(`brightness(${Math.max(0.4, 1 + brightness / 100).toFixed(2)})`);
  }
  if (contrast !== 0) {
    parts.push(`contrast(${Math.max(0.4, 1 + contrast / 100).toFixed(2)})`);
  }
  if (saturation !== 0) {
    parts.push(`saturate(${Math.max(0, 1 + saturation / 100).toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export const MUSIC_PRESETS: Array<{
  id: MusicPresetId;
  label: string;
  mood: string;
  bpm: number;
}> = [
  { id: 'none', label: 'No Music', mood: 'Voice only', bpm: 0 },
  { id: 'lofi-chill', label: 'Lo-Fi Chill', mood: 'Warm study & vlog groove', bpm: 84 },
  { id: 'upbeat-vlog', label: 'Upbeat Creator', mood: 'Energetic intro & montage', bpm: 118 },
  { id: 'cinematic-ambient', label: 'Cinematic Pad', mood: 'Deep storytelling atmosphere', bpm: 72 },
  { id: 'tech-pulse', label: 'Tech Pulse', mood: 'Clean modern review beat', bpm: 110 },
  { id: 'dramatic-tension', label: 'Story Tension', mood: 'Suspense & documentary rise', bpm: 92 },
];

export const EXPORT_RESOLUTIONS: Record<
  '720p' | '1080p' | '2k' | '4k',
  Record<AspectRatio, { width: number; height: number; bitrate: number }>
> = {
  '720p': {
    '16:9': { width: 1280, height: 720, bitrate: 5_000_000 },
    '9:16': { width: 720, height: 1280, bitrate: 5_000_000 },
    '1:1': { width: 720, height: 720, bitrate: 4_000_000 },
  },
  '1080p': {
    '16:9': { width: 1920, height: 1080, bitrate: 10_000_000 },
    '9:16': { width: 1080, height: 1920, bitrate: 10_000_000 },
    '1:1': { width: 1080, height: 1080, bitrate: 8_000_000 },
  },
  '2k': {
    '16:9': { width: 2560, height: 1440, bitrate: 18_000_000 },
    '9:16': { width: 1440, height: 2560, bitrate: 18_000_000 },
    '1:1': { width: 1440, height: 1440, bitrate: 14_000_000 },
  },
  '4k': {
    '16:9': { width: 3840, height: 2160, bitrate: 32_000_000 },
    '9:16': { width: 2160, height: 3840, bitrate: 32_000_000 },
    '1:1': { width: 2160, height: 2160, bitrate: 24_000_000 },
  },
};

export function getAspectDimensions(ratio: AspectRatio): { w: number; h: number } {
  if (ratio === '9:16') return { w: 9, h: 16 };
  if (ratio === '1:1') return { w: 1, h: 1 };
  return { w: 16, h: 9 };
}

export function buildSubtitleCue(start: number, end: number, text: string, id?: string): SubtitleCue {
  const cleanText = text.trim();
  const safeStart = Math.max(0, start);
  const safeEnd = Math.max(safeStart + 0.35, end);
  const tokens = cleanText.split(/\s+/).filter(Boolean);
  const span = safeEnd - safeStart;
  const wordDur = tokens.length > 0 ? span / tokens.length : span;
  const words: SubtitleWord[] = tokens.map((w, i) => ({
    text: w,
    start: safeStart + i * wordDur,
    end: safeStart + (i + 1) * wordDur,
  }));
  return {
    id: id || uid('sub'),
    start: safeStart,
    end: safeEnd,
    text: cleanText,
    words,
  };
}

export function getClipDuration(clip: TimelineClip): number {
  return Math.max(0.15, (clip.outPoint - clip.inPoint) / Math.max(0.25, clip.speed));
}

export function getTotalTimelineDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0;
  return clips.reduce((max, clip) => Math.max(max, clip.start + getClipDuration(clip)), 0);
}

/** Tightly packs video clips sequentially on the main track (ripple mode). */
export function repackClips(clips: TimelineClip[]): TimelineClip[] {
  let cursor = 0;
  return [...clips]
    .sort((a, b) => a.start - b.start)
    .map((clip) => {
      const next = { ...clip, start: Number(cursor.toFixed(3)) };
      cursor += getClipDuration(next);
      return next;
    });
}

/** Removes specified timeline ranges from clips and ripples the remaining pieces cleanly. */
export function cutRangesFromClips(clips: TimelineClip[], ranges: TimeRange[]): TimelineClip[] {
  const validRanges = ranges
    .filter((r) => r.end > r.start + 0.08)
    .sort((a, b) => a.start - b.start);
  if (validRanges.length === 0) return clips;

  // Merge overlapping ranges
  const merged: TimeRange[] = [];
  for (const r of validRanges) {
    const prev = merged[merged.length - 1];
    if (prev && r.start <= prev.end + 0.05) {
      prev.end = Math.max(prev.end, r.end);
    } else {
      merged.push({ start: r.start, end: r.end });
    }
  }

  const out: TimelineClip[] = [];
  for (const clip of clips) {
    const clipStart = clip.start;
    const clipDur = getClipDuration(clip);
    const clipEnd = clipStart + clipDur;

    let keepSegments: TimeRange[] = [{ start: clipStart, end: clipEnd }];
    for (const cut of merged) {
      const nextKeep: TimeRange[] = [];
      for (const seg of keepSegments) {
        if (cut.end <= seg.start || cut.start >= seg.end) {
          nextKeep.push(seg);
        } else {
          if (cut.start > seg.start + 0.12) {
            nextKeep.push({ start: seg.start, end: cut.start });
          }
          if (cut.end < seg.end - 0.12) {
            nextKeep.push({ start: cut.end, end: seg.end });
          }
        }
      }
      keepSegments = nextKeep;
    }

    for (const seg of keepSegments) {
      const inOffset = (seg.start - clipStart) * clip.speed;
      const outOffset = (seg.end - clipStart) * clip.speed;
      out.push({
        ...clip,
        id: keepSegments.length === 1 && seg.start === clipStart && seg.end === clipEnd ? clip.id : uid('clip'),
        start: seg.start,
        inPoint: Number((clip.inPoint + inOffset).toFixed(3)),
        outPoint: Number((clip.inPoint + outOffset).toFixed(3)),
      });
    }
  }

  return out.length > 0 ? repackClips(out) : clips;
}

/** Shifts subtitles to align after cutting timeline ranges */
export function shiftSubtitlesAfterCuts(subs: SubtitleCue[], ranges: TimeRange[]): SubtitleCue[] {
  const valid = ranges.filter((r) => r.end > r.start + 0.08).sort((a, b) => a.start - b.start);
  if (valid.length === 0) return subs;

  // Merge overlapping cuts so partial shifts are never double-counted
  const merged: TimeRange[] = [];
  for (const r of valid) {
    const prev = merged[merged.length - 1];
    if (prev && r.start <= prev.end + 0.05) {
      prev.end = Math.max(prev.end, r.end);
    } else {
      merged.push({ start: r.start, end: r.end });
    }
  }

  const shifted: SubtitleCue[] = [];
  for (const s of subs) {
    let removed = false;
    let newStart = s.start;
    let newEnd = s.end;
    const origDur = Math.max(0.1, s.end - s.start);

    for (const r of merged) {
      const overlap = Math.min(s.end, r.end) - Math.max(s.start, r.start);
      if (overlap >= origDur * 0.65) {
        removed = true;
        break;
      }
      const cutDur = r.end - r.start;
      if (r.end <= s.start) {
        newStart -= cutDur;
        newEnd -= cutDur;
      } else if (overlap > 0) {
        if (r.start <= s.start) {
          // Cut trims the start of this cue
          newStart -= r.start < s.start ? s.start - r.start : 0;
          newEnd -= cutDur;
        } else {
          // Cut falls inside or trims the end of this cue
          newEnd -= overlap;
        }
      }
    }

    if (!removed) {
      shifted.push(buildSubtitleCue(Math.max(0, newStart), Math.max(Math.max(0, newStart) + 0.35, newEnd), s.text, s.id));
    }
  }
  return shifted.sort((a, b) => a.start - b.start);
}
