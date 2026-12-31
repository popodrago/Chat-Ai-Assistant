import React from 'react';

interface MindaLogoProps {
  className?: string;
  size?: number;
  title?: string;
}

/**
 * Standalone creative "M" mark in Claude-inspired warm brown / terracotta.
 * Sculpted twin curved ribbons converging into a central serif-like valley.
 */
export function MindaLogo({ className = '', size = 28, title }: MindaLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path
        d="M5.5 32.5V15.5C5.5 9.9 10.6 7.4 14.9 10.7L20 14.7L25.1 10.7C29.4 7.4 34.5 9.9 34.5 15.5V32.5"
        stroke="#C96D46"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.2 29.8V18.8C12.2 17.1 14 16.1 15.4 17.1L20 20.8L24.6 17.1C26 16.1 27.8 17.1 27.8 18.8V29.8"
        stroke="#DF8A62"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 20.8L20 31"
        stroke="#B55835"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
