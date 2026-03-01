import type React from 'react';

type WebviewEventMap = {
  'did-navigate': Event;
  'did-navigate-in-page': Event;
  'page-title-updated': Event;
};

interface ElectronWebviewElement extends HTMLElement {
  src: string;
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  addEventListener<K extends keyof WebviewEventMap>(
    type: K,
    listener: (this: ElectronWebviewElement, ev: WebviewEventMap[K]) => void
  ): void;
  removeEventListener<K extends keyof WebviewEventMap>(
    type: K,
    listener: (this: ElectronWebviewElement, ev: WebviewEventMap[K]) => void
  ): void;
  getTitle(): string;
  getURL(): string;
}

declare global {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<ElectronWebviewElement>, ElectronWebviewElement> & {
        src?: string;
        partition?: string;
        allowpopups?: string;
      };
    }
  }
}

export {};
