import type { RouteLocationRaw } from 'vue-router';

export interface UiButtonProps {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  to?: RouteLocationRaw;
}
