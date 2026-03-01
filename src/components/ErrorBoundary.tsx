import React from 'react';
import { logError } from '../logger';

type Props = {
  children: React.ReactNode;
};

type State = {
  hasError: boolean;
};

export class ErrorBoundary extends React.Component<Props, State> {
  public constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  public static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    logError('renderer', 'ErrorBoundary captured renderer exception', { error, errorInfo });
  }

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <main style={{ padding: '2rem', color: '#fff', background: '#151a24', minHeight: '100vh' }}>
          <h1>Что-то пошло не так</h1>
          <p>Интерфейс перешёл в безопасный режим. Перезапустите приложение.</p>
        </main>
      );
    }

    return this.props.children;
  }
}
