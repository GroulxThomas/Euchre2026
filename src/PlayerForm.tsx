import { useState } from 'react';
import { Camera, Check, Shuffle } from 'lucide-react';
import type { Avatar } from './engine';
import { AvatarView, PRESETS } from './avatars';
import { CameraModal, PhotoFileButton, liveCameraAvailable } from './camera';
import { sfx } from './sound';

export function AvatarPicker({ value, onChange, onError }: { value: Avatar; onChange: (a: Avatar) => void; onError: (m: string) => void }) {
  const [camera, setCamera] = useState(false);
  const live = liveCameraAvailable();
  return (
    <div className="avatar-picker">
      <div className="avatar-preview">
        <AvatarView avatar={value} size={112} className="pop-in" key={value.kind === 'photo' ? value.url.slice(-24) : value.index} />
      </div>
      <div className="avatar-actions">
        {live
          ? <button type="button" className="btn ghost" onClick={() => { sfx.click(); setCamera(true); }}><Camera size={18} /> Take photo</button>
          : <PhotoFileButton capture label="Take selfie" onPhoto={url => onChange({ kind: 'photo', url })} onError={onError} />}
        <PhotoFileButton onPhoto={url => onChange({ kind: 'photo', url })} onError={onError} />
        <button type="button" className="btn ghost" onClick={() => { sfx.shuffle(); onChange({ kind: 'preset', index: Math.floor(Math.random() * PRESETS.length) }); }}>
          <Shuffle size={18} /> Surprise me
        </button>
      </div>
      <div className="preset-grid" role="radiogroup" aria-label="Characters">
        {PRESETS.map((preset, index) => {
          const selected = value.kind === 'preset' && value.index === index;
          return (
            <button key={preset.name} type="button" role="radio" aria-checked={selected} title={preset.name}
              className={`preset ${selected ? 'selected' : ''}`}
              onClick={() => { sfx.pop(); onChange({ kind: 'preset', index }); }}>
              <AvatarView avatar={{ kind: 'preset', index }} size={44} />
              {selected && <Check className="preset-check" size={14} />}
            </button>
          );
        })}
      </div>
      {camera && <CameraModal onClose={() => setCamera(false)} onCapture={url => { onChange({ kind: 'photo', url }); setCamera(false); }} />}
    </div>
  );
}

export function PlayerForm({ submitLabel, initial, onSubmit, onError, busy }: {
  submitLabel: string;
  initial?: { name: string; avatar: Avatar; upstairsOnly?: boolean };
  onSubmit: (name: string, avatar: Avatar, upstairsOnly: boolean) => Promise<boolean>;
  onError: (m: string) => void;
  busy?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [upstairsOnly, setUpstairsOnly] = useState(initial?.upstairsOnly ?? false);
  const [avatar, setAvatar] = useState<Avatar>(initial?.avatar ?? { kind: 'preset', index: Math.floor(Math.random() * PRESETS.length) });
  return (
    <form className="player-form" onSubmit={async e => {
      e.preventDefault();
      if (!name.trim()) { sfx.error(); onError('Enter a name first.'); return; }
      if (await onSubmit(name, avatar, upstairsOnly) && !initial) {
        setName('');
        setUpstairsOnly(false);
        setAvatar({ kind: 'preset', index: Math.floor(Math.random() * PRESETS.length) });
      }
    }}>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={24} placeholder="e.g. Belinda" autoComplete="off" enterKeyHint="done" />
      </label>
      <label className="seating-preference">
        <input type="checkbox" checked={upstairsOnly} onChange={e => setUpstairsOnly(e.target.checked)} />
        <span><strong>Upstairs tables only</strong><small>I'll only be assigned to tables 4–6 upstairs.</small></span>
      </label>
      <AvatarPicker value={avatar} onChange={setAvatar} onError={onError} />
      <button className="btn primary big wide" disabled={busy}>{submitLabel}</button>
    </form>
  );
}
