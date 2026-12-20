import { useCallback, useEffect, useState } from 'react';
import type { TopicBriefingPayload } from '../types/entities';
import { fetchTopicBriefing } from '../utils/multiCatalogClient';
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

export function useTopicBriefing(topicId: string) {
  const [state, setState] = useState<{
    topicId: string;
    briefing: TopicBriefingPayload | null;
  }>({ topicId, briefing: null });
  const [loading, setLoading] = useState(true);
  const slow = useSlowLoading(loading);
  const [error, setError] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(true);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setErrorRetryable(true);
    fetchTopicBriefing(topicId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ topicId, briefing: data });
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          const info = classifyFetchError(err, 'this topic briefing');
          setState({ topicId, briefing: null });
          setError(info.userMessage);
          setErrorRetryable(info.retryable);
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [topicId, retryNonce]);

  const retry = useCallback(() => setRetryNonce((n) => n + 1), []);
  const briefing = state.topicId === topicId ? state.briefing : null;

  return { briefing, loading, slow, error, errorRetryable, retry };
}
