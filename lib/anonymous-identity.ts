const identityKey = "onboardiq:anonymous-id";

export function readAnonymousIdentity() {
  return localStorage.getItem(identityKey);
}

export async function getAnonymousIdentity() {
  function readOrCreateIdentity() {
    const saved = readAnonymousIdentity();
    if (saved) return saved;

    const identity = crypto.randomUUID();
    localStorage.setItem(identityKey, identity);
    return identity;
  }

  return readAnonymousIdentity() ||
    (navigator.locks ? navigator.locks.request(identityKey, readOrCreateIdentity) : readOrCreateIdentity());
}
