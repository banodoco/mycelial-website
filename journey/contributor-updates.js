// One channel per contributor list. Painting a speculative atlas does not
// change the list. Only a committed change of people reaches its readers.
const channels = new WeakMap();

export function contributorUpdates(contributors) {
  if (!channels.has(contributors)) channels.set(contributors, new EventTarget());
  return channels.get(contributors);
}

export function contributorLabel({ id, name, role }) {
  return [name, role].filter(Boolean).join(' · ') || id;
}
