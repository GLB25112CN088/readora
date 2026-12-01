/** Run fn(0..count-1) with at most `limit` running at once. */
export async function pool(count, limit, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.max(0, Math.min(limit, count)) }, async () => {
    while (next < count) {
      const i = next++;
      await fn(i);
    }
  });
  await Promise.all(workers);
}
