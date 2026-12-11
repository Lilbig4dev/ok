import { useEffect, useState } from 'react';
import {
  FlipHorizontal2,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { ChatMode } from '../types/protocol';
import type { MediaDeviceOption } from '../hooks/useOmegleSession';
import { OmegleLogo } from './OmegleLogo';
import { VideoFeed } from './VideoFeed';

interface LobbyViewProps {
  mode: ChatMode;
  onModeChange: (mode: ChatMode) => void;
  interests: string[];
  onInterestsChange: (interests: string[]) => void;
  allowGeneralFallback: boolean;
  onAllowGeneralFallbackChange: (val: boolean) => void;
  onlineCount: number;
  activeChats: number;
  wsConnected: boolean;
  localStream: MediaStream | null;
  videoEnabled: boolean;
  audioEnabled: boolean;
  mirrored: boolean;
  mediaError: string | null;
  videoDevices: MediaDeviceOption[];
  audioDevices: MediaDeviceOption[];
  selectedVideoId: string;
  selectedAudioId: string;
  onEnsureMedia: () => Promise<MediaStream | null>;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onToggleMirror: () => void;
  onSwitchDevices: (camId: string, micId: string) => void;
  onStart: (mode: ChatMode) => void;
  interestInputRef: React.RefObject<HTMLInputElement | null>;
}

const SUGGESTED_TOPICS = ['music', 'gaming', 'coding', 'movies', 'art', 'late night'];

export function LobbyView({
  mode,
  onModeChange,
  interests,
  onInterestsChange,
  allowGeneralFallback,
  onAllowGeneralFallbackChange,
  onlineCount,
  activeChats,
  wsConnected,
  localStream,
  videoEnabled,
  audioEnabled,
  mirrored,
  mediaError,
  videoDevices,
  audioDevices,
  selectedVideoId,
  selectedAudioId,
  onEnsureMedia,
  onToggleVideo,
  onToggleAudio,
  onToggleMirror,
  onSwitchDevices,
  onStart,
  interestInputRef,
}: LobbyViewProps) {
  const [tagDraft, setTagDraft] = useState('');

  useEffect(() => {
    if (mode === 'video' && !localStream) {
      void onEnsureMedia();
    }
  }, [mode, localStream, onEnsureMedia]);

  function addInterest(raw: string) {
    const cleaned = raw.trim().toLowerCase().slice(0, 24);
    if (!cleaned) return;
    if (interests.includes(cleaned) || interests.length >= 10) return;
    onInterestsChange([...interests, cleaned]);
    setTagDraft('');
  }

  function removeInterest(tag: string) {
    onInterestsChange(interests.filter((t) => t !== tag));
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addInterest(tagDraft);
    } else if (e.key === 'Backspace' && tagDraft === '' && interests.length > 0) {
      onInterestsChange(interests.slice(0, -1));
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-3 py-4 sm:px-6 sm:py-8">
      <div className="w-full rounded-[3px] border border-[#c8c8c8] bg-white p-4 shadow-sm sm:p-6 lg:p-8">
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Left column: OG Omegle intro, interests, Start Chatting buttons */}
          <div className="flex flex-col justify-center lg:col-span-7">
            <div className="mb-2 flex items-center gap-3">
              <OmegleLogo />
              <span className="text-[20px] sm:text-[23px] font-bold text-[#111111] tracking-tight">
                Talk to strangers!
              </span>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-[#666666]">
              <span className="font-bold text-[#2A7BC6]">
                {onlineCount.toLocaleString()} {onlineCount === 1 ? 'user' : 'users'} online now
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeChats} active {activeChats === 1 ? 'chat' : 'chats'}</span>
              <span aria-hidden="true">·</span>
              <span>{wsConnected ? 'Connected to live network' : 'Connecting to network...'}</span>
            </div>

            <p className="text-[13px] sm:text-[14px] leading-relaxed text-[#444444]">
              Omegle is a great way to meet new friends. When you use Omegle, we pick
              someone else at random and let you talk one-on-one. Instant video matching
              and live text chat with no age restriction and no sign-up.
            </p>

            {/* What do you wanna talk about? (Interests) */}
            <div className="mt-5 rounded-[2px] border border-[#d8d8d8] bg-[#fafafa] p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="interest-input"
                  className="text-xs font-bold text-[#333333]"
                >
                  What do you wanna talk about? (Optional)
                </label>
                <span className="font-mono text-xs text-[#888888]">
                  {interests.length}/10
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 rounded-[2px] border border-[#b8b8b8] bg-white px-2.5 py-1.5 focus-within:border-[#2A7BC6]">
                {interests.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => removeInterest(tag)}
                    title={`Remove ${tag}`}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#a8cbf5] bg-[#edf4fe] px-2 py-0.5 text-xs font-medium text-[#1c6fc7] hover:bg-[#dbe9fc]"
                  >
                    <span>{tag}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ))}
                <input
                  ref={interestInputRef}
                  id="interest-input"
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={handleTagKeyDown}
                  placeholder={
                    interests.length === 0
                      ? 'Add your interests (music, gaming, anime, movies...)'
                      : 'Add another...'
                  }
                  className="min-w-[160px] flex-1 bg-transparent py-0.5 text-xs sm:text-sm text-[#111] placeholder:text-[#999] focus:outline-none"
                />
                {tagDraft.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => addInterest(tagDraft)}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#c8c8c8] bg-[#f0f0f0] px-2 py-0.5 text-xs font-medium text-[#333] hover:bg-[#e4e4e4]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
                <span className="text-[#666666] mr-1">Popular:</span>
                {SUGGESTED_TOPICS.filter((t) => !interests.includes(t)).map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => addInterest(topic)}
                    className="rounded-[2px] border border-[#d0d0d0] bg-white px-2 py-0.5 text-[11px] text-[#444] hover:border-[#ea6500] hover:text-[#ea6500]"
                  >
                    + {topic}
                  </button>
                ))}
              </div>

              {interests.length > 0 && (
                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-[#555]">
                  <input
                    type="checkbox"
                    checked={allowGeneralFallback}
                    onChange={(e) => onAllowGeneralFallbackChange(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#b8b8b8] accent-[#1c6fc7]"
                  />
                  <span>Match with anyone if no common interest partner joins in 2.5s</span>
                </label>
              )}
            </div>

            {/* Classic Start Chatting Buttons (Video & Text) */}
            <div className="mt-5">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#444444]">
                Start chatting:
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {/* Video Chat Button */}
                <button
                  type="button"
                  disabled={!wsConnected}
                  onClick={() => {
                    onModeChange('video');
                    onStart('video');
                  }}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-[3px] border border-[#2b72bf] bg-gradient-to-b from-[#3b92ea] to-[#1c6fc7] px-4 text-sm sm:text-[15px] font-bold text-white shadow-sm transition-all hover:from-[#499cf0] hover:to-[#1762b3] active:to-[#125399] disabled:opacity-45 disabled:cursor-not-allowed select-none"
                >
                  <Video className="h-4 w-4" aria-hidden="true" />
                  <span>Video</span>
                </button>

                {/* Text Chat Button */}
                <button
                  type="button"
                  disabled={!wsConnected}
                  onClick={() => {
                    onModeChange('text');
                    onStart('text');
                  }}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-[3px] border border-[#d65a00] bg-gradient-to-b from-[#ff8c2b] to-[#ea6500] px-4 text-sm sm:text-[15px] font-bold text-white shadow-sm transition-all hover:from-[#ff9840] hover:to-[#db5c00] active:to-[#c65100] disabled:opacity-45 disabled:cursor-not-allowed select-none"
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  <span>Text</span>
                </button>
              </div>
              <p className="mt-2.5 text-xs text-[#777777]">
                During chat, press <kbd className="rounded border border-[#ccc] bg-[#eee] px-1 py-0.5 font-mono text-[11px] text-[#333]">Esc</kbd> anytime to skip directly to someone new.
              </p>
            </div>
          </div>

          {/* Right column: Camera preview & Device settings */}
          <div className="flex flex-col justify-center lg:col-span-5">
            <div className="overflow-hidden rounded-[2px] border border-[#b8b8b8] bg-[#fafafa]">
              <div className="relative aspect-[4/3] w-full bg-[#181818]">
                <VideoFeed
                  stream={localStream}
                  muted
                  mirrored={mirrored}
                  cameraOn={videoEnabled}
                  watermark="omegle.com"
                  emptyLabel={mediaError ? 'Camera unavailable' : 'Camera off'}
                  className="h-full w-full"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 py-1.5 text-xs text-white">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white/90">Camera Preview</span>
                    <span className="text-white/80 text-[11px]">
                      {videoEnabled ? 'Cam On' : 'Cam Off'} · {audioEnabled ? 'Mic On' : 'Muted'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Media buttons under preview */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#d0d0d0] bg-[#f5f5f5] p-2">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={onToggleAudio}
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-xs font-medium ${
                      audioEnabled
                        ? 'border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] text-[#333]'
                        : 'border-[#ea6500] bg-[#fff2e6] text-[#ea6500]'
                    }`}
                  >
                    {audioEnabled ? (
                      <Mic className="h-3 w-3 text-[#1e65d6]" aria-hidden="true" />
                    ) : (
                      <MicOff className="h-3 w-3 text-[#ea6500]" aria-hidden="true" />
                    )}
                    <span>{audioEnabled ? 'Mic' : 'Muted'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleVideo}
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-xs font-medium ${
                      videoEnabled
                        ? 'border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] text-[#333]'
                        : 'border-[#ea6500] bg-[#fff2e6] text-[#ea6500]'
                    }`}
                  >
                    {videoEnabled ? (
                      <Video className="h-3 w-3 text-[#1e65d6]" aria-hidden="true" />
                    ) : (
                      <VideoOff className="h-3 w-3 text-[#ea6500]" aria-hidden="true" />
                    )}
                    <span>{videoEnabled ? 'Cam' : 'Cam Off'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleMirror}
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-xs font-medium ${
                      mirrored
                        ? 'border-[#2672bf] bg-[#eef6ff] text-[#1e65d6]'
                        : 'border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] text-[#555]'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
                    <span>Mirror</span>
                  </button>
                </div>

                {!localStream && (
                  <button
                    type="button"
                    onClick={() => void onEnsureMedia()}
                    className="inline-flex items-center rounded-[2px] border border-[#2b72bf] bg-gradient-to-b from-[#3b92ea] to-[#1c6fc7] px-2.5 py-1 text-xs font-bold text-white"
                  >
                    Enable Cam
                  </button>
                )}
              </div>

              {(videoDevices.length > 1 || audioDevices.length > 1 || mediaError) && (
                <div className="space-y-1.5 border-t border-[#d8d8d8] bg-[#f8f8f8] p-2 text-xs">
                  {mediaError && <p className="text-[#c25e00] font-medium">{mediaError}</p>}
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {videoDevices.length > 1 && (
                      <select
                        aria-label="Select camera"
                        value={selectedVideoId}
                        onChange={(e) => onSwitchDevices(e.target.value, selectedAudioId)}
                        className="h-8 rounded-[2px] border border-[#b8b8b8] bg-white px-2 text-xs text-[#333] focus:outline-none"
                      >
                        <option value="">Default Camera</option>
                        {videoDevices.map((dev) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label}
                          </option>
                        ))}
                      </select>
                    )}
                    {audioDevices.length > 1 && (
                      <select
                        aria-label="Select microphone"
                        value={selectedAudioId}
                        onChange={(e) => onSwitchDevices(selectedVideoId, e.target.value)}
                        className="h-8 rounded-[2px] border border-[#b8b8b8] bg-white px-2 text-xs text-[#333] focus:outline-none"
                      >
                        <option value="">Default Microphone</option>
                        {audioDevices.map((dev) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
