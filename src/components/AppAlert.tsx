import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export type AppAlertVariant = 'default' | 'destructive' | 'warning' | 'info' | 'success';

const ICONS: Record<AppAlertVariant, React.ElementType> = {
  default: Info,
  destructive: AlertCircle,
  warning: AlertTriangle,
  info: Info,
  success: CheckCircle2,
};

interface AppAlertProps {
  variant?: AppAlertVariant;
  title?: string;
  description: React.ReactNode;
  className?: string;
}

export function AppAlert({ variant = 'info', title, description, className }: AppAlertProps) {
  const Icon = ICONS[variant];
  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    <Alert variant={variant as any} className={className}>
      <Icon className="h-4 w-4" />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  );
}
