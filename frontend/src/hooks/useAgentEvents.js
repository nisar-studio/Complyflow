import { useState, useEffect, useRef } from 'react';
import api from '../api/client';

function deriveTerminalStatus(eventList) {
  for (let i = eventList.length - 1; i >= 0; i -= 1) {
    const evt = eventList[i];
    if (!evt) continue;
    if (evt.type === 'AGENT_ERROR') {
      return {
        status: 'error',
        errorMessage: evt.summary || 'An error occurred during agent execution.',
      };
    }
    if (evt.type === 'AGENT_COMPLETED' || evt.type === 'VERIFICATION_COMPLETED') {
      return { status: 'completed', errorMessage: null };
    }
    if (evt.type === 'AGENT_STARTED' || evt.type === 'VERIFICATION_STARTED') {
      return { status: 'running', errorMessage: null };
    }
  }
  return null;
}

export function useAgentEvents(projectId, isAnalyzing) {
  const [events, setEvents] = useState([]);
  const [isLive, setIsLive] = useState(false);
  const [currentTool, setCurrentTool] = useState(null);
  const [agentStatus, setAgentStatus] = useState('idle'); // idle | running | completed | error
  const [errorMessage, setErrorMessage] = useState(null);
  const eventSourceRef = useRef(null);
  const pollIntervalRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const reconnectAttemptsRef = useRef(0);
  const lastProjectIdRef = useRef(null);

  useEffect(() => {
    if (!projectId) return undefined;

    let cancelled = false;

    // Reset state when switching to a different project
    if (lastProjectIdRef.current !== projectId) {
      lastProjectIdRef.current = projectId;
      setEvents([]);
      setCurrentTool(null);
      setErrorMessage(null);
      setAgentStatus(isAnalyzing ? 'running' : 'idle');
    } else if (isAnalyzing) {
      setAgentStatus('running');
      setErrorMessage(null);
    }

    reconnectAttemptsRef.current = 0;

    function stopPolling() {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    }

    function closeSSE() {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setIsLive(false);
    }

    // Always load persisted event history so completed/failed projects
    // immediately display real logs and status instead of hanging in IDLE.
    api.getEvents(projectId).then((initialEvents) => {
      if (cancelled) return;
      if (initialEvents && initialEvents.length > 0) {
        setEvents(initialEvents);
        const latestTool = [...initialEvents].reverse().find((e) => e?.tool)?.tool || null;
        if (latestTool) setCurrentTool(latestTool);

        const derived = deriveTerminalStatus(initialEvents);
        if (derived) {
          if (derived.status === 'error') {
            setAgentStatus('error');
            setErrorMessage(derived.errorMessage);
            closeSSE();
            stopPolling();
          } else if (derived.status === 'completed') {
            setAgentStatus('completed');
            setErrorMessage(null);
            closeSSE();
            stopPolling();
          } else if (derived.status === 'running' && isAnalyzing) {
            setAgentStatus('running');
          }
        }
      } else if (!isAnalyzing) {
        setAgentStatus('idle');
      }
    }).catch((err) => {
      if (!cancelled) {
        console.error('Failed to load initial events:', err);
      }
    });

    if (!isAnalyzing) {
      setIsLive(false);
      return () => {
        cancelled = true;
      };
    }

    const apiBaseUrl =
      import.meta.env.VITE_API_BASE_URL ||
      (import.meta.env.DEV ? '' : 'http://localhost:8000');
    const sseUrl = `${apiBaseUrl}/api/projects/${projectId}/events/stream`;

    function startPolling() {
      if (cancelled || pollIntervalRef.current) return;
      pollIntervalRef.current = setInterval(async () => {
        if (cancelled) return;
        try {
          const latestEvents = await api.getEvents(projectId);
          if (cancelled || !latestEvents) return;
          setEvents(latestEvents);
          const latestTool = [...latestEvents].reverse().find((e) => e?.tool)?.tool || null;
          if (latestTool) setCurrentTool(latestTool);

          const derived = deriveTerminalStatus(latestEvents);
          if (derived?.status === 'completed') {
            setAgentStatus('completed');
            setErrorMessage(null);
            stopPolling();
          } else if (derived?.status === 'error') {
            setAgentStatus('error');
            setErrorMessage(derived.errorMessage);
            stopPolling();
          }
        } catch (pollErr) {
          console.error('Polling error:', pollErr);
        }
      }, 2000);
    }

    function connectSSE() {
      if (cancelled) return;
      try {
        const es = new EventSource(sseUrl, { withCredentials: true });
        eventSourceRef.current = es;

        es.onopen = () => {
          if (cancelled) {
            es.close();
            return;
          }
          setIsLive(true);
          reconnectAttemptsRef.current = 0;
        };

        es.onmessage = (e) => {
          if (cancelled) return;
          try {
            const data = JSON.parse(e.data);
            if (data.type === 'CONNECTED' || data.type === 'HEARTBEAT') return;

            setEvents((prev) => {
              const isDuplicate = prev.some((item) =>
                (item.event_id && data.event_id && item.event_id === data.event_id) ||
                (item.timestamp === data.timestamp && item.type === data.type && item.summary === data.summary)
              );
              if (isDuplicate) return prev;
              return [...prev, data];
            });

            if (data.tool) {
              setCurrentTool(data.tool);
            }

            if (data.type === 'AGENT_COMPLETED' || data.type === 'VERIFICATION_COMPLETED') {
              setAgentStatus('completed');
              setErrorMessage(null);
              closeSSE();
              stopPolling();
            } else if (data.type === 'AGENT_ERROR') {
              setAgentStatus('error');
              setErrorMessage(data.summary || 'Agent encountered an error.');
              closeSSE();
              stopPolling();
            }
          } catch (err) {
            console.error('Failed to parse SSE message:', err);
          }
        };

        es.onerror = () => {
          setIsLive(false);
          es.close();
          if (cancelled) return;
          if (reconnectAttemptsRef.current < 3) {
            reconnectAttemptsRef.current += 1;
            const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current), 5000);
            reconnectTimeoutRef.current = setTimeout(connectSSE, delay);
          } else {
            startPolling();
          }
        };
      } catch {
        startPolling();
      }
    }

    connectSSE();

    return () => {
      cancelled = true;
      closeSSE();
      stopPolling();
    };
  }, [projectId, isAnalyzing]);

  return { events, isLive, currentTool, agentStatus, errorMessage };
}
