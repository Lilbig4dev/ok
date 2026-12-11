import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessageItem,
  ChatMode,
  ClientToServerMessage,
  MediaState,
  ServerToClientMessage,
} from '../types/protocol';

export type SessionPhase = 'lobby' | 'searching' | 'connected' | 'ended';

export type ConnectionQuality = 'idle' | 'connecting' | 'live' | 'reconnecting';

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function createSystemMessage(roomId: string, text: string): ChatMessageItem {
  return {
    id: `sys-${crypto.randomUUID()}`,
    roomId,
    sender: 'system',
    text,
    timestamp: Date.now(),
  };
}

export function useOmegleSession() {
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);
  const [activeChats, setActiveChats] = useState(0);

  const [phase, setPhase] = useState<SessionPhase>('lobby');
  const [mode, setMode] = useState<ChatMode>('video');
  const [interests, setInterests] = useState<string[]>([]);
  const [allowGeneralFallback, setAllowGeneralFallback] = useState(true);

  const [roomId, setRoomId] = useState<string | null>(null);
  const [sharedInterests, setSharedInterests] = useState<string[]>([]);
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const [matchedAt, setMatchedAt] = useState<number | null>(null);
  const [rtcState, setRtcState] = useState<ConnectionQuality>('idle');

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerMedia, setPartnerMedia] = useState<MediaState>({
    videoEnabled: true,
    audioEnabled: true,
  });

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenSharingRef = useRef(screenSharing);
  screenSharingRef.current = screenSharing;

  const [videoDevices, setVideoDevices] = useState<MediaDeviceOption[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceOption[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [selectedAudioId, setSelectedAudioId] = useState<string>('');

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const roomIdRef = useRef<string | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const typingTimeoutRef = useRef<number | null>(null);
  const localTypingRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const unmountedRef = useRef(false);

  const videoEnabledRef = useRef(videoEnabled);
  const audioEnabledRef = useRef(audioEnabled);
  videoEnabledRef.current = videoEnabled;
  audioEnabledRef.current = audioEnabled;

  const sendWs = useCallback((payload: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${i + 1}`,
        }));
      const mics = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${i + 1}`,
        }));
      setVideoDevices(cams);
      setAudioDevices(mics);
    } catch {
      // Ignore enumerate failure on restricted environments
    }
  }, []);

  const stopLocalMedia = useCallback(() => {
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
      setLocalStream(null);
    }
  }, []);

  const ensureLocalMedia = useCallback(
    async (camId?: string, micId?: string): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Camera and microphone API is unavailable in this browser context.');
        return null;
      }

      const targetVideoId = camId ?? selectedVideoId;
      const targetAudioId = micId ?? selectedAudioId;

      // Reuse existing active stream if no device switch requested
      if (!camId && !micId && localStreamRef.current) {
        const hasLive = localStreamRef.current.getTracks().some((t) => t.readyState === 'live');
        if (hasLive) return localStreamRef.current;
      }

      const videoConstraint: boolean | MediaTrackConstraints = targetVideoId
        ? { deviceId: { exact: targetVideoId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };

      const audioConstraint: boolean | MediaTrackConstraints = targetAudioId
        ? { deviceId: { exact: targetAudioId }, echoCancellation: true, noiseSuppression: true }
        : { echoCancellation: true, noiseSuppression: true };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: audioConstraint,
        });

        // Apply current toggle states
        stream.getVideoTracks().forEach((t) => {
          t.enabled = videoEnabledRef.current;
        });
        stream.getAudioTracks().forEach((t) => {
          t.enabled = audioEnabledRef.current;
        });

        stopLocalMedia();
        localStreamRef.current = stream;
        setLocalStream(stream);
        setMediaError(null);
        await refreshDevices();
        return stream;
      } catch (err) {
        // Fallback: try audio-only if camera failed/missing
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: audioConstraint,
          });
          audioOnly.getAudioTracks().forEach((t) => {
            t.enabled = audioEnabledRef.current;
          });
          stopLocalMedia();
          localStreamRef.current = audioOnly;
          setLocalStream(audioOnly);
          setVideoEnabled(false);
          setMediaError('No camera detected or camera access blocked. Audio & text chat active.');
          await refreshDevices();
          return audioOnly;
        } catch {
          const message =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'Camera and microphone permissions were denied. You can still match and text chat.'
              : 'No camera or microphone found. You can watch video and use text chat.';
          setVideoEnabled(false);
          setAudioEnabled(false);
          setMediaError(message);
          return null;
        }
      }
    },
    [refreshDevices, selectedAudioId, selectedVideoId, stopLocalMedia],
  );

  const cleanupPeerConnection = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setScreenSharing(false);

    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore close errors
      }
      pcRef.current = null;
    }
    pendingCandidatesRef.current = [];
    setRemoteStream(null);
    setRtcState('idle');
  }, []);

  const setupPeerConnection = useCallback(
    async (targetRoomId: string, role: 'caller' | 'callee', stream: MediaStream | null) => {
      cleanupPeerConnection();
      setRtcState('connecting');

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const inboundStream = new MediaStream();
      setRemoteStream(inboundStream);

      const activeVideoStream = (screenSharingRef.current && screenStreamRef.current) ? screenStreamRef.current : stream;
      const videoTracks = activeVideoStream?.getVideoTracks() ?? [];
      const audioTracks = stream?.getAudioTracks() ?? [];

      if (videoTracks.length > 0 && activeVideoStream) {
        videoTracks.forEach((track) => pc.addTrack(track, activeVideoStream));
      } else {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }

      if (audioTracks.length > 0 && stream) {
        audioTracks.forEach((track) => pc.addTrack(track, stream));
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((track) => {
            if (!inboundStream.getTracks().some((t) => t.id === track.id)) {
              inboundStream.addTrack(track);
            }
          });
        } else if (event.track) {
          if (!inboundStream.getTracks().some((t) => t.id === event.track.id)) {
            inboundStream.addTrack(event.track);
          }
        }
        // Trigger React state reference update so video element refreshes if needed
        setRemoteStream(new MediaStream(inboundStream.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && roomIdRef.current === targetRoomId) {
          sendWs({
            type: 'webrtc:signal',
            roomId: targetRoomId,
            signalType: 'ice-candidate',
            payload: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        const state = pc.connectionState;
        if (state === 'connected') {
          setRtcState('live');
        } else if (state === 'connecting' || state === 'new') {
          setRtcState('connecting');
        } else if (state === 'disconnected') {
          setRtcState('reconnecting');
        } else if (state === 'failed') {
          setRtcState('reconnecting');
        }
      };

      if (role === 'caller') {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (roomIdRef.current === targetRoomId) {
            sendWs({
              type: 'webrtc:signal',
              roomId: targetRoomId,
              signalType: 'offer',
              payload: offer,
            });
          }
        } catch {
          setRtcState('reconnecting');
        }
      }
    },
    [cleanupPeerConnection, sendWs],
  );

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queue = pendingCandidatesRef.current;
    pendingCandidatesRef.current = [];
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate errors
      }
    }
  }, []);

  const handleServerMessage = useCallback(
    async (msg: ServerToClientMessage) => {
      switch (msg.type) {
        case 'session:ready': {
          setOnlineCount(msg.onlineCount);
          setActiveChats(msg.activeChats);
          break;
        }

        case 'stats:online': {
          setOnlineCount(msg.onlineCount);
          setActiveChats(msg.activeChats);
          break;
        }

        case 'queue:waiting': {
          cleanupPeerConnection();
          roomIdRef.current = null;
          setRoomId(null);
          setSharedInterests([]);
          setMatchedAt(null);
          setPartnerTyping(false);
          setWaitingSince(msg.waitingSince);
          setPhase('searching');
          break;
        }

        case 'match:found': {
          roomIdRef.current = msg.roomId;
          setRoomId(msg.roomId);
          setMode(msg.mode);
          setSharedInterests(msg.sharedInterests);
          setPartnerMedia(msg.partnerMedia);
          setPartnerTyping(false);
          setWaitingSince(null);
          setMatchedAt(Date.now());
          setPhase('connected');

          const introText =
            msg.sharedInterests.length > 0
              ? `You are now connected with someone who also likes ${msg.sharedInterests.join(', ')}.`
              : 'You are now connected with a random stranger. Say hello.';

          setMessages([createSystemMessage(msg.roomId, introText)]);

          if (msg.mode === 'video') {
            const stream = localStreamRef.current ?? (await ensureLocalMedia());
            await setupPeerConnection(msg.roomId, msg.role, stream);
          } else {
            cleanupPeerConnection();
          }
          break;
        }

        case 'chat:message': {
          if (msg.roomId !== roomIdRef.current) return;
          if (msg.sender === 'stranger') {
            setPartnerTyping(false);
          }
          setMessages((prev) => {
            // Idempotent deduplication by server id or matching clientMsgId
            if (prev.some((m) => m.id === msg.id)) return prev;
            if (msg.clientMsgId) {
              const idx = prev.findIndex((m) => m.clientMsgId === msg.clientMsgId);
              if (idx !== -1) {
                const updated = [...prev];
                updated[idx] = {
                  id: msg.id,
                  clientMsgId: msg.clientMsgId,
                  roomId: msg.roomId,
                  sender: msg.sender,
                  text: msg.text,
                  timestamp: msg.timestamp,
                };
                return updated;
              }
            }
            return [
              ...prev,
              {
                id: msg.id,
                clientMsgId: msg.clientMsgId,
                roomId: msg.roomId,
                sender: msg.sender,
                text: msg.text,
                timestamp: msg.timestamp,
              },
            ];
          });
          break;
        }

        case 'typing:update': {
          if (msg.roomId !== roomIdRef.current) return;
          setPartnerTyping(msg.isTyping);
          break;
        }

        case 'media:update': {
          if (msg.roomId !== roomIdRef.current) return;
          setPartnerMedia(msg.media);
          break;
        }

        case 'webrtc:signal': {
          if (msg.roomId !== roomIdRef.current) return;
          const pc = pcRef.current;
          if (!pc) return;

          if (msg.signalType === 'offer') {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit),
              );
              await flushPendingCandidates(pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (roomIdRef.current === msg.roomId) {
                sendWs({
                  type: 'webrtc:signal',
                  roomId: msg.roomId,
                  signalType: 'answer',
                  payload: answer,
                });
              }
            } catch {
              setRtcState('reconnecting');
            }
          } else if (msg.signalType === 'answer') {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit),
              );
              await flushPendingCandidates(pc);
            } catch {
              setRtcState('reconnecting');
            }
          } else if (msg.signalType === 'ice-candidate') {
            const candidate = msg.payload as RTCIceCandidateInit;
            if (!pc.remoteDescription) {
              pendingCandidatesRef.current.push(candidate);
            } else {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              } catch {
                // Ignore invalid ICE candidate
              }
            }
          }
          break;
        }

        case 'partner:left': {
          if (msg.roomId !== roomIdRef.current) return;
          cleanupPeerConnection();
          setPartnerTyping(false);
          setPhase('ended');
          setMessages((prev) => [
            ...prev,
            createSystemMessage(
              msg.roomId,
              msg.reason === 'disconnected'
                ? 'Stranger disconnected.'
                : 'Stranger left the conversation.',
            ),
          ]);
          break;
        }

        case 'error': {
          setServerError(msg.message);
          window.setTimeout(() => setServerError(null), 4500);
          break;
        }
      }
    },
    [
      cleanupPeerConnection,
      ensureLocalMedia,
      flushPendingCandidates,
      sendWs,
      setupPeerConnection,
    ],
  );

  const handleServerMessageRef = useRef(handleServerMessage);
  handleServerMessageRef.current = handleServerMessage;

  // WebSocket lifecycle with auto-reconnect and keepalive
  useEffect(() => {
    unmountedRef.current = false;

    function connect() {
      if (unmountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as ServerToClientMessage;
          void handleServerMessageRef.current(parsed);
        } catch {
          // Ignore malformed server payload
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (unmountedRef.current) return;

        // If we were searching or in a call and WS dropped, reset cleanly
        if (roomIdRef.current) {
          cleanupPeerConnection();
          setPhase('ended');
        }

        const attempt = reconnectAttemptRef.current;
        reconnectAttemptRef.current = Math.min(attempt + 1, 5);
        const delay = Math.min(1000 * 2 ** attempt, 8000);
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    }

    connect();

    const pingInterval = window.setInterval(() => {
      sendWs({ type: 'ping' });
    }, 20000);

    return () => {
      unmountedRef.current = true;
      window.clearInterval(pingInterval);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      cleanupPeerConnection();
      stopLocalMedia();
      wsRef.current?.close();
    };
  }, [cleanupPeerConnection, sendWs, stopLocalMedia]);

  const startMatching = useCallback(
    async (targetMode: ChatMode = mode) => {
      setMode(targetMode);
      setMessages([]);
      setPartnerTyping(false);

      let hasVideo = false;
      let hasAudio = false;

      if (targetMode === 'video') {
        const stream = await ensureLocalMedia();
        hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled));
        hasAudio = Boolean(stream && stream.getAudioTracks().some((t) => t.enabled));
      }

      setPhase('searching');
      setWaitingSince(Date.now());

      sendWs({
        type: 'queue:join',
        mode: targetMode,
        interests,
        allowGeneralFallback,
        media: { videoEnabled: hasVideo, audioEnabled: hasAudio },
      });
    },
    [allowGeneralFallback, ensureLocalMedia, interests, mode, sendWs],
  );

  const nextMatch = useCallback(async () => {
    const activeRoom = roomIdRef.current;
    cleanupPeerConnection();
    setMessages([]);
    setPartnerTyping(false);
    setMatchedAt(null);
    roomIdRef.current = null;
    setRoomId(null);

    if (activeRoom) {
      sendWs({
        type: 'room:leave',
        roomId: activeRoom,
        requeue: true,
      });
      setPhase('searching');
      setWaitingSince(Date.now());
    } else {
      await startMatching(mode);
    }
  }, [cleanupPeerConnection, mode, sendWs, startMatching]);

  const stopChat = useCallback(
    (returnToLobby = false) => {
      const activeRoom = roomIdRef.current;
      cleanupPeerConnection();
      setPartnerTyping(false);
      setWaitingSince(null);
      setMatchedAt(null);

      if (activeRoom) {
        sendWs({
          type: 'room:leave',
          roomId: activeRoom,
          requeue: false,
        });
        if (!returnToLobby && phase === 'connected') {
          setPhase('ended');
          setMessages((prev) => [
            ...prev,
            createSystemMessage(activeRoom, 'You ended the conversation.'),
          ]);
          return;
        }
      } else {
        sendWs({ type: 'queue:leave' });
      }

      if (returnToLobby) {
        roomIdRef.current = null;
        setRoomId(null);
        setMessages([]);
        setPhase('lobby');
      } else {
        setPhase('ended');
      }
    },
    [cleanupPeerConnection, phase, sendWs],
  );

  const sendMessage = useCallback(
    (rawText: string) => {
      const currentRoom = roomIdRef.current;
      if (!currentRoom || phase !== 'connected') return;
      const text = rawText.trim();
      if (!text) return;

      const clientMsgId = crypto.randomUUID();
      setMessages((prev) => [
        ...prev,
        {
          id: `pending-${clientMsgId}`,
          clientMsgId,
          roomId: currentRoom,
          sender: 'you',
          text,
          timestamp: Date.now(),
        },
      ]);

      sendWs({
        type: 'chat:send',
        roomId: currentRoom,
        clientMsgId,
        text,
      });

      if (localTypingRef.current) {
        localTypingRef.current = false;
        sendWs({ type: 'typing:state', roomId: currentRoom, isTyping: false });
      }
    },
    [phase, sendWs],
  );

  const notifyTyping = useCallback(
    (hasText: boolean) => {
      const currentRoom = roomIdRef.current;
      if (!currentRoom || phase !== 'connected') return;

      if (hasText && !localTypingRef.current) {
        localTypingRef.current = true;
        sendWs({ type: 'typing:state', roomId: currentRoom, isTyping: true });
      }

      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }

      if (hasText) {
        typingTimeoutRef.current = window.setTimeout(() => {
          if (localTypingRef.current && roomIdRef.current === currentRoom) {
            localTypingRef.current = false;
            sendWs({ type: 'typing:state', roomId: currentRoom, isTyping: false });
          }
        }, 1600);
      } else if (localTypingRef.current) {
        localTypingRef.current = false;
        sendWs({ type: 'typing:state', roomId: currentRoom, isTyping: false });
      }
    },
    [phase, sendWs],
  );

  const stopScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setScreenSharing(false);

    if (pcRef.current) {
      const videoSender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        const camTrack = localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') ?? null;
        if (camTrack) {
          camTrack.enabled = videoEnabledRef.current;
        }
        await videoSender.replaceTrack(camTrack).catch(() => {});
      }
    }

    if (roomIdRef.current) {
      sendWs({
        type: 'media:state',
        roomId: roomIdRef.current,
        media: {
          videoEnabled: videoEnabledRef.current,
          audioEnabled: audioEnabledRef.current,
          screenSharing: false,
        },
      });
    }
  }, [sendWs]);

  const startScreenShare = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setMediaError('Screen sharing is not supported by your browser or device.');
      window.setTimeout(() => setMediaError(null), 4000);
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      setScreenStream(displayStream);
      setScreenSharing(true);

      screenTrack.onended = () => {
        void stopScreenShare();
      };

      if (pcRef.current) {
        const videoSender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(screenTrack).catch(() => {});
        }
      }

      if (roomIdRef.current) {
        sendWs({
          type: 'media:state',
          roomId: roomIdRef.current,
          media: {
            videoEnabled: videoEnabledRef.current,
            audioEnabled: audioEnabledRef.current,
            screenSharing: true,
          },
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return;
      }
      setMediaError('Unable to start screen sharing.');
      window.setTimeout(() => setMediaError(null), 4000);
    }
  }, [sendWs, stopScreenShare]);

  const toggleScreenShare = useCallback(async () => {
    if (screenSharingRef.current) {
      await stopScreenShare();
    } else {
      await startScreenShare();
    }
  }, [startScreenShare, stopScreenShare]);

  const toggleVideo = useCallback(async () => {
    let stream = localStreamRef.current;
    if (!stream && !videoEnabledRef.current) {
      stream = await ensureLocalMedia();
    }
    const nextVal = !videoEnabledRef.current;
    if (stream) {
      stream.getVideoTracks().forEach((t) => {
        t.enabled = nextVal;
      });
    }
    setVideoEnabled(nextVal);

    if (!screenSharingRef.current && pcRef.current && stream) {
      const videoSender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        const track = stream.getVideoTracks()[0];
        if (track) {
          await videoSender.replaceTrack(nextVal ? track : null).catch(() => {});
        }
      }
    }

    if (roomIdRef.current) {
      sendWs({
        type: 'media:state',
        roomId: roomIdRef.current,
        media: {
          videoEnabled: nextVal,
          audioEnabled: audioEnabledRef.current,
          screenSharing: screenSharingRef.current,
        },
      });
    }
  }, [ensureLocalMedia, sendWs]);

  const toggleAudio = useCallback(async () => {
    let stream = localStreamRef.current;
    if (!stream && !audioEnabledRef.current) {
      stream = await ensureLocalMedia();
    }
    const nextVal = !audioEnabledRef.current;
    if (stream) {
      stream.getAudioTracks().forEach((t) => {
        t.enabled = nextVal;
      });
    }
    setAudioEnabled(nextVal);

    if (roomIdRef.current) {
      sendWs({
        type: 'media:state',
        roomId: roomIdRef.current,
        media: {
          videoEnabled: videoEnabledRef.current,
          audioEnabled: nextVal,
          screenSharing: screenSharingRef.current,
        },
      });
    }
  }, [ensureLocalMedia, sendWs]);

  const switchDevices = useCallback(
    async (camId: string, micId: string) => {
      setSelectedVideoId(camId);
      setSelectedAudioId(micId);
      const newStream = await ensureLocalMedia(camId, micId);
      if (newStream && pcRef.current) {
        const senders = pcRef.current.getSenders();
        const newVideo = newStream.getVideoTracks()[0];
        const newAudio = newStream.getAudioTracks()[0];

        if (newVideo && !screenSharingRef.current) {
          const videoSender = senders.find((s) => s.track?.kind === 'video');
          if (videoSender) {
            await videoSender.replaceTrack(newVideo).catch(() => {});
          }
        }
        if (newAudio) {
          const audioSender = senders.find((s) => s.track?.kind === 'audio');
          if (audioSender) {
            await audioSender.replaceTrack(newAudio).catch(() => {});
          }
        }
      }
    },
    [ensureLocalMedia],
  );

  return {
    wsConnected,
    onlineCount,
    activeChats,
    phase,
    mode,
    setMode,
    interests,
    setInterests,
    allowGeneralFallback,
    setAllowGeneralFallback,
    roomId,
    sharedInterests,
    waitingSince,
    matchedAt,
    rtcState,
    messages,
    partnerTyping,
    partnerMedia,
    localStream,
    remoteStream,
    screenSharing,
    screenStream,
    videoEnabled,
    audioEnabled,
    mediaError,
    serverError,
    videoDevices,
    audioDevices,
    selectedVideoId,
    selectedAudioId,
    isScreenShareSupported: typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia),
    ensureLocalMedia,
    startMatching,
    nextMatch,
    stopChat,
    sendMessage,
    notifyTyping,
    toggleVideo,
    toggleAudio,
    toggleScreenShare,
    stopScreenShare,
    switchDevices,
  };
}
