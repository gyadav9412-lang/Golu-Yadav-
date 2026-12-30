import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Film, Loader2, Upload } from 'lucide-react';
import { FlowShotPrompt, StudioProjectState } from '../../types/studio';
import { uid } from '../../utils/studioHelpers';

interface FlowBridgePanelProps {
  project: StudioProjectState;
  shots: FlowShotPrompt[];
  onSetShots: (shots: FlowShotPrompt[]) => void;
  onImportFiles: (files: FileList) => void;
}

export const FlowBridgePanel: React.FC<FlowBridgePanelProps> = ({
  project,
  shots,
  onSetShots,
  onImportFiles,
}) => {
  const [idea, setIdea] = useState('');
  const [style, setStyle] = useState('Cinematic 4K');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const generateShotList = async () => {
    setError(null);
    setLoading(true);
    try {
      const transcript = project.subtitles.map((s) => s.text).join(' ');
      const res = await fetch('/api/flow-prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idea: idea.trim() || project.name,
          aspectRatio: project.aspectRatio,
          style,
          count: 4,
          transcript,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not create Flow shot prompts.');
      const next: FlowShotPrompt[] = (data.shots || []).map(
        (s: Omit<FlowShotPrompt, 'id'>) => ({ ...s, id: uid('shot') })
      );
      onSetShots(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to Gemini.');
    } finally {
      setLoading(false);
    }
  };

  const copyPrompt = async (id: string, prompt: string) => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked silently
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A]">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F6FB]">
          <Film className="w-4 h-4 text-[#A78BFA]" />
          Gemini & Flow Hub
        </div>
        <p className="text-xs text-[#98A2B3] mt-1 leading-relaxed">
          Gemini se B-roll shot prompts banao, Google Flow mein clip generate karo, aur yahan turant drag-drop karke timeline par lagao.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
        {/* Direct Launch Links */}
        <div className="grid grid-cols-2 gap-2">
          <a
            href="https://labs.google/fx/tools/flow"
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-2.5 rounded-lg bg-[#7C3AED]/18 hover:bg-[#7C3AED]/28 border border-[#7C3AED]/40 text-[#DDD6FE] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            Open Flow
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://gemini.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-2.5 rounded-lg bg-[#1C202C] hover:bg-[#252A3A] border border-[#262B3A] text-[#F4F6FB] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            Open Gemini
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Prompt Director */}
        <div className="space-y-2.5 pt-2 border-t border-[#262B3A]">
          <div className="text-xs font-medium text-[#CBD5E1]">AI Shot Prompt Director</div>
          <textarea
            rows={2}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            placeholder="Describe scene (e.g. futuristic studio desk B-roll with drone orbit)..."
            className="w-full p-2.5 rounded-lg bg-[#0B0D12] border border-[#262B3A] focus:border-[#7C3AED] text-xs text-[#F4F6FB] placeholder:text-[#64748B] outline-none resize-none"
          />
          <div className="flex items-center gap-2">
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="flex-1 h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] text-xs text-[#F4F6FB] outline-none"
            >
              <option>Cinematic 4K</option>
              <option>Tech Commercial</option>
              <option>Documentary Realism</option>
              <option>Moody Dark Studio</option>
              <option>Energetic Vlog</option>
            </select>
            <button
              type="button"
              onClick={() => void generateShotList()}
              disabled={loading}
              className="h-8 px-3 rounded-md bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-45 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Generate
            </button>
          </div>
          {error && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-2 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        {/* Generated Shotboard */}
        {shots.length > 0 && (
          <div className="space-y-2.5">
            {shots.map((shot) => (
              <div
                key={shot.id}
                className="rounded-lg bg-[#1C202C] border border-[#262B3A] p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#F4F6FB] truncate">{shot.title}</div>
                  <span className="font-mono text-[10px] text-[#98A2B3] tabular-nums shrink-0">
                    {shot.duration}
                  </span>
                </div>
                <div className="text-[10px] text-[#98A2B3]">
                  {shot.suggestedTime} · {shot.camera}
                </div>
                <p className="text-[11px] text-[#CBD5E1] leading-relaxed">{shot.prompt}</p>
                <button
                  type="button"
                  onClick={() => void copyPrompt(shot.id, shot.prompt)}
                  className="mt-1 h-7 px-2.5 rounded-md bg-[#0B0D12] hover:bg-[#252B3A] border border-[#262B3A] text-[11px] text-[#F4F6FB] flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId === shot.id ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      Copied for Flow
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy Prompt
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Instant Flow Clip Dropzone */}
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) onImportFiles(e.dataTransfer.files);
          }}
          className="block rounded-xl border border-dashed border-[#3B4256] hover:border-[#7C3AED] bg-[#0B0D12]/60 p-4 text-center cursor-pointer transition-colors"
        >
          <Upload className="w-4 h-4 text-[#A78BFA] mx-auto mb-1.5" />
          <div className="text-xs font-medium text-[#F4F6FB]">Import Flow Clip</div>
          <div className="text-[11px] text-[#98A2B3] mt-0.5">
            Drop downloaded MP4/WebM here · Zero lag
          </div>
          <input
            type="file"
            accept="video/*,image/*,audio/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) onImportFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      </div>
    </div>
  );
};
