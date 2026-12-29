// SALIHUB — one navigation at a time.
// -----------------------------------------------------------------
// A fast double tap (or two fingers on two cards) must never open a
// page twice. Every SaliHub navigation goes through `go()`: the first
// call runs, and any other call in the next beat is dropped, until
// the new page has had time to arrive.

const LOCK_MS = 900;
let lockedUntil = 0;

/** Runs `fn` unless another SaliHub navigation started moments ago. */
export function go(fn: () => void): void {
  const now = Date.now();
  if (now < lockedUntil) return;
  lockedUntil = now + LOCK_MS;
  fn();
}

/** `go` for a press handler. */
export function goOnPress(fn: () => void): () => void {
  return () => go(fn);
}
