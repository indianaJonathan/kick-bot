import '@testing-library/jest-dom/vitest';
import { beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

// O fakeBrowser guarda estado em memória (storage, alarms, listeners) entre
// testes; sem reset, um teste de reconcile() herda o alarme do anterior.
beforeEach(() => {
  fakeBrowser.reset();
});
