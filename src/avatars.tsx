import type { Avatar } from './engine';

export const PRESETS: { emoji: string; from: string; to: string; name: string }[] = [
  { emoji: '🦊', from: '#ff7a18', to: '#af002d', name: 'Fox' },
  { emoji: '🐻', from: '#8e5b3a', to: '#3b1f0e', name: 'Bear' },
  { emoji: '🦉', from: '#7f53ac', to: '#1f1147', name: 'Owl' },
  { emoji: '🐯', from: '#ffb347', to: '#d35400', name: 'Tiger' },
  { emoji: '🐸', from: '#56ab2f', to: '#0b3d0b', name: 'Frog' },
  { emoji: '🐙', from: '#ff5f9e', to: '#6a0572', name: 'Octopus' },
  { emoji: '🦄', from: '#f8a5ff', to: '#5b3cc4', name: 'Unicorn' },
  { emoji: '🐲', from: '#16d9a0', to: '#065a4a', name: 'Dragon' },
  { emoji: '🤠', from: '#f6d365', to: '#a1662f', name: 'Cowpoke' },
  { emoji: '👽', from: '#a8ff78', to: '#078a6b', name: 'Alien' },
  { emoji: '🤖', from: '#74ebd5', to: '#2b5876', name: 'Robot' },
  { emoji: '🦈', from: '#4facfe', to: '#0c2a6b', name: 'Shark' },
];

export function AvatarView({ avatar, size = 56, name, className = '' }: { avatar: Avatar; size?: number; name?: string; className?: string }) {
  if (avatar.kind === 'photo') {
    return <img className={`avatar ${className}`} src={avatar.url} alt={name ?? ''} width={size} height={size} style={{ width: size, height: size }} />;
  }
  const preset = PRESETS[avatar.index] ?? PRESETS[0];
  return (
    <span className={`avatar ${className}`} role="img" aria-label={name ?? preset.name}
      style={{ width: size, height: size, fontSize: size * 0.58, background: `radial-gradient(circle at 30% 25%, ${preset.from}, ${preset.to})` }}>
      {preset.emoji}
    </span>
  );
}
