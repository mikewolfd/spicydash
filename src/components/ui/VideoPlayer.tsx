import { useEffect, useMemo, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { findSenateStream, resolveVideoSource, type VideoSource } from '../../utils/videoSources';
import { ExternalLink } from './ExternalLink';

const FRAME = 'aspect-video w-full rounded-md bg-code text-inverse';

function EmbeddedPlayer({ source, title }: { source: VideoSource; title: string }) {
  return (
    <iframe
      src={source.embedUrl}
      title={`Video: ${title}`}
      className="h-full w-full rounded-md border-0"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      // YouTube refuses to play for a page that does not say which site it is on.
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

type SenateState = { step: 'finding' } | { step: 'stream'; url: string } | { step: 'embed' } | { step: 'missing' };

const playsStreams = (): boolean => document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== '';

/** Plays the Senate's stream in the browser's own player, or in the Senate's where the browser cannot. */
function SenatePlayer({ source, title }: { source: Extract<VideoSource, { provider: 'senate' }>; title: string }) {
  const [state, setState] = useState<SenateState>({ step: 'finding' });
  useEffect(() => {
    const controller = new AbortController();
    findSenateStream(source.streamUrls, controller.signal)
      .then((url) => setState(!url ? { step: 'missing' } : playsStreams() ? { step: 'stream', url } : { step: 'embed' }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('[VideoPlayer] could not look up the Senate stream:', err);
        // The Senate's own player may still get through.
        setState({ step: 'embed' });
      });
    return () => controller.abort();
  }, [source]);

  if (state.step === 'embed') return <EmbeddedPlayer source={source} title={title} />;
  if (state.step === 'stream') {
    return (
      <video
        src={state.url}
        aria-label={`Video: ${title}`}
        className="h-full w-full rounded-md"
        controls
        autoPlay
        playsInline
        onError={() => setState({ step: 'embed' })}
      />
    );
  }
  return (
    <p role="status" className="flex h-full items-center justify-center p-4 text-center text-sm">
      {state.step === 'finding' ? 'Loading video…' : 'The Senate lists this recording, but its video is missing.'}
    </p>
  );
}

export interface VideoPlayerProps {
  /** Such as `youtube:abc` or `senate:banking100126` (see utils/videoSources.ts). */
  videoKey: string;
  title: string;
  /** Its length or date, shown under the video. */
  detail?: string;
  isPlaying: boolean;
  onPlay: () => void;
}

/** One video. Nothing loads from the site that hosts it until the reader presses play. */
export function VideoPlayer({ videoKey, title, detail, isPlaying, onPlay }: VideoPlayerProps) {
  const frame = useRef<HTMLDivElement>(null);
  const source = useMemo(() => resolveVideoSource(videoKey), [videoKey]);
  // The pressed button goes away, so focus moves to what took its place.
  useEffect(() => {
    if (isPlaying) frame.current?.focus({ preventScroll: true });
  }, [isPlaying, videoKey]);
  if (!source) return null;

  return (
    <div>
      <div ref={frame} tabIndex={-1} className={FRAME}>
        {!isPlaying ? (
          <button
            type="button"
            onClick={onPlay}
            aria-label={`Play video: ${title}`}
            className="group flex h-full w-full rounded-md cursor-pointer flex-col items-center justify-center gap-3 p-4"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-lg bg-accent transition-colors group-hover:bg-accent-hover">
              <Play className="h-7 w-7 translate-x-0.5 fill-current" aria-hidden="true" />
            </span>
            <span className="line-clamp-2 max-w-prose text-center text-sm font-semibold sm:text-base">{title}</span>
          </button>
        ) : source.provider === 'senate' ? (
          <SenatePlayer key={videoKey} source={source} title={title} />
        ) : (
          <EmbeddedPlayer key={videoKey} source={source} title={title} />
        )}
      </div>
      <p className="mt-1 flex flex-wrap items-center justify-between gap-x-4 text-sm text-ink-secondary">
        <span>{detail}</span>
        <ExternalLink href={source.pageUrl} compact>
          Watch on {source.providerName}
        </ExternalLink>
      </p>
    </div>
  );
}
