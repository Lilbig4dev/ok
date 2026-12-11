import { useEffect, useRef } from 'react';
import { VideoOff } from 'lucide-react';

interface VideoFeedProps {
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  cameraOn?: boolean;
  emptyLabel?: string;
  className?: string;
  objectFit?: 'cover' | 'contain';
  watermark?: string;
}

export function VideoFeed({
  stream,
  muted = false,
  mirrored = false,
  cameraOn = true,
  emptyLabel = 'Camera off',
  className = '',
  objectFit = 'cover',
  watermark,
}: VideoFeedProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      void el.play().catch(() => {
        // Browser may require interaction before unmuted autoplay
      });
    }
  }, [stream]);

  const hasLiveVideoTrack =
    Boolean(stream) &&
    cameraOn &&
    stream!.getVideoTracks().some((track) => track.readyState === 'live' && track.enabled);

  return (
    <div className={`relative overflow-hidden bg-[#181818] ${className}`}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`h-full w-full ${
          objectFit === 'contain' ? 'object-contain' : 'object-cover'
        } transition-opacity duration-200 ${
          mirrored ? '-scale-x-100' : ''
        } ${hasLiveVideoTrack ? 'opacity-100' : 'opacity-0'}`}
      />

      {watermark && hasLiveVideoTrack && (
        <div
          className="pointer-events-none absolute bottom-1.5 left-2 z-10 text-[13px] font-bold tracking-tight text-white/75 select-none"
          style={{
            textShadow: '0 1px 3px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.95)',
            fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
          }}
        >
          {watermark}
        </div>
      )}

      {!hasLiveVideoTrack && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#181818] px-3 text-center text-slate-300">
          <VideoOff className="h-5 w-5 text-slate-400" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-300">{emptyLabel}</span>
        </div>
      )}
    </div>
  );
}
