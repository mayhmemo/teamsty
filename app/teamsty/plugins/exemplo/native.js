// Example plugin, native part: counts clicks in the caller's profile storage.
function start(ctx) {
  ctx.expose({
    count(call) {
      return call.profileStorage.get("clicks", 0);
    },
    click(call) {
      const count = call.profileStorage.get("clicks", 0) + 1;
      call.profileStorage.set("clicks", count);
      return count;
    },
  });
}

module.exports = { start };
