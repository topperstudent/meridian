import { useState } from 'react';
import { Film } from 'lucide-react';

interface EventPosterProps {
  src: string;
  alt: string;
  aspectClass: string;
  priority?: boolean;
  width: number;
  height: number;
}

export default function EventPoster({
  src,
  alt,
  aspectClass,
  priority = false,
  width,
  height,
}: EventPosterProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${aspectClass} w-full bg-gradient-to-br from-slate-900 via-slate-800 to-rose-950 flex items-center justify-center`}
      >
        <Film className="h-10 w-10 text-slate-300" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${aspectClass} w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]`}
    />
  );
}
