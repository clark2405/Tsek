import React, { useEffect, useState } from 'react';

export function useNavAnim(navKey: string): boolean {
  const [anim, setAnim] = useState(true);

  useEffect(() => {
    setAnim(true);
    const id = window.setTimeout(() => setAnim(false), 550);
    return () => window.clearTimeout(id);
  }, [navKey]);

  return anim;
}

export function Reveal({
  index = 0,
  clip = false,
  className = '',
  style,
  as: Tag = 'div',
  children,
}: {
  index?: number;
  clip?: boolean;
  className?: string;
  style?: React.CSSProperties;
  as?: 'div' | 'section' | 'p' | 'li' | 'span' | 'header';
  children: React.ReactNode;
}) {
  const cls = [clip ? 'clip' : 'rv', className].filter(Boolean).join(' ');
  return (
    <Tag className={cls} style={{ ...style, '--i': index } as React.CSSProperties}>
      {children}
    </Tag>
  );
}
