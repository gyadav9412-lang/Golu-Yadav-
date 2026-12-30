import { CanvasElement, MediaAsset, StudioProjectState, SubtitleCue } from '../types/studio';
import { audioEngine } from './audioEngine';
import {
  composeFilterCss,
  EXPORT_RESOLUTIONS,
  getClipDuration,
  getTotalTimelineDuration,
} from './studioHelpers';

export interface ExportOptions {
  resolution: '720p' | '1080p' | '2k' | '4k';
  fps: 24 | 30 | 60;
  format: 'mp4' | 'webm';
  includeSubtitles: boolean;
  includeMusic: boolean;
  signal: AbortSignal;
  onProgress: (pct: number, status: string, etaSec: number) => void;
}

export interface ExportCodecChoice {
  mime: string;
  ext: 'mp4' | 'webm';
  label: string;
}

function isExternalCrossOrigin(url: string): boolean {
  if (!url || url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('/')) {
    return false;
  }
  try {
    return new URL(url, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Returns safe, ordered codec candidates avoiding constrained H.264 Baseline Level 3.0
 * (avc1.42E01E), which causes MediaRecorder to crash or output 0 bytes at 1080p/4K.
 */
export function getExportMimeCandidates(preferred: 'mp4' | 'webm'): ExportCodecChoice[] {
  const raw: Array<{ mime: string; ext: 'mp4' | 'webm'; label: string }> =
    preferred === 'mp4'
      ? [
          { mime: 'video/mp4;codecs=avc1.640033,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 High)' },
          { mime: 'video/mp4;codecs=avc1.4d0032,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 Main)' },
          { mime: 'video/mp4', ext: 'mp4', label: 'MP4' },
          { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 + Opus)' },
          { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 + Opus)' },
          { mime: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM (VP9)' },
          { mime: 'video/webm', ext: 'webm', label: 'WebM' },
        ]
      : [
          { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 + Opus)' },
          { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 + Opus)' },
          { mime: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM (VP9)' },
          { mime: 'video/webm', ext: 'webm', label: 'WebM' },
          { mime: 'video/mp4', ext: 'mp4', label: 'MP4' },
        ];

  if (typeof MediaRecorder === 'undefined') {
    return [{ mime: '', ext: 'webm', label: 'WebM' }];
  }

  const supported = raw.filter((c) => {
    try {
      return MediaRecorder.isTypeSupported(c.mime);
    } catch {
      return false;
    }
  });

  return supported.length > 0 ? supported : [{ mime: '', ext: 'webm', label: 'WebM' }];
}

export function getBestExportMimeType(preferred: 'mp4' | 'webm'): ExportCodecChoice {
  return getExportMimeCandidates(preferred)[0];
}

function createSafeMediaRecorder(
  stream: MediaStream,
  preferred: 'mp4' | 'webm',
  targetBitrate: number
): { recorder: MediaRecorder; codec: ExportCodecChoice } {
  const candidates = getExportMimeCandidates(preferred);
  const safeBitrates = [targetBitrate, Math.min(targetBitrate, 12_000_000), 6_000_000];

  for (const codec of candidates) {
    for (const bps of safeBitrates) {
      try {
        const opts: MediaRecorderOptions = codec.mime
          ? { mimeType: codec.mime, videoBitsPerSecond: bps }
          : { videoBitsPerSecond: bps };
        const rec = new MediaRecorder(stream, opts);
        return { recorder: rec, codec };
      } catch {
        // Try next bitrate/codec pair
      }
    }
  }

  // Last-resort bare recorder without explicit mimeType/bitrate
  const rec = new MediaRecorder(stream);
  const guessedExt: 'mp4' | 'webm' = rec.mimeType.includes('mp4') ? 'mp4' : 'webm';
  return {
    recorder: rec,
    codec: {
      mime: rec.mimeType || 'video/webm',
      ext: guessedExt,
      label: guessedExt.toUpperCase(),
    },
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  media: HTMLVideoElement | HTMLImageElement,
  naturalW: number,
  naturalH: number,
  canvasW: number,
  canvasH: number,
  zoom: number,
  fitMode: 'cover' | 'contain'
) {
  if (!naturalW || !naturalH) return;
  const mediaRatio = naturalW / naturalH;
  const canvasRatio = canvasW / canvasH;
  let drawW = canvasW;
  let drawH = canvasH;
  if (fitMode === 'cover') {
    if (mediaRatio > canvasRatio) {
      drawH = canvasH;
      drawW = canvasH * mediaRatio;
    } else {
      drawW = canvasW;
      drawH = canvasW / mediaRatio;
    }
  } else {
    if (mediaRatio > canvasRatio) {
      drawW = canvasW;
      drawH = canvasW / mediaRatio;
    } else {
      drawH = canvasH;
      drawW = canvasH * mediaRatio;
    }
  }
  drawW *= zoom;
  drawH *= zoom;
  ctx.drawImage(media, (canvasW - drawW) / 2, (canvasH - drawH) / 2, drawW, drawH);
}

function drawOverlayElement(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  canvasW: number,
  canvasH: number,
  imgCache: Map<string, HTMLImageElement>
) {
  const scaleFactor = canvasH / 1080;
  const cx = (el.x / 100) * canvasW;
  const cy = (el.y / 100) * canvasH;
  const boxW = (el.width / 100) * canvasW;

  ctx.save();
  ctx.globalAlpha = el.opacity;
  ctx.translate(cx, cy);
  ctx.rotate((el.rotation * Math.PI) / 180);

  if (el.type === 'image' && el.imageUrl) {
    const img = imgCache.get(el.imageUrl);
    if (img && img.complete && img.naturalWidth > 0) {
      const h = (img.naturalHeight / img.naturalWidth) * boxW;
      drawRoundedRect(ctx, -boxW / 2, -h / 2, boxW, h, 14 * scaleFactor);
      ctx.clip();
      ctx.drawImage(img, -boxW / 2, -h / 2, boxW, h);
    }
    ctx.restore();
    return;
  }

  if (el.type === 'shape') {
    const h = el.shapeKind === 'highlight-bar' ? boxW * 0.12 : boxW * 0.6;
    ctx.fillStyle = el.bgColor || el.accentColor;
    if (el.shapeKind === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(boxW, h) / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (el.shapeKind === 'arrow-right') {
      ctx.beginPath();
      ctx.moveTo(-boxW / 2, -h * 0.18);
      ctx.lineTo(boxW * 0.12, -h * 0.18);
      ctx.lineTo(boxW * 0.12, -h * 0.45);
      ctx.lineTo(boxW / 2, 0);
      ctx.lineTo(boxW * 0.12, h * 0.45);
      ctx.lineTo(boxW * 0.12, h * 0.18);
      ctx.lineTo(-boxW / 2, h * 0.18);
      ctx.closePath();
      ctx.fill();
    } else {
      drawRoundedRect(ctx, -boxW / 2, -h / 2, boxW, h, 16 * scaleFactor);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  const fontSize = el.fontSize * scaleFactor;
  if (el.type === 'lower-third') {
    const padX = 26 * scaleFactor;
    const h = (el.subtext ? 86 : 56) * scaleFactor;
    const w = Math.max(boxW, 280 * scaleFactor);
    ctx.fillStyle = el.bgColor || 'rgba(14,17,24,0.88)';
    drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 12 * scaleFactor);
    ctx.fill();
    ctx.fillStyle = el.accentColor || '#7C3AED';
    ctx.fillRect(-w / 2 + 12 * scaleFactor, -h / 2 + 14 * scaleFactor, 5 * scaleFactor, h - 28 * scaleFactor);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = el.color || '#F4F6FB';
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(el.text, -w / 2 + padX + 4 * scaleFactor, el.subtext ? -12 * scaleFactor : 0);
    if (el.subtext) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `500 ${fontSize * 0.62}px "DM Sans", system-ui, sans-serif`;
      ctx.fillText(el.subtext, -w / 2 + padX + 4 * scaleFactor, 18 * scaleFactor);
    }
    ctx.restore();
    return;
  }

  if (el.type === 'cta' || el.type === 'badge') {
    const h = (el.subtext ? 74 : 52) * scaleFactor;
    const w = Math.max(boxW, 220 * scaleFactor);
    ctx.fillStyle = el.bgColor || '#E11D48';
    drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 12 * scaleFactor);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = el.color || '#FFFFFF';
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(el.text, 0, el.subtext ? -10 * scaleFactor : 0);
    if (el.subtext) {
      ctx.font = `500 ${fontSize * 0.56}px "DM Sans", system-ui, sans-serif`;
      ctx.fillText(el.subtext, 0, 16 * scaleFactor);
    }
    ctx.restore();
    return;
  }

  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metrics = ctx.measureText(el.text);
  if (el.bgColor && el.bgColor !== 'transparent') {
    const padX = 24 * scaleFactor;
    const padY = 14 * scaleFactor;
    ctx.fillStyle = el.bgColor;
    drawRoundedRect(
      ctx,
      -metrics.width / 2 - padX,
      -fontSize / 2 - padY,
      metrics.width + padX * 2,
      fontSize + padY * 2,
      12 * scaleFactor
    );
    ctx.fill();
  }
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 12 * scaleFactor;
  ctx.fillStyle = el.color || '#FFFFFF';
  ctx.fillText(el.text, 0, 0);
  ctx.restore();
}

/** Word-wrapping subtitle renderer so captions never clip off 9:16 or 16:9 edges */
function drawSubtitle(
  ctx: CanvasRenderingContext2D,
  cue: SubtitleCue,
  t: number,
  style: StudioProjectState['subtitleStyle'],
  canvasW: number,
  canvasH: number
) {
  const s = Math.min(canvasH / 1080, canvasW / 1080);
  const fontSize =
    (style === 'hormozi' ? 56 : style === 'creator-pop' ? 48 : style === 'clean-doc' ? 38 : 34) *
    Math.max(0.7, s);
  const maxLineW = canvasW * 0.86;
  const lineHeight = fontSize * 1.32;
  const gap = 12 * Math.max(0.7, s);

  ctx.save();
  ctx.font = `${style === 'hormozi' ? 800 : 700} ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const words =
    cue.words.length > 0 ? cue.words : [{ text: cue.text, start: cue.start, end: cue.end }];

  // Group into wrapped lines
  const lines: Array<Array<{ word: (typeof words)[number]; label: string; width: number }>> = [];
  let currentLine: Array<{ word: (typeof words)[number]; label: string; width: number }> = [];
  let currentW = 0;

  for (const w of words) {
    const label = style === 'hormozi' ? w.text.toUpperCase() : w.text;
    const width = ctx.measureText(label).width;
    const added = currentLine.length === 0 ? width : width + gap;
    if (currentLine.length > 0 && currentW + added > maxLineW) {
      lines.push(currentLine);
      currentLine = [{ word: w, label, width }];
      currentW = width;
    } else {
      currentLine.push({ word: w, label, width });
      currentW += added;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);

  const lineWidths = lines.map(
    (line) => line.reduce((sum, item) => sum + item.width, 0) + gap * Math.max(0, line.length - 1)
  );
  const widest = Math.max(...lineWidths, 120);
  const blockH = lines.length * lineHeight;
  const bottomAnchor = canvasH * (style === 'minimal-bottom' ? 0.92 : 0.87);
  const startY = bottomAnchor - blockH + lineHeight / 2;

  if (style === 'clean-doc' || style === 'creator-pop' || style === 'minimal-bottom') {
    const padX = 28 * Math.max(0.7, s);
    const padY = 14 * Math.max(0.7, s);
    ctx.fillStyle =
      style === 'minimal-bottom'
        ? 'rgba(0,0,0,0.68)'
        : style === 'creator-pop'
        ? 'rgba(11,13,18,0.82)'
        : 'rgba(14,17,24,0.8)';
    drawRoundedRect(
      ctx,
      canvasW / 2 - widest / 2 - padX,
      startY - lineHeight / 2 - padY,
      widest + padX * 2,
      blockH + padY * 2,
      14 * Math.max(0.7, s)
    );
    ctx.fill();
  }

  lines.forEach((line, lineIdx) => {
    const y = startY + lineIdx * lineHeight;
    let cursorX = canvasW / 2 - lineWidths[lineIdx] / 2;
    line.forEach(({ word, label, width }) => {
      const isActive = t >= word.start && t <= word.end + 0.08;
      if (style === 'hormozi' || style === 'creator-pop') {
        ctx.lineWidth = (style === 'hormozi' ? 9 : 5) * Math.max(0.7, s);
        ctx.strokeStyle = 'rgba(0,0,0,0.92)';
        ctx.strokeText(label, cursorX, y);
      }
      ctx.fillStyle = isActive
        ? style === 'hormozi'
          ? '#FACC15'
          : style === 'creator-pop'
          ? '#A78BFA'
          : '#FFFFFF'
        : style === 'clean-doc' || style === 'minimal-bottom'
        ? 'rgba(244,246,251,0.92)'
        : '#FFFFFF';
      ctx.fillText(label, cursorX, y);
      cursorX += width + gap;
    });
  });

  ctx.restore();
}

/**
 * Watermark-free browser-local canvas renderer & MediaRecorder export engine.
 * Fixes original clip audio mixing, custom music tracks, multi-line subtitles,
 * background-tab resilience, safe H.264/VP9 codec negotiation, and tail flushing.
 */
export async function exportProjectVideo(
  project: StudioProjectState,
  options: ExportOptions
): Promise<{ blob: Blob; filename: string; ext: 'mp4' | 'webm'; codecLabel: string }> {
  const totalDuration = Math.max(0.5, getTotalTimelineDuration(project.clips));
  const preset = EXPORT_RESOLUTIONS[options.resolution][project.aspectRatio];
  const { width, height, bitrate } = preset;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser does not support local video encoding (MediaRecorder unavailable).');
  }

  options.onProgress(2, 'Preparing local renderer & audio mixer...', totalDuration);

  // Resume AudioContext immediately while user gesture is active
  audioEngine.ensureContext();

  const assetMap = new Map<string, MediaAsset>();
  project.assets.forEach((a) => assetMap.set(a.id, a));

  const imgCache = new Map<string, HTMLImageElement>();
  const videoCache = new Map<string, HTMLVideoElement>();
  const videoAudioCleanups: Array<() => void> = [];
  const videoGainMap = new Map<string, GainNode>();

  const loadImage = (url: string) =>
    new Promise<HTMLImageElement>((resolve) => {
      const existing = imgCache.get(url);
      if (existing) return resolve(existing);
      const img = new Image();
      if (isExternalCrossOrigin(url)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => resolve(img);
      img.src = url;
      imgCache.set(url, img);
    });

  for (const a of project.assets) {
    if (a.type === 'image') {
      await loadImage(a.url);
    } else if (a.type === 'video') {
      const v = document.createElement('video');
      v.src = a.url;
      v.playsInline = true;
      if (isExternalCrossOrigin(a.url)) {
        v.crossOrigin = 'anonymous';
      }
      v.preload = 'auto';
      v.muted = false;
      videoCache.set(a.id, v);
      await new Promise<void>((res) => {
        const tm = window.setTimeout(res, 4000);
        v.onloadeddata = () => {
          window.clearTimeout(tm);
          res();
        };
        v.onerror = () => {
          window.clearTimeout(tm);
          res();
        };
      });
    }
  }
  for (const el of project.elements) {
    if (el.type === 'image' && el.imageUrl) {
      await loadImage(el.imageUrl);
    }
  }

  if (options.signal.aborted) {
    videoCache.forEach((v) => {
      v.pause();
      v.removeAttribute('src');
      v.load();
    });
    throw new DOMException('Export canceled by user', 'AbortError');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not initialize 2D export canvas.');

  const canvasStream = canvas.captureStream(options.fps);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  // Mix original video audio + background music (custom OR built-in) + SFX
  const hasVideoClips = project.clips.some((c) => assetMap.get(c.assetId)?.type === 'video' && !c.muted);
  const hasMusic =
    options.includeMusic &&
    (project.audio.musicPreset !== 'none' || Boolean(project.audio.customMusicUrl));
  const hasSfx = options.includeMusic && project.sfxCues.length > 0;

  if (hasVideoClips || hasMusic || hasSfx) {
    const audioStream = audioEngine.getExportAudioStream();
    audioStream.getAudioTracks().forEach((tr) => combinedTracks.push(tr));

    // Attach every local video clip audio into the export mixer
    videoCache.forEach((vid, assetId) => {
      const node = audioEngine.connectVideoForExport(vid, 1);
      if (node) {
        videoGainMap.set(assetId, node.gain);
        videoAudioCleanups.push(node.cleanup);
      } else {
        vid.muted = true;
      }
    });

    if (hasMusic) {
      audioEngine.resetCustomMusicTime();
      audioEngine.startMusic(
        project.audio.musicPreset,
        project.audio.musicVolume,
        project.audio.customMusicUrl
      );
    }
  }

  const stream = new MediaStream(combinedTracks);
  const { recorder, codec } = createSafeMediaRecorder(stream, options.format, bitrate);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const outMime = recorder.mimeType || codec.mime || (codec.ext === 'mp4' ? 'video/mp4' : 'video/webm');
      resolve(new Blob(chunks, { type: outMime }));
    };
    recorder.onerror = (ev) => {
      reject(
        new Error(
          `Encoder error: ${(ev as unknown as { error?: Error }).error?.message || 'Unsupported resolution or codec on this device.'}`
        )
      );
    };
  });

  // Prime first frame immediately so frame 0 is never black
  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, width, height);

  recorder.start(250);
  const startWall = performance.now();
  const firedSfx = new Set<string>();
  const supportsCanvasFilter = 'filter' in ctx;

  await new Promise<void>((resolve, reject) => {
    let rafId = 0;
    let timerId = 0;
    let finished = false;

    const cleanup = () => {
      finished = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      options.signal.removeEventListener('abort', onAbort);
      audioEngine.stopMusic();
      videoAudioCleanups.forEach((fn) => fn());
      audioEngine.disconnectExportStream();
      videoCache.forEach((v) => {
        v.pause();
        v.muted = true;
      });
    };

    const safeStopRecorder = () => {
      if (recorder.state === 'recording') {
        try {
          recorder.requestData();
        } catch {
          // Ignore if unsupported
        }
        recorder.stop();
      }
    };

    const onAbort = () => {
      if (finished) return;
      cleanup();
      safeStopRecorder();
      reject(new DOMException('Export canceled by user', 'AbortError'));
    };

    options.signal.addEventListener('abort', onAbort);

    const drawFrame = () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (finished || options.signal.aborted) return;
      const elapsed = (performance.now() - startWall) / 1000;
      const t = Math.min(totalDuration, elapsed);

      ctx.fillStyle = '#0B0D12';
      ctx.fillRect(0, 0, width, height);

      const activeClip =
        project.clips.find((c) => t >= c.start && t < c.start + getClipDuration(c)) ||
        project.clips[project.clips.length - 1];

      // Pause/silence inactive video tracks
      videoCache.forEach((vid, assetId) => {
        if (!activeClip || activeClip.assetId !== assetId) {
          if (!vid.paused) vid.pause();
          const gain = videoGainMap.get(assetId);
          if (gain) gain.gain.value = 0;
        }
      });

      if (activeClip) {
        const asset = assetMap.get(activeClip.assetId);
        const clipLocal = Math.max(0, t - activeClip.start);
        const clipDur = getClipDuration(activeClip);
        const kenBurns = activeClip.zoomScale + (clipLocal / clipDur) * 0.035;
        let transZoom = 1;
        let transAlpha = 1;
        let transOffsetX = 0;
        if (activeClip.transitionIn === 'crossfade' && clipLocal < 0.42) {
          transAlpha = Math.max(0.15, clipLocal / 0.42);
        } else if (activeClip.transitionIn === 'zoom-punch' && clipLocal < 0.35) {
          transZoom = 1 + (1 - clipLocal / 0.35) * 0.14;
        } else if (activeClip.transitionIn === 'whip-slide' && clipLocal < 0.3) {
          transOffsetX = (1 - clipLocal / 0.3) * width * 0.12;
        }

        ctx.save();
        ctx.globalAlpha = transAlpha;
        if (transOffsetX !== 0) {
          ctx.translate(transOffsetX, 0);
        }
        if (supportsCanvasFilter) {
          ctx.filter = composeFilterCss(
            activeClip.filter !== 'none' ? activeClip.filter : project.globalFilter,
            activeClip.brightness + project.globalBrightness,
            activeClip.contrast + project.globalContrast,
            activeClip.saturation + project.globalSaturation
          );
        }

        if (asset?.type === 'image') {
          const img = imgCache.get(asset.url);
          if (img && img.naturalWidth > 0) {
            drawCover(
              ctx,
              img,
              img.naturalWidth,
              img.naturalHeight,
              width,
              height,
              kenBurns * transZoom,
              activeClip.fitMode
            );
          }
        } else if (asset?.type === 'video') {
          const vid = videoCache.get(asset.id);
          if (vid) {
            const desired = Math.min(
              activeClip.outPoint,
              activeClip.inPoint + clipLocal * activeClip.speed
            );
            vid.playbackRate = Math.max(0.25, Math.min(4, activeClip.speed));
            const gain = videoGainMap.get(asset.id);
            if (gain) gain.gain.value = activeClip.muted ? 0 : activeClip.volume;
            if (Math.abs(vid.currentTime - desired) > 0.35) {
              try {
                vid.currentTime = desired;
              } catch {
                // Ignore seek busy
              }
            }
            if (vid.paused) void vid.play().catch(() => {});
            if (vid.readyState >= 2) {
              drawCover(
                ctx,
                vid,
                vid.videoWidth || asset.width || width,
                vid.videoHeight || asset.height || height,
                width,
                height,
                activeClip.zoomScale * transZoom,
                activeClip.fitMode
              );
            }
          }
        }
        ctx.restore();
      }

      if (project.vignette) {
        const g = ctx.createRadialGradient(
          width / 2,
          height / 2,
          height * 0.35,
          width / 2,
          height / 2,
          Math.max(width, height) * 0.72
        );
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.48)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }

      for (const sfx of project.sfxCues) {
        if (!firedSfx.has(sfx.id) && t >= sfx.time && options.includeMusic) {
          firedSfx.add(sfx.id);
          audioEngine.playSfx(sfx.type, sfx.volume);
        }
      }

      const activeSub = project.subtitles.find((s) => t >= s.start && t <= s.end);
      audioEngine.setDucking(Boolean(activeSub), project.audio.duckOnSpeech, project.audio.duckAmount);

      project.elements
        .filter((el) => t >= el.start && t <= el.end)
        .forEach((el) => drawOverlayElement(ctx, el, width, height, imgCache));

      if (options.includeSubtitles && project.subtitlesEnabled && activeSub) {
        drawSubtitle(ctx, activeSub, t, project.subtitleStyle, width, height);
      }

      const pct = Math.min(99, Math.round((t / totalDuration) * 100));
      const eta = Math.max(0, Math.ceil(totalDuration - t));
      options.onProgress(
        pct,
        `Encoding ${options.resolution.toUpperCase()} (${width}×${height}) · ${pct}%`,
        eta
      );

      if (t >= totalDuration) {
        cleanup();
        safeStopRecorder();
        resolve();
        return;
      }

      // Schedule both rAF (smooth visual sync) and timeout backup (prevents stall in background tab)
      rafId = requestAnimationFrame(drawFrame);
      timerId = window.setTimeout(() => {
        cancelAnimationFrame(rafId);
        drawFrame();
      }, 120);
    };

    drawFrame();
  });

  const blob = await stopped;
  if (!blob || blob.size === 0) {
    throw new Error(
      'Export produced an empty file. Try switching resolution to 1080p or format to WebM on this browser.'
    );
  }

  options.onProgress(100, 'Export complete — zero watermark', 0);
  const safeName =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'framecut-video';
  return {
    blob,
    filename: `${safeName}-${options.resolution}.${codec.ext}`,
    ext: codec.ext,
    codecLabel: codec.label,
  };
}
