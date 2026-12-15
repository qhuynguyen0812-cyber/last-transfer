// Input is a trusted local role -> digest manifest produced AFTER receipt
// verification, citation, source and scope checks. Never use model output as the manifest.
const sha = /^sha256-[a-f0-9]{64}$/;

export function bindCitations(expected) {
  const required = new Map(Object.entries(expected));
  if (!required.size || [...required].some(([role, digest]) =>
    !role.trim() || typeof digest !== 'string' || !sha.test(digest))) {
    throw new TypeError('Missing or invalid trusted role binding');
  }
  return (claims) => {
    const fail = (reason, role = null) => ({ ok: false, reason, role });
    if (!Array.isArray(claims)) return fail('invalid-list');
    const seen = new Set();
    for (const pair of claims) {
      if (!Array.isArray(pair) || pair.length !== 2) return fail('invalid-pair');
      const [role, digest] = pair;
      if (!required.has(role)) return fail('unexpected-role');
      if (seen.has(role)) return fail('duplicate-role', role);
      if (digest !== required.get(role)) return fail('wrong-bundle', role);
      seen.add(role);
    }
    for (const role of required.keys()) {
      if (!seen.has(role)) return fail('missing-role', role);
    }
    return { ok: true };
  };
}
