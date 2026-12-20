import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { UserRole } from '../types/database';

export interface ChessRoomEvent {
  fen: string;
  pgn: string;
  lastMoveSan?: string | null;
  orientation?: 'white' | 'black';
  currentMoveIndex?: number;
  senderName: string;
  senderRole: UserRole;
  updatedAt: number;
}

interface UseRealtimeChessRoomOptions {
  roomId: string;
  senderName: string;
  senderRole: UserRole;
  onRemoteUpdate: (event: ChessRoomEvent) => void;
}

export function useRealtimeChessRoom({
  roomId,
  senderName,
  senderRole,
  onRemoteUpdate,
}: UseRealtimeChessRoomOptions) {
  const [status, setStatus] = useState<'local' | 'connecting' | 'connected' | 'error'>(
    isSupabaseConfigured ? 'connecting' : 'local',
  );
  const [lastSyncLabel, setLastSyncLabel] = useState<string>(
    isSupabaseConfigured ? 'Connecting to room…' : 'Local Demo Sync (add Supabase keys for live sync)',
  );

  const channelRef = useRef<RealtimeChannel | null>(null);
  const onRemoteRef = useRef(onRemoteUpdate);
  onRemoteRef.current = onRemoteUpdate;

  useEffect(() => {
    const cleanRoom = roomId.trim() || 'ccc-default-room';
    if (!isSupabaseConfigured || !supabase) {
      setStatus('local');
      setLastSyncLabel('Local classroom mode — Supabase keys not configured');
      return;
    }

    const client = supabase;
    setStatus('connecting');
    setLastSyncLabel(`Joining room "${cleanRoom}"…`);

    const channel = client.channel(`ccc-chess-room:${cleanRoom}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'position_update' }, ({ payload }) => {
        const evt = payload as ChessRoomEvent;
        if (!evt?.fen) return;
        setLastSyncLabel(`Synced from ${evt.senderName}${evt.lastMoveSan ? ` (${evt.lastMoveSan})` : ''}`);
        onRemoteRef.current(evt);
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') {
          setStatus('connected');
          setLastSyncLabel(`Live Realtime connected · room "${cleanRoom}"`);
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
          setStatus('error');
          setLastSyncLabel('Realtime connection unavailable — operating locally');
        }
      });

    channelRef.current = channel;

    return () => {
      void client.removeChannel(channel);
      channelRef.current = null;
    };
  }, [roomId]);

  const broadcastPosition = useCallback(
    (payload: {
      fen: string;
      pgn: string;
      lastMoveSan?: string | null;
      orientation?: 'white' | 'black';
      currentMoveIndex?: number;
    }) => {
      if (!channelRef.current || status !== 'connected') return;
      const event: ChessRoomEvent = {
        ...payload,
        senderName,
        senderRole,
        updatedAt: Date.now(),
      };
      void channelRef.current.send({
        type: 'broadcast',
        event: 'position_update',
        payload: event,
      });
      setLastSyncLabel(`Broadcasted${payload.lastMoveSan ? ` ${payload.lastMoveSan}` : ' position'} to room`);
    },
    [senderName, senderRole, status],
  );

  return {
    status,
    lastSyncLabel,
    broadcastPosition,
    isLiveSupabase: status === 'connected',
  };
}
