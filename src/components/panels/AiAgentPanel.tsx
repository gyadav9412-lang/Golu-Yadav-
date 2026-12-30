import React, { useState } from 'react';
import { ArrowUp, Check, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { AIEditPlan, AIMessage, StudioProjectState } from '../../types/studio';
import { getTotalTimelineDuration, uid } from '../../utils/studioHelpers';

interface AiAgentPanelProps {
  project: StudioProjectState;
  messages: AIMessage[];
  onAddMessage: (msg: AIMessage) => void;
  onApplyPlan: (messageId: string, plan: AIEditPlan) => void;
}

const QUICK_PROMPTS = [
  'Saare silent pauses hata do aur upbeat music add karo with auto ducking',
  'Pehle 2 sec trim karo, cinematic color grade aur bold Hinglish subtitles lagao',
  'Isko 9:16 YouTube Short mein convert karo with zoom punch transition',
  'End par Subscribe CTA aur whoosh/ding sound effects add karo',
];

export const AiAgentPanel: React.FC<AiAgentPanelProps> = ({
  project,
  messages,
  onAddMessage,
  onApplyPlan,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendInstruction = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;
    setError(null);
    setInput('');

    const userMsg: AIMessage = {
      id: uid('msg'),
      role: 'user',
      text: clean,
      timestamp: Date.now(),
    };
    onAddMessage(userMsg);
    setLoading(true);

    try {
      const duration = getTotalTimelineDuration(project.clips);
      const silenceRanges = project.assets.flatMap((a) => a.silenceRanges);

      const res = await fetch('/api/ai-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: clean,
          duration,
          aspectRatio: project.aspectRatio,
          projectName: project.name,
          clips: project.clips,
          subtitles: project.subtitles,
          silenceRanges,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate edit plan.');
      }
      const plan: AIEditPlan = data.plan;
      onAddMessage({
        id: uid('msg'),
        role: 'assistant',
        text: plan.summary || 'Edit plan is ready to apply.',
        plan,
        applied: false,
        timestamp: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error calling AI editor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262B3A]">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F6FB]">
          <Sparkles className="w-4 h-4 text-[#A78BFA]" />
          Gemini AI Editor
        </div>
        <p className="text-xs text-[#98A2B3] mt-1 leading-relaxed">
          Hindi, Hinglish ya English mein batao kaise edit karna hai — cuts, trim, captions, music aur effects khud lag jayenge.
        </p>
      </div>

      {/* Conversation Stream */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-3">
        {messages.length === 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-medium text-[#98A2B3] mb-2">Quick commands</div>
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void sendInstruction(prompt)}
                className="w-full text-left px-3 py-2.5 rounded-lg bg-[#1C202C] hover:bg-[#252A3A] border border-[#262B3A] text-xs text-[#E2E8F0] transition-colors cursor-pointer leading-relaxed"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-xl p-3 text-xs leading-relaxed ${
              msg.role === 'user'
                ? 'bg-[#7C3AED]/20 border border-[#7C3AED]/35 text-[#F4F6FB] ml-5'
                : 'bg-[#1C202C] border border-[#262B3A] text-[#E2E8F0]'
            }`}
          >
            <div>{msg.text}</div>

            {msg.plan && msg.plan.actions?.length > 0 && (
              <div className="mt-2.5 pt-2.5 border-t border-[#262B3A] space-y-2">
                <ul className="space-y-1 text-[11px] text-[#CBD5E1]">
                  {msg.plan.actions.map((action, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-[#A78BFA] mt-0.5">•</span>
                      <span>{action}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  disabled={msg.applied}
                  onClick={() => onApplyPlan(msg.id, msg.plan!)}
                  className={`w-full h-8 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    msg.applied
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 cursor-default'
                      : 'bg-[#7C3AED] hover:bg-[#6D28D9] text-white'
                  }`}
                >
                  {msg.applied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Applied to timeline
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" />
                      Apply All Edits
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-[#98A2B3] px-2 py-1.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
            Gemini is planning your cuts & effects...
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      {/* Prompt Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendInstruction(input);
        }}
        className="p-3 border-t border-[#262B3A] bg-[#141720]"
      >
        <div className="relative">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendInstruction(input);
              }
            }}
            placeholder="e.g. Intro cut karo, lo-fi music + Hinglish captions lagao..."
            className="w-full pl-3 pr-11 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262B3A] focus:border-[#7C3AED] text-xs text-[#F4F6FB] placeholder:text-[#64748B] outline-none resize-none leading-relaxed"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            title="Send instruction"
            className="absolute right-2 bottom-2 w-8 h-8 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-35 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
};
