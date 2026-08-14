import React from 'react';
import { Loader2 } from 'lucide-react';
import styles from './spinner.module.css';

interface SpinnerProps {
  size?: number;
  className?: string;
}

export function Spinner({ size = 18, className = '' }: SpinnerProps) {
  return (
    <Loader2 
      className={`${styles.spinner} ${className}`.trim()} 
      size={size} 
    />
  );
}
