import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@/assets/styles.css';
import App from './App.tsx';

// O popup remonta a cada abertura, então o cliente nasce e morre com ele. O
// cache que sobrevive é o do storage — ver `lib/use-emote-catalog.ts`.
const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
});

// biome-ignore lint/style/noNonNullAssertion: o #root vive no index.html deste entrypoint
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
