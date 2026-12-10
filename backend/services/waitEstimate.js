const demoStore = require("./demoStore");

function estimateWaitMinutes(hotelId) {
  const menu = demoStore.menuItems.filter(item => item.hotelId === hotelId && item.isAvailable);
  const prepTimes = menu.map(item => Number(item.preparationTime)).filter(Number.isFinite).sort((a, b) => a - b);
  const averagePrep = prepTimes.length ? prepTimes[Math.floor(prepTimes.length / 2)] : 20;
  const now = Date.now();
  const activeOrders = demoStore.orders.filter(order =>
    order.hotelId === hotelId &&
    ["CONFIRMED", "ACCEPTED", "PREPARING"].includes(order.status)
  );
  const queueMinutes = activeOrders.reduce((total, order) => {
    if (order.status === "PREPARING" && order.estimatedReadyAt) {
      return total + Math.max(0, Math.ceil((new Date(order.estimatedReadyAt).getTime() - now) / 60000));
    }
    return total + Math.max(1, ...order.items.map(item => Number(item.preparationTime) || 0));
  }, 0);
  const availableTables = demoStore.tables.some(table => table.hotelId === hotelId && table.status === "AVAILABLE");
  const tableRelease = demoStore.tables
    .filter(table => table.hotelId === hotelId && table.expectedReleaseAt && new Date(table.expectedReleaseAt).getTime() > now)
    .map(table => Math.ceil((new Date(table.expectedReleaseAt).getTime() - now) / 60000))
    .sort((a, b) => a - b)[0];
  const tableWait = !availableTables ? (tableRelease === undefined ? 30 : tableRelease + 5) : 0;
  const minimum = Math.min(120, Math.max(5, queueMinutes + averagePrep, tableWait));
  return {
    min: minimum,
    max: Math.min(130, minimum + Math.max(5, Math.round(averagePrep * 0.4))),
    calculatedAt: new Date().toISOString()
  };
}

module.exports = estimateWaitMinutes;
