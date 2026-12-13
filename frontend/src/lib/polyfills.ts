import { Buffer } from 'buffer';

const g = globalThis as typeof globalThis & {
  Buffer?: typeof Buffer;
  global?: typeof globalThis;
  process?: NodeJS.Process;
};

if (!g.Buffer) {
  g.Buffer = Buffer;
}

if (!g.global) {
  g.global = globalThis;
}

if (!g.process) {
  g.process = {
    env: {},
    version: '',
    browser: true,
    nextTick: (fn: (...args: unknown[]) => void, ...args: unknown[]) => {
      Promise.resolve().then(() => fn(...args));
    },
  } as unknown as NodeJS.Process;
}
