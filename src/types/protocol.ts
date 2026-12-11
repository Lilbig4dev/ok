export type ChatMode = 'video' | 'text';

export interface MediaState {
  videoEnabled: boolean;
  audioEnabled: boolean;
  screenSharing?: boolean;
}

export type SignalType = 'offer' | 'answer' | 'ice-candidate';

export interface ChatMessageItem {
  id: string;
  clientMsgId?: string;
  roomId: string;
  sender: 'you' | 'stranger' | 'system';
  text: string;
  timestamp: number;
}

export type ClientToServerMessage =
  | {
      type: 'queue:join';
      mode: ChatMode;
      interests: string[];
      allowGeneralFallback: boolean;
      media: MediaState;
    }
  | {
      type: 'queue:leave';
    }
  | {
      type: 'chat:send';
      roomId: string;
      clientMsgId: string;
      text: string;
    }
  | {
      type: 'typing:state';
      roomId: string;
      isTyping: boolean;
    }
  | {
      type: 'media:state';
      roomId: string;
      media: MediaState;
    }
  | {
      type: 'webrtc:signal';
      roomId: string;
      signalType: SignalType;
      payload: unknown;
    }
  | {
      type: 'room:leave';
      roomId: string;
      requeue: boolean;
    }
  | {
      type: 'ping';
    };

export type ServerToClientMessage =
  | {
      type: 'session:ready';
      peerId: string;
      onlineCount: number;
      activeChats: number;
    }
  | {
      type: 'stats:online';
      onlineCount: number;
      activeChats: number;
    }
  | {
      type: 'queue:waiting';
      mode: ChatMode;
      interests: string[];
      waitingSince: number;
    }
  | {
      type: 'match:found';
      roomId: string;
      role: 'caller' | 'callee';
      mode: ChatMode;
      sharedInterests: string[];
      partnerMedia: MediaState;
    }
  | {
      type: 'chat:message';
      id: string;
      clientMsgId?: string;
      roomId: string;
      sender: 'you' | 'stranger';
      text: string;
      timestamp: number;
    }
  | {
      type: 'typing:update';
      roomId: string;
      isTyping: boolean;
    }
  | {
      type: 'media:update';
      roomId: string;
      media: MediaState;
    }
  | {
      type: 'webrtc:signal';
      roomId: string;
      signalType: SignalType;
      payload: unknown;
    }
  | {
      type: 'partner:left';
      roomId: string;
      reason: 'disconnected' | 'skipped';
    }
  | {
      type: 'error';
      message: string;
    };
