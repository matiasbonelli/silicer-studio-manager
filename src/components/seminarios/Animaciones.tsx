import type { ReactNode } from 'react';
import AnimatedContent, { type AnimatedContentProps } from '@/components/landing/AnimatedContent';
import SplitText from '@/components/landing/SplitText';

export const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** La misma entrada al hacer scroll de la landing (sube y se enfoca). Si la persona pidió
 * reducir el movimiento en su dispositivo, el contenido aparece directamente. */
export function Aparece({ children, ...props }: AnimatedContentProps & { children: ReactNode }) {
  if (sinMovimiento()) {
    const Tag = props.as ?? 'div';
    return (
      <Tag className={props.className} style={props.style}>
        {children}
      </Tag>
    );
  }
  return <AnimatedContent {...props}>{children}</AnimatedContent>;
}

/** Titular que entra palabra por palabra, como el de la landing. */
export function Titular({ texto }: { texto: string }) {
  if (sinMovimiento()) return <>{texto}</>;
  return (
    <SplitText
      tag="span"
      text={texto}
      splitType="words"
      delay={110}
      duration={1.4}
      ease="power2.out"
      from={{ opacity: 0, y: 24 }}
      to={{ opacity: 1, y: 0 }}
    />
  );
}
