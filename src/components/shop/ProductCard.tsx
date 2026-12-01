'use client';
import type { MouseEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { useCart } from '@/context/cart-context';
import type { Product } from '@/lib/types';
import { formatRand } from '@/lib/utils';
import { formatCourseDatesShort, isCourse, productPageUrl } from '@/lib/courses';
import { getDiscountPercent, getSalePrice } from '@/lib/pricing';

// First plain-text paragraph — skip bullet lines.
function getTeaser(description: string): string {
  if (!description) return '';
  const firstPlain = description
    .split('\n')
    .find((l) => {
      const t = l.trim();
      return t.length > 0 && !t.startsWith('•') && !t.startsWith('-') && !t.startsWith('*');
    });
  return firstPlain || description.split('\n')[0];
}

export default function ProductCard({ product }: { product: Product }) {
  const { addToCart } = useCart();
  const isOutOfStock = (product.stock ?? 0) <= 0;
  const url = productPageUrl(product);
  const img = product.images?.[0];
  const teaser = getTeaser(product.description);
  const salePrice = getSalePrice(product);
  const courseDates = isCourse(product) ? formatCourseDatesShort(product.course) : '';

  // Keep Add working above the stretched card link.
  const handleAdd = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isOutOfStock) addToCart(product, 1);
  };

  return (
    <div className="group relative flex flex-col border border-line max-[520px]:flex-row max-[520px]:items-stretch bg-cream-card shadow-lifted transition-[box-shadow,border-color] duration-200 animate-wog-fade hover:border-line-strong hover:shadow-lifted-lg">
      {/* Image (whole card is clickable via the stretched title link) */}
      <div
        className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden border-b border-line max-[520px]:aspect-auto max-[520px]:w-[118px] max-[520px]:shrink-0 max-[520px]:border-b-0 max-[520px]:border-r ${img ? 'bg-white shadow-sunken' : 'bg-cream-band'}`}
      >
        {img && (
          <Image
            src={img}
            alt={product.name}
            fill
            sizes="(max-width:520px) 118px, (min-width:940px) 33vw, (min-width:640px) 50vw, 100vw"
            className={`object-contain p-5 max-[520px]:p-2.5 ${isOutOfStock ? 'opacity-60 grayscale' : ''}`}
          />
        )}
        {isOutOfStock ? (
          <span className="absolute right-3 top-3 z-[1] rounded-[2px] border border-gold-border bg-gold-bg px-2 py-[3px] font-body text-[11px] font-bold uppercase tracking-[0.08em] text-gold-text">
            {/* Seats are booked, not sold out — and the course page says "Fully booked". */}
            {isCourse(product) ? 'Fully booked' : 'Sold out'}
          </span>
        ) : isCourse(product) ? (
          /* A three-day course in Modimolle is not a download. The dates are
             the useful thing to show here anyway. */
          courseDates ? (
            <span className="absolute right-3 top-3 z-[1] rounded-[2px] border border-gold-border bg-gold-bg px-2 py-[3px] font-body text-[11px] font-bold uppercase tracking-[0.08em] text-gold-text">
              {courseDates}
            </span>
          ) : null
        ) : product.isDigital ? (
          <span className="absolute right-3 top-3 z-[1] rounded-[2px] border border-gold-border bg-gold-bg px-2 py-[3px] font-body text-[11px] font-bold uppercase tracking-[0.08em] text-gold-text">
            Digital
          </span>
        ) : null}
        {salePrice !== null && (
          <span className="absolute left-3 top-3 z-[1] rounded-[2px] border border-sale-border bg-sale-bg px-2 py-[3px] font-body text-[11px] font-bold uppercase tracking-[0.08em] text-sale">
            {getDiscountPercent(product)}% off
          </span>
        )}
      </div>

      {/* Body */}
      <div className="flex min-w-0 flex-grow flex-col p-5 max-[520px]:p-3.5">
        <span className="mb-2 font-body text-[11px] font-semibold uppercase tracking-[0.14em] text-body-faint">
          {product.category}
        </span>
        <h3 className="mb-2 font-headline text-[20px] font-semibold leading-tight text-ink max-[520px]:mb-1.5 max-[520px]:text-[16px]">
          <Link
            href={url}
            prefetch={false}
            className="text-ink no-underline transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-forest"
          >
            {product.name}
          </Link>
        </h3>
        {teaser && (
          <p className="mb-5 line-clamp-3 text-[13px] leading-[1.55] text-body-soft max-[520px]:hidden">{teaser}</p>
        )}
        {/* mt-auto, not flex-grow on the teaser: a stretched line-clamp box shows a cut-off 4th line. */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-t border-cream-line pt-4 max-[520px]:pt-2.5">
          {/* shrink-0 + nowrap: the price keeps its full width and never breaks,
              so when space runs out the button wraps rather than the price
              disappearing behind it. */}
          <div className="flex shrink-0 flex-col">
            {salePrice !== null ? (
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="sr-only">Sale price</span>
                <span className="whitespace-nowrap font-body text-[20px] font-bold leading-none text-sale">{formatRand(salePrice)}</span>
                <span className="sr-only">, regular price</span>
                <s className="font-body text-[13px] font-medium leading-none text-body-faint">{formatRand(product.price)}</s>
              </span>
            ) : (
              <span className="whitespace-nowrap font-body text-[20px] font-bold leading-none text-ink">{formatRand(product.price)}</span>
            )}
            {product.price > 0 && (
              <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-body-faint">Incl. VAT</span>
            )}
          </div>
          <button
            type="button"
            onClick={handleAdd}
            disabled={isOutOfStock}
            className="relative z-[1] inline-flex min-h-[44px] items-center gap-1.5 rounded-[3px] bg-forest px-4 py-2.5 font-body text-[13px] font-semibold text-ondark-bright transition-colors hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ShoppingCart className="h-[15px] w-[15px]" strokeWidth={1.8} />
            {isOutOfStock ? (isCourse(product) ? 'Full' : 'Sold out') : 'Add'}
          </button>
        </div>
      </div>
    </div>
  );
}
