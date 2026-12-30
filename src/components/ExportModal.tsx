import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Loader2, X } from 'lucide-react';
import { StudioProjectState } from '../types/studio';
import { exportProjectVideo, getBestExportMimeType } from '../utils/exportEngine';
import {
  EXPORT_RESOLUTIONS,
  formatBytes,
  formatTimecode,
  getTotalTimelineDuration,
} from '../utils/studioHelpers';

interface ExportModalProps {
  project: StudioProjectState;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ project, onClose }) => {
  const [resolution, setResolution] = useState<'720p' | '1080p' | '2k' | '4k'>('1080p');
  const [fps, setFps] = useState<24 | 30 | 60>(30);
  const [format, setFormat] = useState<'mp4' | 'webm'>('mp4');
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [includeMusic, setIncludeMusic] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [eta, setEta] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState<string>('');
  const [exportedSize, setExportedSize] = useState<number>(0);
  const [actualCodecLabel, setActualCodecLabel] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);

  const totalDuration = getTotalTimelineDuration(project.clips);
  const preset = EXPORT_RESOLUTIONS[resolution][project.aspectRatio];
  const codec = getBestExportMimeType(format);

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const startExport = async () => {
    setError(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }
    setExportedSize(0);
    setProgress(1);
    setStatus('Starting encoder...');
    setExporting(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await exportProjectVideo(project, {
        resolution,
        fps,
        format,
        includeSubtitles,
        includeMusic,
        signal: controller.signal,
        onProgress: (pct, msg, etaSec) => {
          setProgress(pct);
          setStatus(msg);
          setEta(etaSec);
        },
      });
      const url = URL.createObjectURL(result.blob);
      setDownloadUrl(url);
      setDownloadName(result.filename);
      setExportedSize(result.blob.size);
      setActualCodecLabel(result.codecLabel);

      // Attempt automatic download; reliable Download button is always shown too
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = result.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch {
        // User can click the explicit Save button
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Export failed. Please try 1080p or WebM.');
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const cancelExport = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl bg-[#141720] border border-[#262B3A] shadow-2xl overflow-hidden animate-modal-in">
        <div className="px-5 py-4 border-b border-[#262B3A] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-semibold text-[#F4F6FB]">Export Video</h2>
            <p className="text-xs text-[#98A2B3] mt-0.5">
              Zero watermark · Local browser encoding
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (exporting) cancelExport();
              onClose();
            }}
            className="w-8 h-8 rounded-lg hover:bg-[#1C202C] text-[#98A2B3] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto studio-scroll">
          {/* Resolution Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#CBD5E1] font-medium">Resolution</span>
              <span className="font-mono text-[11px] text-[#98A2B3] tabular-nums">
                {preset.width}×{preset.height}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['720p', '1080p', '2k', '4k'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={exporting}
                  onClick={() => setResolution(r)}
                  className={`h-9 rounded-lg font-mono uppercase text-xs font-medium cursor-pointer border transition-colors ${
                    resolution === r
                      ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                      : 'bg-[#1C202C] border-[#262B3A] text-[#CBD5E1] hover:border-[#3B4256]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            {resolution === '4k' && (
              <p className="text-[11px] text-[#98A2B3] leading-relaxed">
                4K encoding runs best on desktop Chrome/Edge with hardware acceleration.
              </p>
            )}
          </div>

          {/* FPS & Format */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="text-[#CBD5E1] font-medium block">Frame Rate</span>
              <div className="grid grid-cols-3 gap-1">
                {([24, 30, 60] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    disabled={exporting}
                    onClick={() => setFps(val)}
                    className={`h-8 rounded-md font-mono tabular-nums cursor-pointer ${
                      fps === val
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#1C202C] text-[#98A2B3] hover:text-white'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-[#CBD5E1] font-medium block">Format</span>
              <div className="grid grid-cols-2 gap-1">
                {(['mp4', 'webm'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    disabled={exporting}
                    onClick={() => setFormat(f)}
                    className={`h-8 rounded-md font-mono uppercase cursor-pointer ${
                      format === f
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#1C202C] text-[#98A2B3] hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Burn-in Toggles */}
          <div className="space-y-2 pt-1">
            <label className="flex items-center justify-between text-[#CBD5E1] cursor-pointer">
              <span>Burn in animated subtitles</span>
              <input
                type="checkbox"
                checked={includeSubtitles}
                disabled={exporting}
                onChange={(e) => setIncludeSubtitles(e.target.checked)}
                className="accent-[#7C3AED]"
              />
            </label>
            <label className="flex items-center justify-between text-[#CBD5E1] cursor-pointer">
              <span>Include music & SFX with auto-ducking</span>
              <input
                type="checkbox"
                checked={includeMusic}
                disabled={exporting}
                onChange={(e) => setIncludeMusic(e.target.checked)}
                className="accent-[#7C3AED]"
              />
            </label>
          </div>

          <div className="text-[11px] text-[#98A2B3] font-mono tabular-nums pt-2 border-t border-[#262B3A]">
            Duration: {formatTimecode(totalDuration, true)} · Codec: {codec.label}
          </div>

          {exporting && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-[#F4F6FB] flex items-center gap-1.5 min-w-0 truncate">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA] shrink-0" />
                  <span className="truncate">{status || 'Encoding...'}</span>
                </span>
                <span className="font-mono tabular-nums text-[#98A2B3] shrink-0">{eta}s left</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#0B0D12] overflow-hidden">
                <div
                  className="h-full bg-[#7C3AED] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {downloadUrl && !exporting && (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-200 min-w-0">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-xs">{downloadName}</div>
                    <div className="font-mono text-[10px] text-emerald-300/80 tabular-nums">
                      {formatBytes(exportedSize)} · {actualCodecLabel}
                    </div>
                  </div>
                </div>
                <a
                  href={downloadUrl}
                  download={downloadName}
                  className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  Save
                </a>
              </div>
              <video
                src={downloadUrl}
                controls
                playsInline
                className="w-full rounded-lg bg-black max-h-40"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-2.5 text-rose-200 leading-relaxed">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#262B3A] bg-[#0E1118] flex items-center justify-end gap-2 shrink-0">
          {exporting ? (
            <button
              type="button"
              onClick={cancelExport}
              className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium cursor-pointer"
            >
              Cancel Export
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-lg hover:bg-[#1C202C] text-[#CBD5E1] text-xs font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={project.clips.length === 0}
                onClick={() => void startExport()}
                className="h-9 px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export {resolution.toUpperCase()}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
