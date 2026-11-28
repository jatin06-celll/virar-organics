import { useState } from 'react';
import { Leaf } from 'lucide-react';
import { cn } from '../utils/cn.js';

export function ProductImage({ src, alt, className, width = 400, height = 400 }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex items-center justify-center bg-primary-50/70 text-primary-500',
          className
        )}
      >
        <Leaf className="h-10 w-10 opacity-70" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn('object-cover', className)}
    />
  );
}
