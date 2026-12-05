import { useMemo } from 'react';
import { DEFAULT_SALVAGE_PALETTE } from '../../paint/palette';
import { composeSalvagerSvg } from '../../paint/salvagerSvg';
import { composeUnitSpecSvg } from '../../paint/unitComposer';
import type { EncyclopediaSpriteRef } from './encyclopediaModel';

function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface EncyclopediaSpriteProps {
  sprite: EncyclopediaSpriteRef;
  alt: string;
  className?: string;
}

export function EncyclopediaSprite({
  sprite,
  alt,
  className = 'w-14 h-14',
}: EncyclopediaSpriteProps) {
  const src = useMemo(() => {
    const svg =
      sprite.kind === 'salvager-loadout'
        ? composeSalvagerSvg(sprite.loadoutId, DEFAULT_SALVAGE_PALETTE, sprite.armorId)
        : composeUnitSpecSvg(sprite.spec, sprite.isSalvage ? DEFAULT_SALVAGE_PALETTE : null);
    return toSvgDataUri(svg);
  }, [sprite]);

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      className={`${className} object-contain select-none pointer-events-none`}
    />
  );
}
