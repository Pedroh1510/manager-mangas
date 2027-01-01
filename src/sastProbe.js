export async function sastProbe(items, send) {
  for (const item of items) {
    await send(item)
  }
}
