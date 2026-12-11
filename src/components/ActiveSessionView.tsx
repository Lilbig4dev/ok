import { useEffect, useState } from 'react';
import {
  FlipHorizontal2,
  Loader2,
  Mic,
  MicOff,
  ScreenShare,
  ScreenShareOff,
  Video,
  VideoOff,
} from 'lucide-react';
import type { ChatMessageItem, ChatMode, MediaState } from '../types/protocol';
import type { ConnectionQuality, SessionPhase } from '../hooks/useOmegleSession';
import { ChatPanel } from './ChatPanel';
import { VideoFeed } from './VideoFeed';

interface ActiveSessionViewProps {
  phase: SessionPhase;
  mode: ChatMode;
  rtcState: ConnectionQuality;
  sharedInterests: string[];
  waitingSince: number | null;
  matchedAt: number | null;
  messages: ChatMessageItem[];
  partnerTyping: boolean;
  partnerMedia: MediaState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  screenSharing: boolean;
  screenStream: MediaStream | null;
  videoEnabled: boolean;
  audioEnabled: boolean;
  mirrored: boolean;
  escArmed: boolean;
  isScreenShareSupported: boolean;
  onNextMatch: () => void;
  onStopChat: () => void;
  onReturnToLobby: () => void;
  onSendMessage: (text: string) => void;
  onTypingChange: (hasText: boolean) => void;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onToggleScreenShare: () => void;
  onToggleMirror: () => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ActiveSessionView({
  phase,
  mode,
  rtcState,
  sharedInterests,
  waitingSince,
  matchedAt,
  messages,
  partnerTyping,
  partnerMedia,
  localStream,
  remoteStream,
  screenSharing,
  screenStream,
  videoEnabled,
  audioEnabled,
  mirrored,
  escArmed,
  isScreenShareSupported,
  onNextMatch,
  onStopChat,
  onReturnToLobby,
  onSendMessage,
  onTypingChange,
  onToggleVideo,
  onToggleAudio,
  onToggleScreenShare,
  onToggleMirror,
}: ActiveSessionViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const anchorTime = phase === 'connected' ? matchedAt : phase === 'searching' ? waitingSince : null;
  const elapsedSeconds = anchorTime ? Math.max(0, Math.floor((nowMs - anchorTime) / 1000)) : 0;
  const elapsedLabel = formatDuration(elapsedSeconds);

  const isPartnerScreen = Boolean(partnerMedia.screenSharing);
  const remoteHasVideo =
    Boolean(remoteStream) &&
    remoteStream!.getVideoTracks().some((t) => t.readyState === 'live') &&
    (partnerMedia.videoEnabled || isPartnerScreen);

  const activeSelfStream = screenSharing ? screenStream : localStream;
  const selfCameraOn = screenSharing ? true : videoEnabled;

  // Text-Only classic mode
  if (mode === 'text') {
    return (
      <main className="mx-auto flex h-[calc(100dvh-60px)] w-full max-w-4xl flex-col p-2 sm:p-4">
        <div className="min-h-0 flex-1 overflow-hidden border border-[#b8b8b8] bg-white shadow-sm rounded-[2px]">
          <ChatPanel
            messages={messages}
            phase={phase}
            partnerTyping={partnerTyping}
            sharedInterests={sharedInterests}
            elapsedLabel={elapsedLabel}
            escArmed={escArmed}
            onSendMessage={onSendMessage}
            onTypingChange={onTypingChange}
            onNextMatch={onNextMatch}
            onStopChat={onStopChat}
            onReturnToLobby={onReturnToLobby}
          />
        </div>
      </main>
    );
  }

  // Exact 1:1 Video Chat Layout matching the screenshot:
  // Left: Stacked Stranger (top) + You (bottom) video boxes with "omegle.com" watermark
  // Right: Full height white chat box with Stop [Esc] / Input / Send [Enter]
  return (
    <main className="mx-auto flex h-[calc(100dvh-56px)] w-full max-w-[1440px] flex-col gap-2 overflow-hidden p-2 sm:p-3 lg:flex-row">
      {/* Left Column: Stacked Videos (Stranger on top, You on bottom) */}
      <section className="flex shrink-0 flex-col gap-2 lg:h-full lg:w-[360px] xl:w-[400px]">
        {/* Top Video: Stranger */}
        <div className="relative aspect-[4/3] w-full overflow-hidden border border-[#b0b0b0] bg-[#1a1a1a] shadow-sm rounded-[2px] max-h-[300px] lg:max-h-none">
          <VideoFeed
            stream={remoteStream}
            muted={false}
            cameraOn={remoteHasVideo}
            objectFit={isPartnerScreen ? 'contain' : 'cover'}
            watermark="omegle.com"
            emptyLabel={
              phase === 'searching'
                ? 'Looking for a stranger...'
                : phase === 'ended'
                  ? 'Stranger disconnected'
                  : !partnerMedia.videoEnabled && !isPartnerScreen
                    ? 'Stranger camera off'
                    : 'Connecting...'
            }
            className="h-full w-full"
          />

          {/* Searching overlay */}
          {phase === 'searching' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1a1a1a]/95 px-4 text-center select-none">
              <Loader2 className="h-6 w-6 animate-spin text-[#3fa7f3]" aria-hidden="true" />
              <div className="text-[13px] text-slate-200">
                <span>Looking for someone you can chat with...</span>
                <span className="block text-[11px] text-slate-400 font-mono mt-0.5">
                  Elapsed: {elapsedLabel}
                </span>
              </div>
            </div>
          )}

          {/* Ended overlay */}
          {phase === 'ended' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#111111]/90 px-4 text-center select-none">
              <span className="text-sm font-semibold text-white">Stranger disconnected</span>
              <button
                type="button"
                onClick={onNextMatch}
                className="mt-1 inline-flex items-center gap-1.5 rounded-[3px] border border-[#2b72bf] bg-gradient-to-b from-[#3b92ea] to-[#1c6fc7] px-3.5 py-1 text-xs font-bold text-white shadow-sm hover:from-[#499cf0] hover:to-[#1762b3]"
              >
                New stranger (Esc)
              </button>
            </div>
          )}

          {/* Partner Screen Share badge */}
          {isPartnerScreen && phase === 'connected' && (
            <div className="absolute top-2 left-2 z-10 flex items-center gap-1 rounded bg-[#2a7bc6]/90 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">
              <ScreenShare className="h-3 w-3" aria-hidden="true" />
              <span>Stranger&apos;s Screen</span>
            </div>
          )}
        </div>

        {/* Bottom Video: You */}
        <div className="relative aspect-[4/3] w-full overflow-hidden border border-[#b0b0b0] bg-[#1a1a1a] shadow-sm rounded-[2px] max-h-[300px] lg:max-h-none">
          <VideoFeed
            stream={activeSelfStream}
            muted
            mirrored={screenSharing ? false : mirrored}
            cameraOn={selfCameraOn}
            objectFit={screenSharing ? 'contain' : 'cover'}
            emptyLabel={screenSharing ? 'Screen off' : 'Camera off'}
            className="h-full w-full"
          />

          {/* Corner badge for You */}
          <div className="pointer-events-none absolute bottom-1.5 left-2 z-10 text-[12px] font-bold text-white/80 select-none">
            {screenSharing ? (
              <span className="text-[#60a5fa] font-semibold">Your Screen</span>
            ) : (
              <span>You {!audioEnabled ? '(Muted)' : ''}</span>
            )}
          </div>
        </div>

        {/* Media Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-[2px] border border-[#c8c8c8] bg-[#f5f5f5] p-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={onToggleAudio}
              title={audioEnabled ? 'Mute Mic (M)' : 'Unmute Mic (M)'}
              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                audioEnabled
                  ? 'border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] text-[#333] hover:to-[#e0e0e0]'
                  : 'border-[#ea6500] bg-[#fff2e6] text-[#ea6500] font-semibold'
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
              title={videoEnabled ? 'Turn Cam Off (V)' : 'Turn Cam On (V)'}
              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                videoEnabled
                  ? 'border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] text-[#333] hover:to-[#e0e0e0]'
                  : 'border-[#ea6500] bg-[#fff2e6] text-[#ea6500] font-semibold'
              }`}
            >
              {videoEnabled ? (
                <Video className="h-3 w-3 text-[#1e65d6]" aria-hidden="true" />
              ) : (
                <VideoOff className="h-3 w-3 text-[#ea6500]" aria-hidden="true" />
              )}
              <span>{videoEnabled ? 'Cam' : 'Cam Off'}</span>
            </button>

            {/* Screen Share button */}
            <button
              type="button"
              onClick={onToggleScreenShare}
              disabled={!isScreenShareSupported}
              title={
                !isScreenShareSupported
                  ? 'Screen sharing not supported on this browser'
                  : screenSharing
                    ? 'Stop Screen Sharing (S)'
                    : 'Share Screen (S)'
              }
              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                screenSharing
                  ? 'border-[#2672bf] bg-[#eef6ff] text-[#1e65d6] font-bold'
                  : 'border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] text-[#333] hover:to-[#e0e0e0]'
              }`}
            >
              {screenSharing ? (
                <ScreenShareOff className="h-3 w-3 text-[#1e65d6]" aria-hidden="true" />
              ) : (
                <ScreenShare className="h-3 w-3 text-[#1e65d6]" aria-hidden="true" />
              )}
              <span>{screenSharing ? 'Stop Screen' : 'Share Screen'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMirror}
              title="Mirror Video"
              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                mirrored
                  ? 'border-[#2672bf] bg-[#eef6ff] text-[#1e65d6]'
                  : 'border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] text-[#555] hover:to-[#e0e0e0]'
              }`}
            >
              <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
              <span>Mirror</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onReturnToLobby}
            className="inline-flex items-center rounded-[2px] border border-[#c0c0c0] bg-gradient-to-b from-white to-[#ececec] px-2 py-1 text-[11px] font-medium text-[#444] hover:to-[#e0e0e0]"
          >
            Home
          </button>
        </div>
      </section>

      {/* Right Column: Full Height Chat Box */}
      <section className="min-h-0 flex-1 overflow-hidden border border-[#b0b0b0] bg-white shadow-sm rounded-[2px]">
        <ChatPanel
          messages={messages}
          phase={phase}
          partnerTyping={partnerTyping}
          sharedInterests={sharedInterests}
          elapsedLabel={elapsedLabel}
          escArmed={escArmed}
          onSendMessage={onSendMessage}
          onTypingChange={onTypingChange}
          onNextMatch={onNextMatch}
          onStopChat={onStopChat}
          onReturnToLobby={onReturnToLobby}
        />
      </section>
    </main>
  );
}
