const identityKey = "onboardiq:anonymous-id";

export async function getAnonymousIdentity() {
  function readOrCreateIdentity() {
    const saved = localStorage.getItem(identityKey);
    if (saved) return saved;

    const identity = crypto.randomUUID();
    localStorage.setItem(identityKey, identity);
    return identity;
  }

  return localStorage.getItem(identityKey) ||
    (navigator.locks ? navigator.locks.request(identityKey, readOrCreateIdentity) : readOrCreateIdentity());
}
