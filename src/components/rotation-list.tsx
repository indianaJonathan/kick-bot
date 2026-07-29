import { Switch } from '@base-ui/react/switch';
import { Trash2 } from 'lucide-react';
import type { RotationItem } from '@/core/types';

type Props = {
  rotation: RotationItem[];
  onAlternarHabilitado: (emoteId: string) => void;
  onRemover: (emoteId: string) => void;
};

export function RotationList({ rotation, onAlternarHabilitado, onRemover }: Props) {
  const habilitados = rotation.filter((item) => item.enabled).length;

  return (
    <section className="flex flex-col gap-2 border-border border-t p-4">
      <h2 className="font-medium text-text-muted text-xs uppercase tracking-wide">
        Rotação {rotation.length > 0 && `· ${habilitados} de ${rotation.length} ativos`}
      </h2>

      {rotation.length === 0 ? (
        <p className="text-text-muted text-xs">
          Nenhum emote na rotação. Escolha abaixo — a lista rotaciona para contornar o filtro de
          mensagem repetida da Kick.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {rotation.map((item) => (
            <li
              key={item.emote.id}
              className="flex items-center gap-2 rounded-md bg-surface-raised px-2 py-1.5"
            >
              <img
                src={item.emote.imageUrl}
                alt={item.emote.name}
                loading="lazy"
                className="size-6 shrink-0"
              />
              <span className="min-w-0 flex-1 truncate text-sm">{item.emote.name}</span>
              <Switch.Root
                checked={item.enabled}
                onCheckedChange={() => onAlternarHabilitado(item.emote.id)}
                aria-label={`${item.enabled ? 'Desativar' : 'Ativar'} ${item.emote.name}`}
                className="h-5 w-9 shrink-0 rounded-full bg-border p-0.5 transition-colors data-[checked]:bg-accent"
              >
                <Switch.Thumb className="block size-4 rounded-full bg-text transition-transform data-[checked]:translate-x-4" />
              </Switch.Root>
              <button
                type="button"
                onClick={() => onRemover(item.emote.id)}
                aria-label={`Remover ${item.emote.name}`}
                className="shrink-0 text-text-muted hover:text-text"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
