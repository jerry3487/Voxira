import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, PhoneCall, PhoneOff, Radio } from 'lucide-react';
import { createRealtimeSession } from '../lib/api.js';
import { ErrorBanner, Field, LlmControls, PageHeader, Segmented, VoiceSelect } from './ui.jsx';

const PERSONAS = [
  ['Friendly assistant', 'You are a friendly, upbeat voice assistant. Keep replies short and conversational — one to three sentences.'],
  ['Language tutor', 'You are a patient language tutor. Speak simply, correct mistakes gently, and ask the learner a follow-up question each turn.'],
  ['Interview coach', 'You are a job interview coach. Ask one interview question at a time, then give brief, specific feedback on the answer.'],
  ['Storyteller', 'You are a playful storyteller. Build an interactive story with the listener, describing scenes vividly and asking what happens next.'],
];

const EAGERNESS = [
  { value: 'low', label: 'Patient', title: 'Waits longer before replying' },
  { value: 'medium', label: 'Balanced' },
  { value: 'high', label: 'Snappy', title: 'Replies as soon as you pause' },
];

export default function VoiceChatView({ voices, llmModels = [], llmOptions, onChangeLlmOptions }) {
  const [voiceId, setVoiceId] = useState(voices[0]?.id || '');
  const [ttsModel, setTtsModel] = useState('inworld-tts-2');
  const [instructions, setInstructions] = useState(PERSONAS[0][1]);
  const [eagerness, setEagerness] = useState('medium');
  const [status, setStatus] = useState('idle'); // idle | connecting | live
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState(null);
  const [messages, setMessages] = useState([]);
  const pcRef = useRef(null);
  const dcRef = useRef(null);
  const streamRef = useRef(null);
  const audioRef = useRef(null);
  const logRef = useRef(null);

  useEffect(() => {
    if (!voiceId && voices[0]) setVoiceId(voices[0].id);
  }, [voices, voiceId]);
  useEffect(() => () => stop(), []); // hang up when leaving the page
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const upsert = (id, role, delta, replace = false) =>
    setMessages((ms) => {
      const i = ms.findIndex((m) => m.id === id);
      if (i < 0) return [...ms, { id, role, text: delta }];
      const next = [...ms];
      next[i] = { ...next[i], text: replace ? delta : next[i].text + delta };
      return next;
    });

  const sessionConfig = () => {
    const session = {
      type: 'realtime',
      instructions,
      output_modalities: ['audio', 'text'],
      audio: {
        input: {
          transcription: { model: 'inworld/inworld-stt-1' },
          turn_detection: { type: 'semantic_vad', eagerness, create_response: true, interrupt_response: true },
        },
        output: { model: ttsModel, voice: voiceId },
      },
    };
    if (llmOptions.model && llmOptions.model !== 'auto') session.model = llmOptions.model;
    // Realtime accepts NONE…HIGH; "none" keeps replies fastest.
    const effort = { none: 'NONE', minimal: 'MINIMAL', low: 'LOW', medium: 'MEDIUM', high: 'HIGH', xhigh: 'HIGH', max: 'HIGH' }[llmOptions.reasoningEffort || 'none'];
    session.text_generation_config = { reasoning: { effort } };
    return session;
  };

  const handleEvent = (msg) => {
    switch (msg.type) {
      case 'conversation.item.input_audio_transcription.delta':
        upsert(`u-${msg.item_id}`, 'user', msg.delta || '');
        break;
      case 'conversation.item.input_audio_transcription.completed':
        upsert(`u-${msg.item_id}`, 'user', msg.transcript || '', true);
        break;
      case 'response.output_audio_transcript.delta':
      case 'response.output_text.delta':
        upsert(`a-${msg.response_id || msg.item_id}`, 'assistant', msg.delta || '');
        break;
      case 'response.output_audio_transcript.done':
        if (msg.transcript) upsert(`a-${msg.response_id || msg.item_id}`, 'assistant', msg.transcript, true);
        break;
      case 'error':
        setError(msg.error?.message || 'The voice session reported an error.');
        break;
      default:
        break;
    }
  };

  const start = async () => {
    setError(null);
    setStatus('connecting');
    setMessages([]);
    try {
      const cfg = await createRealtimeSession();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      streamRef.current = stream;
      const pc = new RTCPeerConnection({ iceServers: cfg.ice_servers });
      pcRef.current = pc;
      stream.getAudioTracks().forEach((t) => pc.addTrack(t, stream));
      pc.ontrack = (e) => {
        if (audioRef.current) audioRef.current.srcObject = new MediaStream([e.track]);
      };
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState) && pcRef.current === pc) {
          if (pc.connectionState === 'failed') setError('The voice connection dropped. Start a new conversation.');
          stop();
        }
      };
      const dc = pc.createDataChannel('oai-events', { ordered: true });
      dcRef.current = dc;
      dc.onopen = () => {
        setStatus('live');
        dc.send(JSON.stringify({ type: 'session.update', session: sessionConfig() }));
        dc.send(
          JSON.stringify({
            type: 'conversation.item.create',
            item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Greet me in one short sentence and ask how you can help.' }] },
          }),
        );
        dc.send(JSON.stringify({ type: 'response.create' }));
      };
      dc.onmessage = (e) => {
        try {
          handleEvent(JSON.parse(e.data));
        } catch {
          /* ignore non-JSON frames */
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await new Promise((resolve) => {
        if (pc.iceGatheringState === 'complete') return resolve();
        let t;
        const done = () => {
          clearTimeout(t);
          resolve();
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            clearTimeout(t);
            t = setTimeout(done, 500);
          }
        };
        pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && done();
        setTimeout(done, 3000);
      });
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/sdp', Authorization: `Bearer ${cfg.token}` },
        body: pc.localDescription.sdp,
      });
      if (!res.ok) throw new Error(`The voice call was refused (${res.status}). Please try again.`);
      await pc.setRemoteDescription({ type: 'answer', sdp: await res.text() });
    } catch (err) {
      setError(err?.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser and try again.' : err?.message || 'Could not start the conversation.');
      stop();
    }
  };

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    try {
      dcRef.current?.close();
      pcRef.current?.close();
    } catch {
      /* already closed */
    }
    streamRef.current = null;
    dcRef.current = null;
    pcRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
    setMuted(false);
    setStatus('idle');
  }

  const toggleMute = () => {
    const next = !muted;
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
  };

  // Apply voice / persona changes mid-call.
  const applyChanges = () => {
    if (dcRef.current?.readyState === 'open') dcRef.current.send(JSON.stringify({ type: 'session.update', session: sessionConfig() }));
  };

  const live = status === 'live';

  return (
    <div className="space-y-6 vx-animate-appear">
      <PageHeader
        title="Live Voice"
        accent="Chat"
        subtitle="Talk to an AI in real time — speech recognition, the AI brain and VOXIRA voices in one low-latency call"
        right={
          live ? (
            <span className="vx-badge vx-badge-lime">
              <Radio className="mr-1 h-3 w-3" aria-hidden="true" /> Live
            </span>
          ) : null
        }
      />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <audio ref={audioRef} autoPlay />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="vx-card p-5 space-y-4 xl:col-span-2">
          <Field label="Voice">
            <VoiceSelect voices={voices} value={voiceId} onChange={setVoiceId} />
          </Field>
          <Field label="Speech model">
            <Segmented
              value={ttsModel}
              onChange={setTtsModel}
              options={[
                { value: 'inworld-tts-2', label: 'VOXIRA Studio' },
                { value: 'inworld-tts-2-flash', label: 'VOXIRA Flash' },
              ]}
              ariaLabel="Speech model"
            />
          </Field>
          <Field label="Brain (LLM)">
            <LlmControls
              models={llmModels}
              model={llmOptions.model}
              onChangeModel={(model) => onChangeLlmOptions({ ...llmOptions, model })}
              effort={llmOptions.reasoningEffort}
              onChangeEffort={(reasoningEffort) => onChangeLlmOptions({ ...llmOptions, reasoningEffort })}
            />
          </Field>
          <Field label="Persona">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {PERSONAS.map(([label, text]) => (
                <button key={label} type="button" onClick={() => setInstructions(text)} className="vx-btn-ghost text-[11px]" style={{ padding: '0.2rem 0.5rem' }}>
                  {label}
                </button>
              ))}
            </div>
            <textarea value={instructions} onChange={(e) => setInstructions(e.target.value.slice(0, 2000))} rows={4} className="vx-textarea text-sm" />
          </Field>
          <Field label="Turn taking">
            <Segmented value={eagerness} onChange={setEagerness} options={EAGERNESS} ariaLabel="Turn-taking eagerness" />
          </Field>
          {live && (
            <button type="button" onClick={applyChanges} className="vx-btn-secondary w-full justify-center text-xs">
              Apply changes to this call
            </button>
          )}
        </div>

        <div className="space-y-5 xl:col-span-3">
          <div className="vx-card flex flex-col items-center gap-4 p-6">
            <div
              className={`flex h-24 w-24 items-center justify-center rounded-full ${live ? 'vx-ai-pulse' : ''}`}
              style={{ background: live ? 'var(--color-accent-glow)' : 'var(--color-surface-2)', border: '2px solid var(--color-border)' }}
            >
              {status === 'connecting' ? (
                <Loader2 className="h-10 w-10 animate-spin" style={{ color: 'var(--color-accent)' }} aria-hidden="true" />
              ) : (
                <Mic className="h-10 w-10" style={{ color: live ? 'var(--color-accent)' : 'var(--color-text-muted)' }} aria-hidden="true" />
              )}
            </div>
            <div className="flex gap-2">
              {status === 'idle' ? (
                <button type="button" onClick={start} disabled={!voiceId} className="vx-btn-primary">
                  <PhoneCall className="h-4 w-4" aria-hidden="true" /> Start conversation
                </button>
              ) : (
                <>
                  <button type="button" onClick={toggleMute} disabled={!live} className="vx-btn-secondary">
                    {muted ? <MicOff className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                  <button type="button" onClick={stop} className="vx-btn-secondary" style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}>
                    <PhoneOff className="h-4 w-4" aria-hidden="true" /> Hang up
                  </button>
                </>
              )}
            </div>
            <p className="text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {status === 'idle' && 'Use headphones for the best experience. You can interrupt the AI at any time.'}
              {status === 'connecting' && 'Connecting…'}
              {live && (muted ? 'Microphone muted.' : 'Listening — just start talking.')}
            </p>
          </div>

          <div className="vx-card p-5">
            <h2 className="mb-3 font-display text-sm font-semibold">Transcript</h2>
            <div ref={logRef} className="max-h-96 space-y-2 overflow-y-auto">
              {messages.length === 0 && (
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  The conversation will appear here as you talk.
                </p>
              )}
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className="max-w-[85%] rounded-2xl px-3 py-2 text-sm"
                    style={
                      m.role === 'user'
                        ? { background: 'var(--color-accent-glow)', color: 'var(--color-text-primary)' }
                        : { background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)' }
                    }
                  >
                    {m.text || '…'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
