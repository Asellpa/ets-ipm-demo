import {
  Children,
  cloneElement,
  isValidElement,
  type CSSProperties,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { optionTone, palette } from '../lib/tones';
import type { Kind } from '../types/tones';

/**
 * Keep native select/keyboard behaviour while styling its value and supported options with semantic colours.
 */
export default function ToneSelect({
  kind,
  children,
  className = '',
  value,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { kind?: Kind }) {
  const current = String(value ?? '');
  return (
    <select
      {...props}
      value={value}
      className={(kind ? 'tone-select ' : '') + className}
      data-tone={kind ? optionTone(current, kind) : undefined}
      style={kind ? { ...palette[optionTone(current, kind)], ...props.style } : props.style}
    >
      {kind
        ? Children.map(children, (child) => {
            if (
              !isValidElement<{
                value?: string | number;
                children?: ReactNode;
                style?: CSSProperties;
              }>(child) ||
              child.type !== 'option'
            )
              return child;
            const option = String(child.props.value ?? child.props.children ?? '');
            return cloneElement(child, {
              style: { ...palette[optionTone(option, kind)], ...child.props.style },
            });
          })
        : children}
    </select>
  );
}
