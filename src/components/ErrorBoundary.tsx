import { AlertTriangle } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Feature-level error boundary. Constitution: every top-level feature route is
 * wrapped in one of these. Never let a component throw all the way to the shell.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Production telemetry goes here (do not console.log PII per constitution).
    // For now, surface to the browser dev console in development only.
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.error('[ErrorBoundary]', error, info.componentStack);
    }
  }

  private handleReset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      if (this.props.fallback) return <>{this.props.fallback}</>;

      return (
        <div className="mx-auto max-w-lg py-16">
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <div className="rounded-full bg-destructive/10 p-3 text-destructive">
                <AlertTriangle className="h-6 w-6" aria-hidden />
              </div>
              <div>
                <h2 className="text-lg font-semibold">Something went wrong</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  This screen failed to render. Try again or navigate away and back.
                </p>
              </div>
              <Button variant="outline" onClick={this.handleReset}>
                Try again
              </Button>
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
