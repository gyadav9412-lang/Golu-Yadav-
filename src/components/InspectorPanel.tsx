import React from 'react';
import { Trash2, X } from 'lucide-react';
import {
  CanvasElement,
  ColorFilterId,
  SelectionTarget,
  SfxCue,
  StudioProjectState,
  TimelineClip,
  TransitionId,
} from '../types/studio';
import { COLOR_FILTERS, formatTimecode, getClipDuration } from '../utils/studioHelpers';

interface InspectorPanelProps {
  project: StudioProjectState;
  selection: SelectionTarget;
  mobileMode?: boolean;
  onClose: () => void;
  onUpdateClip: (id: string, patch: Partial<TimelineClip>) => void;
  onUpdateElement: (id: string, patch: Partial<CanvasElement>, commit?: boolean) => void;
  onUpdateSubtitle: (id: string, text: string, start: number, end: number) => void;
  onUpdateSfx: (id: string, patch: Partial<SfxCue>) => void;
  onDeleteSelected: () => void;
}

const parseSafeNum = (raw: string, fallback: number): number => {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  selection,
  mobileMode = false,
  onClose,
  onUpdateClip,
  onUpdateElement,
  onUpdateSubtitle,
  onUpdateSfx,
  onDeleteSelected,
}) => {
  if (!selection) return null;

  const selectedClip =
    selection.kind === 'clip' ? project.clips.find((c) => c.id === selection.id) : null;
  const selectedElement =
    selection.kind === 'element' ? project.elements.find((e) => e.id === selection.id) : null;
  const selectedSub =
    selection.kind === 'subtitle' ? project.subtitles.find((s) => s.id === selection.id) : null;
  const selectedSfx =
    selection.kind === 'sfx' ? project.sfxCues.find((s) => s.id === selection.id) : null;

  if (!selectedClip && !selectedElement && !selectedSub && !selectedSfx) return null;

  return (
    <aside
      className={
        mobileMode
          ? 'flex w-full h-full bg-[#141720] flex-col overflow-hidden'
          : 'hidden lg:flex w-[252px] xl:w-[264px] shrink-0 bg-[#141720] border-l border-[#262B3A] flex-col overflow-hidden'
      }
    >
      <div className="h-11 px-4 border-b border-[#262B3A] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#F4F6FB] tracking-wide">
          {selectedClip
            ? 'Clip Properties'
            : selectedElement
            ? 'Element Style'
            : selectedSub
            ? 'Edit Subtitle'
            : 'Sound Effect'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-md hover:bg-[#1C202C] text-[#98A2B3] hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5 text-xs">
        {selectedClip && (
          <>
            <div>
              <div className="text-[#98A2B3] mb-1">Clip name</div>
              <div className="text-[#F4F6FB] font-medium truncate">{selectedClip.name}</div>
              <div className="font-mono text-[11px] text-[#98A2B3] tabular-nums mt-1">
                {formatTimecode(selectedClip.start, true)} · {getClipDuration(selectedClip).toFixed(1)}s
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#CBD5E1]">Speed</span>
                <span className="font-mono tabular-nums text-[#F4F6FB]">{selectedClip.speed.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3}
                step={0.05}
                value={selectedClip.speed}
                onChange={(e) => onUpdateClip(selectedClip.id, { speed: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#CBD5E1]">Volume</span>
                <span className="font-mono tabular-nums text-[#F4F6FB]">
                  {Math.round(selectedClip.volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={selectedClip.volume}
                onChange={(e) => onUpdateClip(selectedClip.id, { volume: Number(e.target.value) })}
                className="studio-slider w-full"
              />
              <label className="flex items-center gap-2 text-[#CBD5E1] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={selectedClip.muted}
                  onChange={(e) => onUpdateClip(selectedClip.id, { muted: e.target.checked })}
                  className="accent-[#7C3AED]"
                />
                Mute original clip audio
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#CBD5E1]">Zoom Framing</span>
                <span className="font-mono tabular-nums text-[#F4F6FB]">
                  {Math.round(selectedClip.zoomScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={1.55}
                step={0.02}
                value={selectedClip.zoomScale}
                onChange={(e) => onUpdateClip(selectedClip.id, { zoomScale: Number(e.target.value) })}
                className="studio-slider w-full"
              />
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {(['cover', 'contain'] as const).map((fit) => (
                  <button
                    key={fit}
                    type="button"
                    onClick={() => onUpdateClip(selectedClip.id, { fitMode: fit })}
                    className={`h-8 rounded-md text-xs font-medium capitalize cursor-pointer ${
                      selectedClip.fitMode === fit
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#1C202C] text-[#98A2B3] hover:text-white'
                    }`}
                  >
                    {fit}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[#CBD5E1]">Transition In</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['none', 'crossfade', 'zoom-punch', 'whip-slide'] as TransitionId[]).map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => onUpdateClip(selectedClip.id, { transitionIn: tr })}
                    className={`h-8 rounded-md text-[11px] font-medium capitalize cursor-pointer ${
                      selectedClip.transitionIn === tr
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#1C202C] text-[#98A2B3] hover:text-white'
                    }`}
                  >
                    {tr.replace('-', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[#CBD5E1]">Color Look</div>
              <select
                value={selectedClip.filter}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { filter: e.target.value as ColorFilterId })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B0D12] border border-[#262B3A] text-[#F4F6FB] outline-none"
              >
                {(Object.keys(COLOR_FILTERS) as ColorFilterId[]).map((f) => (
                  <option key={f} value={f}>
                    {COLOR_FILTERS[f].label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {selectedElement && (
          <>
            <div className="space-y-2">
              <label className="text-[#CBD5E1] block">Text</label>
              <input
                type="text"
                value={selectedElement.text}
                onChange={(e) => onUpdateElement(selectedElement.id, { text: e.target.value }, true)}
                className="w-full h-9 px-2.5 rounded-md bg-[#0B0D12] border border-[#262B3A] text-[#F4F6FB] outline-none"
              />
              {selectedElement.subtext !== undefined && (
                <input
                  type="text"
                  placeholder="Subtitle line"
                  value={selectedElement.subtext}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, { subtext: e.target.value }, true)
                  }
                  className="w-full h-9 px-2.5 rounded-md bg-[#0B0D12] border border-[#262B3A] text-[#F4F6FB] outline-none"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[#98A2B3] block mb-1">Start (s)</label>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={Number(selectedElement.start.toFixed(1))}
                  onChange={(e) => {
                    const next = Math.max(0, parseSafeNum(e.target.value, selectedElement.start));
                    onUpdateElement(
                      selectedElement.id,
                      { start: next, end: Math.max(next + 0.4, selectedElement.end) },
                      true
                    );
                  }}
                  className="w-full h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] font-mono tabular-nums text-[#F4F6FB]"
                />
              </div>
              <div>
                <label className="text-[#98A2B3] block mb-1">End (s)</label>
                <input
                  type="number"
                  step={0.1}
                  min={0.5}
                  value={Number(selectedElement.end.toFixed(1))}
                  onChange={(e) => {
                    const next = Math.max(
                      selectedElement.start + 0.4,
                      parseSafeNum(e.target.value, selectedElement.end)
                    );
                    onUpdateElement(selectedElement.id, { end: next }, true);
                  }}
                  className="w-full h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] font-mono tabular-nums text-[#F4F6FB]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#CBD5E1]">Opacity</span>
                <span className="font-mono tabular-nums text-[#F4F6FB]">
                  {Math.round(selectedElement.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={selectedElement.opacity}
                onChange={(e) =>
                  onUpdateElement(selectedElement.id, { opacity: Number(e.target.value) }, false)
                }
                className="studio-slider w-full"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#CBD5E1]">Rotation</span>
                <span className="font-mono tabular-nums text-[#F4F6FB]">{selectedElement.rotation}°</span>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                value={selectedElement.rotation}
                onChange={(e) =>
                  onUpdateElement(selectedElement.id, { rotation: Number(e.target.value) }, false)
                }
                className="studio-slider w-full"
              />
            </div>

            <div className="flex items-center gap-3">
              <label className="flex-1 space-y-1">
                <span className="text-[#98A2B3] block">Text Color</span>
                <input
                  type="color"
                  value={selectedElement.color.startsWith('#') ? selectedElement.color : '#ffffff'}
                  onChange={(e) => onUpdateElement(selectedElement.id, { color: e.target.value }, true)}
                  className="w-full h-8 rounded bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex-1 space-y-1">
                <span className="text-[#98A2B3] block">Accent</span>
                <input
                  type="color"
                  value={selectedElement.accentColor.startsWith('#') ? selectedElement.accentColor : '#7c3aed'}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, { accentColor: e.target.value }, true)
                  }
                  className="w-full h-8 rounded bg-transparent cursor-pointer"
                />
              </label>
            </div>
          </>
        )}

        {selectedSub && (
          <div className="space-y-3">
            <label className="block text-[#CBD5E1]">Caption text</label>
            <textarea
              rows={3}
              value={selectedSub.text}
              onChange={(e) =>
                onUpdateSubtitle(selectedSub.id, e.target.value, selectedSub.start, selectedSub.end)
              }
              className="w-full p-2.5 rounded-md bg-[#0B0D12] border border-[#262B3A] text-[#F4F6FB] outline-none resize-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[#98A2B3] block mb-1">In (s)</label>
                <input
                  type="number"
                  step={0.1}
                  value={Number(selectedSub.start.toFixed(1))}
                  onChange={(e) => {
                    const nextStart = Math.max(0, parseSafeNum(e.target.value, selectedSub.start));
                    onUpdateSubtitle(
                      selectedSub.id,
                      selectedSub.text,
                      nextStart,
                      Math.max(nextStart + 0.35, selectedSub.end)
                    );
                  }}
                  className="w-full h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] font-mono tabular-nums text-[#F4F6FB]"
                />
              </div>
              <div>
                <label className="text-[#98A2B3] block mb-1">Out (s)</label>
                <input
                  type="number"
                  step={0.1}
                  value={Number(selectedSub.end.toFixed(1))}
                  onChange={(e) =>
                    onUpdateSubtitle(
                      selectedSub.id,
                      selectedSub.text,
                      selectedSub.start,
                      Math.max(selectedSub.start + 0.4, parseSafeNum(e.target.value, selectedSub.end))
                    )
                  }
                  className="w-full h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] font-mono tabular-nums text-[#F4F6FB]"
                />
              </div>
            </div>
          </div>
        )}

        {selectedSfx && (
          <div className="space-y-3">
            <div>
              <div className="text-[#F4F6FB] font-medium">{selectedSfx.label}</div>
              <div className="font-mono text-[11px] text-[#98A2B3] tabular-nums mt-0.5">
                Type: {selectedSfx.type} · At {formatTimecode(selectedSfx.time, true)}
              </div>
            </div>
            <div>
              <label className="text-[#98A2B3] block mb-1">Trigger Time (s)</label>
              <input
                type="number"
                step={0.1}
                min={0}
                value={Number(selectedSfx.time.toFixed(1))}
                onChange={(e) =>
                  onUpdateSfx(selectedSfx.id, {
                    time: Math.max(0, parseSafeNum(e.target.value, selectedSfx.time)),
                  })
                }
                className="w-full h-8 px-2 rounded-md bg-[#0B0D12] border border-[#262B3A] font-mono tabular-nums text-[#F4F6FB]"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#CBD5E1]">SFX Volume</span>
                <span className="font-mono tabular-nums text-[#F4F6FB]">
                  {Math.round(selectedSfx.volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedSfx.volume}
                onChange={(e) =>
                  onUpdateSfx(selectedSfx.id, { volume: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-[#262B3A]">
          <button
            type="button"
            onClick={onDeleteSelected}
            className="w-full h-9 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Selected
          </button>
        </div>
      </div>
    </aside>
  );
};
