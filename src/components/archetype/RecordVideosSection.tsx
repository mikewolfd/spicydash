import { useRef, useState } from 'react';
import type { RecordVideos } from '../../types/entities';
import { Card } from '../ui/Card';
import { SectionHeader } from '../ui/SectionHeader';
import { ShowMore } from '../ui/ShowMore';
import { SourceLine } from '../ui/SourceLine';
import { GlossaryText } from '../ui/TermDef';
import { TitleText } from '../ui/TitleText';
import { VideoPlayer } from '../ui/VideoPlayer';

const SHOWN_AT_FIRST = 4;

/** The recordings of a record: one player, and a list to choose from when there are several. */
export function RecordVideosSection({ videos }: { videos: RecordVideos }) {
  const { id, title, subtitle, sourceTable, items } = videos;
  const player = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shown, setShown] = useState(SHOWN_AT_FIRST);
  const current = items[selected];
  if (!current) return null;

  return (
    <Card id={id} className="scroll-mt-24">
      <SectionHeader title={title} subtitle={subtitle} />
      <SourceLine sourceTable={sourceTable} />
      <div className={`mt-4 grid grid-cols-1 gap-x-6 gap-y-4 ${items.length > 1 ? 'lg:grid-cols-12' : 'max-w-3xl'}`}>
        <div ref={player} className={`scroll-mt-24 ${items.length > 1 ? 'lg:col-span-7' : ''}`.trim()}>
          <VideoPlayer videoKey={current.key} title={current.label} isPlaying={isPlaying} onPlay={() => setIsPlaying(true)} />
          {current.detail && (
            <p className="text-sm text-ink-secondary">
              <GlossaryText text={current.detail} />
            </p>
          )}
        </div>
        {items.length > 1 && (
          <div className="lg:col-span-5">
            <ul id={`${id}-list`} className="border-b border-line-subtle">
              {items.slice(0, shown).map((item, i) => (
                <li key={`${item.key}-${i}`} className="border-t border-line-subtle">
                  <button
                    type="button"
                    aria-current={i === selected ? 'true' : undefined}
                    onClick={() => {
                      setSelected(i);
                      setIsPlaying(true);
                      player.current?.scrollIntoView({ block: 'nearest' });
                    }}
                    className={`block min-h-11 w-full cursor-pointer px-2 py-2 text-left text-sm hover:bg-subtle ${i === selected ? 'bg-tint' : ''}`.trim()}
                  >
                    <span className="block font-medium text-link">
                      <TitleText text={item.label} />
                    </span>
                    {item.detail && <span className="block text-xs text-ink-secondary">{item.detail}</span>}
                  </button>
                </li>
              ))}
            </ul>
            <ShowMore
              listId={`${id}-list`}
              shown={shown}
              total={items.length}
              initial={SHOWN_AT_FIRST}
              noun={['video', 'videos']}
              onChange={setShown}
              className="mt-3"
            />
          </div>
        )}
      </div>
    </Card>
  );
}
