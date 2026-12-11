/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ActiveSessionView } from './components/ActiveSessionView';
import { LobbyView } from './components/LobbyView';
import { OmegleLogo } from './components/OmegleLogo';
import { useOmegleSession } from './hooks/useOmegleSession';

export default function App() {
  const session = useOmegleSession();
  const [mirrored, setMirrored] = useState(true);
  const [escArmed, setEscArmed] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const escTimeoutRef = useRef<number | null>(null);
  const interestInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEscArmed(false);
    if (escTimeoutRef.current) {
      window.clearTimeout(escTimeoutRef.current);
      escTimeoutRef.current = null;
    }
  }, [session.phase, session.roomId]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (session.phase === 'connected') {
          e.preventDefault();
          if (escArmed) {
            setEscArmed(false);
            if (escTimeoutRef.current) {
              window.clearTimeout(escTimeoutRef.current);
              escTimeoutRef.current = null;
            }
            void session.nextMatch();
          } else {
            setEscArmed(true);
            escTimeoutRef.current = window.setTimeout(() => {
              setEscArmed(false);
            }, 3000);
          }
        } else if (session.phase === 'searching') {
          e.preventDefault();
          session.stopChat(true);
        } else if (session.phase === 'ended') {
          e.preventDefault();
          void session.nextMatch();
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTypingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTypingField) return;

      if (e.key.toLowerCase() === 'm' && session.mode === 'video') {
        e.preventDefault();
        void session.toggleAudio();
      } else if (e.key.toLowerCase() === 'v' && session.mode === 'video') {
        e.preventDefault();
        void session.toggleVideo();
      } else if (e.key.toLowerCase() === 's' && session.mode === 'video' && session.phase === 'connected') {
        e.preventDefault();
        void session.toggleScreenShare();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [escArmed, session, shortcutsOpen]);

  function handleNavMode(targetMode: 'video' | 'text') {
    if (session.phase !== 'lobby') {
      session.stopChat(true);
    }
    session.setMode(targetMode);
  }

  function handleNavInterests() {
    if (session.phase !== 'lobby') {
      session.stopChat(true);
    }
    window.setTimeout(() => {
      interestInputRef.current?.focus();
    }, 60);
  }

  function handleHeaderPrimaryAction() {
    if (session.phase === 'lobby') {
      void session.startMatching(session.mode);
    } else {
      session.stopChat(true);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-slate-900">
      {/* Classic OG Omegle Header matching screenshot */}
      <header className="flex h-14 sm:h-16 shrink-0 items-center justify-between gap-4 border-b border-[#d8d8d8] bg-white px-3 sm:px-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
        {/* Left: Omegle logo + Talk to strangers! */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <button
            type="button"
            onClick={() => session.stopChat(true)}
            className="flex items-center transition-opacity hover:opacity-90 select-none shrink-0"
          >
            <OmegleLogo />
          </button>
          <span className="hidden sm:inline text-[18px] sm:text-[21px] font-bold text-[#111111] tracking-tight select-none">
            Talk to strangers!
          </span>
        </div>

        {/* Center navigation for mode selection & shortcuts */}
        <nav className="hidden lg:flex items-center gap-5 text-xs sm:text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => handleNavMode('video')}
            className={`transition-colors hover:text-[#1E78FF] whitespace-nowrap shrink-0 ${
              session.mode === 'video' ? 'font-bold text-[#1E78FF]' : ''
            }`}
          >
            Video
          </button>
          <button
            type="button"
            onClick={() => handleNavMode('text')}
            className={`transition-colors hover:text-[#FF7A00] whitespace-nowrap shrink-0 ${
              session.mode === 'text' ? 'font-bold text-[#FF7A00]' : ''
            }`}
          >
            Text
          </button>
          <button
            type="button"
            onClick={handleNavInterests}
            className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            Interests
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            Shortcuts
          </button>
        </nav>

        {/* Right: Real live online counter */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-bold text-[#2A7BC6] text-[15px] sm:text-[18px] tracking-tight select-none">
            {session.onlineCount.toLocaleString()} online now
          </span>
          {session.phase !== 'lobby' && (
            <button
              type="button"
              onClick={() => session.stopChat(true)}
              className="inline-flex h-8 items-center rounded-[3px] border border-[#c2c2c2] bg-gradient-to-b from-[#fbfbfb] to-[#ececec] px-2.5 text-xs font-semibold text-[#333] hover:to-[#dfdfdf]"
            >
              Home
            </button>
          )}
        </div>
      </header>

      {/* Transient server error banner */}
      {session.serverError && (
        <div
          role="alert"
          className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-center text-xs font-medium text-rose-700"
        >
          {session.serverError}
        </div>
      )}

      {/* Main Workspace */}
      {session.phase === 'lobby' ? (
        <LobbyView
          mode={session.mode}
          onModeChange={session.setMode}
          interests={session.interests}
          onInterestsChange={session.setInterests}
          allowGeneralFallback={session.allowGeneralFallback}
          onAllowGeneralFallbackChange={session.setAllowGeneralFallback}
          onlineCount={session.onlineCount}
          activeChats={session.activeChats}
          wsConnected={session.wsConnected}
          localStream={session.localStream}
          videoEnabled={session.videoEnabled}
          audioEnabled={session.audioEnabled}
          mirrored={mirrored}
          mediaError={session.mediaError}
          videoDevices={session.videoDevices}
          audioDevices={session.audioDevices}
          selectedVideoId={session.selectedVideoId}
          selectedAudioId={session.selectedAudioId}
          onEnsureMedia={() => session.ensureLocalMedia()}
          onToggleVideo={() => void session.toggleVideo()}
          onToggleAudio={() => void session.toggleAudio()}
          onToggleMirror={() => setMirrored((m) => !m)}
          onSwitchDevices={(camId, micId) => void session.switchDevices(camId, micId)}
          onStart={(targetMode) => void session.startMatching(targetMode)}
          interestInputRef={interestInputRef}
        />
      ) : (
        <ActiveSessionView
          phase={session.phase}
          mode={session.mode}
          rtcState={session.rtcState}
          sharedInterests={session.sharedInterests}
          waitingSince={session.waitingSince}
          matchedAt={session.matchedAt}
          messages={session.messages}
          partnerTyping={session.partnerTyping}
          partnerMedia={session.partnerMedia}
          localStream={session.localStream}
          remoteStream={session.remoteStream}
          screenSharing={session.screenSharing}
          screenStream={session.screenStream}
          videoEnabled={session.videoEnabled}
          audioEnabled={session.audioEnabled}
          mirrored={mirrored}
          escArmed={escArmed}
          isScreenShareSupported={session.isScreenShareSupported}
          onNextMatch={() => void session.nextMatch()}
          onStopChat={() => session.stopChat(false)}
          onReturnToLobby={() => session.stopChat(true)}
          onSendMessage={session.sendMessage}
          onTypingChange={session.notifyTyping}
          onToggleVideo={() => void session.toggleVideo()}
          onToggleAudio={() => void session.toggleAudio()}
          onToggleScreenShare={() => void session.toggleScreenShare()}
          onToggleMirror={() => setMirrored((m) => !m)}
        />
      )}

      {/* Light-mode Keyboard Shortcuts & Privacy Modal */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 px-4"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Shortcuts & Info
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShortcutsOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 divide-y divide-slate-200 text-sm">
              <div className="flex items-center justify-between py-3">
                <span className="text-slate-700">Skip to next stranger</span>
                <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-1 font-mono text-xs text-slate-800">
                  Esc × 2
                </kbd>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-slate-700">Send message</span>
                <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-1 font-mono text-xs text-slate-800">
                  Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-slate-700">Toggle microphone</span>
                <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-1 font-mono text-xs text-slate-800">
                  M
                </kbd>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-slate-700">Toggle camera</span>
                <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-1 font-mono text-xs text-slate-800">
                  V
                </kbd>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-slate-700">Toggle screen share</span>
                <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-1 font-mono text-xs text-slate-800">
                  S
                </kbd>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Video, audio, and screen streams connect peer-to-peer over WebRTC. No
              transcripts, accounts, or age gates are saved.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
