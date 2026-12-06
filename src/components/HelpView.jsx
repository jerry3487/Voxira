import React, { useMemo, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  LifeBuoy,
  MessagesSquare,
  Mic2,
  Music2,
  Palette,
  PhoneCall,
  Search,
  Subtitles,
  Wrench,
} from 'lucide-react';
import { PageHeader } from './ui.jsx';

const FEATURES = [
  {
    tab: 'workspace',
    icon: AudioLines,
    title: 'Text to Speech',
    text: 'Type or import a script (TXT, MD, PDF), pick a voice and generate. Turn on Reasoning to let VOXIRA choose the delivery, add emotion tags, and switch on Captions for subtitles.',
  },
  {
    tab: 'dialogue',
    icon: MessagesSquare,
    title: 'Dialogue Studio',
    text: 'Give each speaker a voice and write the conversation line by line — or paste a “Name: line” script, or let AI write it. Great for podcasts, interviews and scenes.',
  },
  {
    tab: 'singing',
    icon: Music2,
    title: 'Singing Studio',
    text: 'Any voice sings your lyrics in a style you choose. Get lyrics from a song file or write them with AI, then mix the vocal over an instrumental in your browser.',
  },
  {
    tab: 'transcribe',
    icon: Subtitles,
    title: 'Speech to Text',
    text: 'Upload or record audio (or video) and get the transcript, word timings, subtitles and a voice profile of the speaker. Send the text straight back into a studio.',
  },
  {
    tab: 'voice-chat',
    icon: PhoneCall,
    title: 'Live Voice Chat',
    text: 'Have a real-time spoken conversation with an AI. Choose its voice, brain and persona. You can interrupt it at any time — headphones work best.',
  },
  {
    tab: 'voice-cloning',
    icon: Mic2,
    title: 'Voice Cloning',
    text: 'Clone a voice from a 10–30 second recording (only with the speaker’s permission). Your clones appear with a ★ in every voice list.',
  },
  {
    tab: 'voice-design',
    icon: Palette,
    title: 'Voice Design',
    text: 'Describe a voice in words — age, accent, tone, pace — listen to up to three variations and save your favourite. No recording needed.',
  },
];

const TAGS = [
  ['[say warmly]  [whisper]  [shouting]', 'Change how the following text is spoken. Lasts until the next tag or [reset]. Write your own: [speak as if barely holding back tears].'],
  ['[laugh]  [sigh]  [breathe]  [gasp]  [clear throat]', 'Insert a human sound at that exact spot.'],
  ['[sing joyfully]', 'Sing the following text (also used by the Singing Studio).'],
  ['<break time="1s" />', 'A pause of up to 10 seconds (max 20 per part).'],
  ['<verbatim>AB12-9</verbatim>', 'Spell codes and IDs out letter by letter.'],
  ['<lang lang="es-ES">hola</lang>', 'Speak just this part in another language.'],
  ['NOT  /kriːt/', 'CAPITALS stress a word; IPA between slashes fixes a pronunciation.'],
];

const FAQS = [
  {
    q: 'What is the difference between VOXIRA Studio and VOXIRA Flash?',
    a: 'VOXIRA Studio gives the best quality and supports Reasoning, delivery modes and style tags like [whisper]. VOXIRA Flash is faster and cheaper; it still understands sound tags like [laugh] but ignores style tags.',
  },
  {
    q: 'What does “Reasoning” do?',
    a: 'Before speaking, VOXIRA reads your text and writes its own direction for how to deliver it — for example “breathless and relieved”. You can see the direction it chose under the player and paste it into your script to keep it. Your own tags always win.',
  },
  {
    q: 'What are Stable, Balanced and Creative?',
    a: 'Delivery modes. Stable is the most predictable reading, Creative has the widest emotional range, and Balanced is in between. Try Creative for stories and Stable for announcements or exact wording.',
  },
  {
    q: 'Which languages are supported?',
    a: 'Speech generation covers 470+ languages and locales — any voice can speak any of them (choose the language in the Language menu). Transcription supports 30 languages, including English and Hindi; Tamil and most other Indian languages are not recognised by transcription yet.',
  },
  {
    q: 'Can the Singing Studio sing to the tune of an existing song?',
    a: 'No. The AI makes up its own melody and tempo. Use the mixer’s offset and volume sliders to line the vocal up with your instrumental, and generate a few takes — each one is different.',
  },
  {
    q: 'How long can my script be?',
    a: 'Up to 50,000 characters for Text to Speech and 20,000 for a dialogue. Very long scripts, especially with Reasoning on, can hit the 60-second processing limit — split them into parts if that happens.',
  },
  {
    q: 'Why is there a 4 MB limit on uploads?',
    a: 'Documents, voice samples and audio for transcription are sent through the server, which accepts up to about 4.5 MB per request. That is roughly 4 minutes of MP3 or 2 minutes of recorded WAV.',
  },
  {
    q: 'How many voices can I clone or design?',
    a: 'Cloned and designed voices share your plan’s custom-voice slots. Delete voices you no longer need from the Voice Cloning page to free a slot.',
  },
  {
    q: 'How do I get subtitles?',
    a: 'Turn on Captions before generating. The player then highlights each word as it plays, and you can download .srt or .vtt files from the Text to Speech page or the Audio Library.',
  },
  {
    q: 'Is my audio private?',
    a: 'Yes. Your generations, clones and history are tied to your account and only you can play or download them.',
  },
];

const TROUBLESHOOTING = [
  ['“No voices” or “VOXIRA AI not configured”', 'The AI engine key is missing on the server. Ask the site owner to add it, then reload. Settings → VOXIRA AI Engine shows the connection status and a re-check button.'],
  ['Microphone does not work', 'Allow microphone access for this site in your browser’s address bar, then try again. Recording needs a secure (https) connection.'],
  ['Generation fails or times out', 'Shorten the script, turn Reasoning off, or switch to VOXIRA Flash. If you see a “busy” message, wait a minute and retry.'],
  ['A tag was read aloud', 'Check the spelling and use square brackets, e.g. [laugh]. Style tags need VOXIRA Studio — Flash ignores them.'],
  ['Live Voice Chat hears itself', 'Use headphones, or lower your speaker volume, so the AI does not pick up its own voice.'],
  ['Audio will not play', 'Refresh the page to renew your session, then press play again.'],
];

function Accordion({ title, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderBottom: '1px solid var(--color-border)' }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 py-3 text-left">
        <span className="text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
          {title}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform" style={{ transform: open ? 'rotate(180deg)' : '', color: 'var(--color-text-muted)' }} aria-hidden="true" />
      </button>
      {open && (
        <p className="pb-3 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          {children}
        </p>
      )}
    </div>
  );
}

export default function HelpView({ onNavigate }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const faqs = useMemo(() => (term ? FAQS.filter((f) => `${f.q} ${f.a}`.toLowerCase().includes(term)) : FAQS), [term]);
  const fixes = useMemo(() => (term ? TROUBLESHOOTING.filter(([q, a]) => `${q} ${a}`.toLowerCase().includes(term)) : TROUBLESHOOTING), [term]);

  return (
    <div className="space-y-6 vx-animate-appear">
      <PageHeader eyebrow="Support" title="Help &" accent="Support" subtitle="Everything you need to get the most out of VOXIRA" />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search help — e.g. subtitles, singing, microphone"
          className="vx-input w-full pl-9 text-sm"
          aria-label="Search help"
        />
      </div>

      {!term && (
        <>
          <section className="vx-card p-5">
            <h2 className="mb-4 font-display text-sm font-semibold">Get started in 3 steps</h2>
            <ol className="grid gap-3 sm:grid-cols-3">
              {[
                ['1', 'Write or import', 'Type a script, import a document, or use “Write with AI”.'],
                ['2', 'Pick a voice', 'Browse the Voice Library, or clone / design your own voice.'],
                ['3', 'Generate & share', 'Generate, play with live captions, and download MP3, WAV or subtitles.'],
              ].map(([n, t, d]) => (
                <li key={n} className="rounded-xl p-4" style={{ background: 'var(--color-surface-2)' }}>
                  <div className="vx-gradient-text font-display text-2xl font-bold">{n}</div>
                  <div className="mt-1 text-sm font-semibold">{t}</div>
                  <div className="mt-1 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    {d}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2 className="mb-3 font-display text-sm font-semibold">What each studio does</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {FEATURES.map(({ tab, icon: Icon, title, text }) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onNavigate(tab)}
                  className="vx-card p-4 text-left transition-transform hover:-translate-y-0.5"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: 'var(--color-accent-glow)', color: 'var(--color-accent)' }}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-sm font-semibold">{title}</span>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    {text}
                  </p>
                  <span className="mt-2 inline-block text-xs font-medium" style={{ color: 'var(--color-accent)' }}>
                    Open →
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="vx-card p-5">
            <h2 className="mb-3 font-display text-sm font-semibold">Voice direction cheat sheet</h2>
            <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
              {TAGS.map(([tag, desc]) => (
                <div key={tag} className="grid gap-1 py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
                  <code className="text-xs" style={{ color: 'var(--color-accent)' }}>
                    {tag}
                  </code>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    {desc}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="vx-card p-5">
          <h2 className="mb-1 flex items-center gap-2 font-display text-sm font-semibold">
            <LifeBuoy className="h-4 w-4" aria-hidden="true" /> Frequently asked questions
          </h2>
          {faqs.length ? faqs.map((f) => <Accordion key={f.q} title={f.q}>{f.a}</Accordion>) : <p className="py-3 text-sm" style={{ color: 'var(--color-text-muted)' }}>No questions match your search.</p>}
        </section>
        <section className="vx-card p-5">
          <h2 className="mb-1 flex items-center gap-2 font-display text-sm font-semibold">
            <Wrench className="h-4 w-4" aria-hidden="true" /> Troubleshooting
          </h2>
          {fixes.length ? fixes.map(([q, a]) => <Accordion key={q} title={q}>{a}</Accordion>) : <p className="py-3 text-sm" style={{ color: 'var(--color-text-muted)' }}>No fixes match your search.</p>}
          <button type="button" onClick={() => onNavigate('settings')} className="vx-btn-secondary mt-4 text-xs">
            Check the AI engine connection in Settings
          </button>
        </section>
      </div>
    </div>
  );
}
