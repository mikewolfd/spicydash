import { useCallback, useEffect, useState } from 'react';
import type { TopicBriefingPayload } from '../types/entities';
import { fetchTopicBriefing } from '../utils/multiCatalogClient';
import { ApiError, classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

export function useTopicBriefing(topicId: string) {
  const [state, setState] = useState<{
    topicId: string;
    briefing: TopicBriefingPayload | null;
    notFound: boolean;
  }>({ topicId, briefing: null, notFound: false });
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
          setState({ topicId, briefing: data, notFound: false });
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          const isNotFound =
            err instanceof ApiError && (err.status === 404 || err.kind === 'not-found');
          if (isNotFound) {
            setState({ topicId, briefing: null, notFound: true });
            setError(null);
            setErrorRetryable(false);
            setLoading(false);
            return;
          }
          const info = classifyFetchError(err, 'this topic briefing');
          setState({ topicId, briefing: null, notFound: false });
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
  const notFound = state.topicId === topicId ? state.notFound : false;

  return { briefing, notFound, loading, slow, error, errorRetryable, retry };
}
