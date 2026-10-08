"use client";

import { useQuery } from "@tanstack/react-query";
import { Mic, MicOff, PhoneOff, Send, Square, Users, Video, VideoOff } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { PageLoading } from "@/components/brand/loaders";
import { Mark } from "@/components/brand/logo";
import { useRequireAuth } from "@/components/layout/app-shell";
import { LoadError } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { api, tokens, WS_ORIGIN } from "@/lib/api";
import type { LiveSession, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { HOME } from "@/providers/auth";

type Peer = { id: string; name: string; stream: MediaStream | null };
type Chat = { id: number; name: string; text: string; mine: boolean };
type Signal = { type: string; sender_peer_id?: string; peer_id?: string; name?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; text?: string };

const ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

function Tile({ stream, name, muted, mirrored, avatar }: { stream: MediaStream | null; name: string; muted?: boolean; mirrored?: boolean; avatar?: string | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  const hasVideo = !!stream?.getVideoTracks().some((t) => t.enabled);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <div className="relative aspect-video overflow-hidden rounded-[20px] bg-pine-900 ring-1 ring-ink/10">
      <video ref={ref} autoPlay playsInline muted={muted} className={cn("h-full w-full object-cover", mirrored && "-scale-x-100", !hasVideo && "opacity-0")} />
      {!hasVideo && <div className="absolute inset-0 grid place-items-center"><Avatar url={avatar} name={name} size={84} /></div>}
      <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-ink/70 px-2.5 py-1 text-xs font-semibold text-white">{name}</span>
    </div>
  );
}

function Room({ session, user }: { session: LiveSession; user: User }) {
  const router = useRouter();
  const myName = `${user.first_name} ${user.last_name}`;
  const isHost = session.host_educator_id === user.id;
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [chat, setChat] = useState<Chat[]>([]);
  const [text, setText] = useState("");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const ws = useRef<WebSocket | null>(null);
  const conns = useRef(new Map<string, RTCPeerConnection>());
  const localRef = useRef<MediaStream | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  const send = useCallback((msg: Record<string, unknown>) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg));
  }, []);

  const upsert = useCallback((id: string, patch: Partial<Peer>) => {
    setPeers((list) => (list.some((p) => p.id === id) ? list.map((p) => (p.id === id ? { ...p, ...patch } : p)) : [...list, { id, name: "Participant", stream: null, ...patch }]));
  }, []);

  useEffect(() => {
    let closed = false;
    const connections = conns.current;

    const connect = (peerId: string) => {
      const existing = connections.get(peerId);
      if (existing) return existing;
      const pc = new RTCPeerConnection(ICE);
      localRef.current?.getTracks().forEach((t) => pc.addTrack(t, localRef.current!));
      pc.onicecandidate = (e) => e.candidate && send({ type: "ice", target_peer_id: peerId, candidate: e.candidate.toJSON() });
      pc.ontrack = (e) => upsert(peerId, { stream: e.streams[0] });
      connections.set(peerId, pc);
      return pc;
    };

    const drop = (peerId: string) => {
      connections.get(peerId)?.close();
      connections.delete(peerId);
      setPeers((list) => list.filter((p) => p.id !== peerId));
    };

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 960 } }, audio: true });
        if (closed) return stream.getTracks().forEach((t) => t.stop());
        localRef.current = stream;
        setLocal(stream);
      } catch {
        // No camera or mic: join as a viewer who can still watch and chat
        setMic(false);
        setCam(false);
        toast.info("Joined without camera or microphone.");
      }
      if (closed) return;

      const socket = new WebSocket(`${WS_ORIGIN}/api/v1/live/ws/${session.room_id}?peer_id=${user.id}-${Date.now().toString(36)}&token=${tokens.access ?? ""}`);
      ws.current = socket;
      socket.onmessage = async (event) => {
        const msg: Signal = JSON.parse(event.data);
        const from = msg.sender_peer_id ?? msg.peer_id;
        if (!from) return;
        try {
          if (msg.type === "peer_joined") {
            // The peer already in the room makes the offer to the newcomer
            const pc = connect(from);
            upsert(from, {});
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            send({ type: "offer", target_peer_id: from, sdp: offer, name: myName });
          } else if (msg.type === "offer" && msg.sdp) {
            const pc = connect(from);
            upsert(from, { name: msg.name ?? "Participant" });
            await pc.setRemoteDescription(msg.sdp);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send({ type: "answer", target_peer_id: from, sdp: answer, name: myName });
          } else if (msg.type === "answer" && msg.sdp) {
            upsert(from, { name: msg.name ?? "Participant" });
            await connections.get(from)?.setRemoteDescription(msg.sdp);
          } else if (msg.type === "ice" && msg.candidate) {
            await connections.get(from)?.addIceCandidate(msg.candidate);
          } else if (msg.type === "peer_left") {
            drop(from);
          } else if (msg.type === "chat" && msg.text) {
            setChat((c) => [...c, { id: ++seq.current, name: msg.name ?? "Participant", text: msg.text!, mine: false }]);
          } else if (msg.type === "ended") {
            toast.info("The educator ended this class.");
            router.replace(HOME[user.role]);
          }
        } catch {
          // A failed negotiation with one peer must not take down the room
        }
      };
      socket.onclose = () => !closed && toast.error("Disconnected from the class. Rejoin from the live classes page.");
    })();

    return () => {
      closed = true;
      ws.current?.close();
      connections.forEach((pc) => pc.close());
      connections.clear();
      localRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [session.room_id, user.id, user.role, myName, router, send, upsert]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat]);

  const toggle = (kind: "audio" | "video") => {
    const tracks = kind === "audio" ? local?.getAudioTracks() : local?.getVideoTracks();
    if (!tracks?.length) return void toast.error(kind === "audio" ? "No microphone available." : "No camera available.");
    const next = !tracks[0].enabled;
    tracks.forEach((t) => (t.enabled = next));
    if (kind === "audio") setMic(next); else setCam(next);
    setLocal(local ? new MediaStream(local.getTracks()) : null);
  };

  const leave = () => router.replace(user.role === "educator" ? "/teach/live" : "/learn/live");
  const endClass = async () => {
    if (!window.confirm("End this class for everyone?")) return;
    send({ type: "ended" });
    await api.patch(`/live/sessions/${session.room_id}/end`).catch(() => {});
    leave();
  };

  const count = peers.length + 1;
  return (
    <div className="flex h-dvh flex-col bg-bg">
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-line bg-surface px-4 sm:px-6">
        <Mark className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-semibold leading-tight">{session.title}</p>
          <p className="truncate text-xs text-ink-3">{session.course_title ?? "Open room"} · hosted by {session.host_name}</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-sm font-semibold"><Users className="h-4 w-4 text-ink-3" /> {count}</span>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[1fr_340px]">
        <div className="flex min-h-0 flex-col">
          <div className={cn("grid flex-1 content-center gap-3 overflow-y-auto", count === 1 ? "grid-cols-1" : count <= 4 ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3")}>
            <Tile stream={local} name={`${myName} (you)`} muted mirrored avatar={user.avatar_url} />
            {peers.map((p) => <Tile key={p.id} stream={p.stream} name={p.name} />)}
          </div>
          <div className="mt-4 flex items-center justify-center gap-2">
            <Button variant={mic ? "outline" : "danger"} size="icon" className="h-12 w-12 rounded-full" aria-label={mic ? "Mute microphone" : "Unmute microphone"} onClick={() => toggle("audio")}>{mic ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}</Button>
            <Button variant={cam ? "outline" : "danger"} size="icon" className="h-12 w-12 rounded-full" aria-label={cam ? "Turn camera off" : "Turn camera on"} onClick={() => toggle("video")}>{cam ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}</Button>
            <Button variant="ink" className="rounded-full" onClick={leave} icon={<PhoneOff className="h-4 w-4" />}>Leave</Button>
            {isHost && <Button variant="danger" className="rounded-full" onClick={endClass} icon={<Square className="h-4 w-4" />}>End class</Button>}
          </div>
        </div>

        <aside className="flex min-h-[260px] flex-col rounded-[22px] border border-line bg-surface shadow-[var(--shadow-soft)] lg:min-h-0">
          <p className="border-b border-line px-4 py-3 font-display text-lg font-semibold">Class chat</p>
          <div className="flex-1 space-y-2.5 overflow-y-auto p-4" aria-live="polite">
            {chat.length === 0 && <p className="pt-8 text-center text-sm text-ink-3">Ask a question or say hello.</p>}
            {chat.map((m) => (
              <div key={m.id} className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm", m.mine ? "ml-auto bg-pine-600 text-white" : "bg-surface-2 text-ink")}>
                {!m.mine && <p className="text-[11px] font-bold text-pine-700">{m.name}</p>}
                <p className="[overflow-wrap:anywhere]">{m.text}</p>
              </div>
            ))}
            <div ref={chatEnd} />
          </div>
          <form
            className="flex gap-2 border-t border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              const value = text.trim();
              if (!value) return;
              send({ type: "chat", text: value, name: myName });
              setChat((c) => [...c, { id: ++seq.current, name: myName, text: value, mine: true }]);
              setText("");
            }}
          >
            <Input placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} aria-label="Message" maxLength={500} />
            <Button type="submit" size="icon" className="h-11 w-11" aria-label="Send message" disabled={!text.trim()}><Send className="h-4 w-4" /></Button>
          </form>
        </aside>
      </div>
    </div>
  );
}

export default function LiveRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user, ready } = useRequireAuth();
  const session = useQuery({ queryKey: ["live-session", roomId], queryFn: () => api.get<LiveSession>(`/live/sessions/${roomId}`), enabled: ready, staleTime: Infinity });

  if (session.error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20">
        <LoadError error={session.error} retry={session.refetch} />
      </div>
    );
  }
  if (!ready || !user || !session.data) return <PageLoading label="Joining the class" />;
  if (!session.data.is_active) {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight">This class has ended.</h1>
          <Button href={HOME[user.role]} className="mt-6">Back to your dashboard</Button>
        </div>
      </div>
    );
  }
  return <Room session={session.data} user={user} />;
}
