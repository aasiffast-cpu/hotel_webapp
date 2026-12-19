const { isDemoMode } = require("../config/runtime");
const { getPool, getMongoDatabase, getDatabaseProvider } = require("../config/db");

const demoLocations = new Map();
const minimumUpdateIntervalMs = 4000;
const activeLocationWindowSeconds = 30;

function mapLocation(row) {
  return {
    orderId: row.order_id || row.orderId,
    hotelId: row.hotel_id || row.hotelId,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracy: Number(row.accuracy),
    updatedAt: new Date(row.updated_at || row.updatedAt).toISOString()
  };
}

async function getHotelLocations(hotelId) {
  if (isDemoMode()) {
    const now = Date.now();
    return [...demoLocations.values()]
      .filter(location => location.hotelId === hotelId && now - new Date(location.updatedAt).getTime() <= activeLocationWindowSeconds * 1000);
  }

  if (getDatabaseProvider() === "mongodb") {
    const cutoff = new Date(Date.now() - activeLocationWindowSeconds * 1000);
    const locations = await getMongoDatabase().collection("order_locations")
      .find({ hotelId, updatedAt: { $gte: cutoff } })
      .toArray();
    return locations.map(mapLocation);
  }

  const result = await getPool().query(
    `SELECT order_id, hotel_id, latitude, longitude, accuracy, updated_at
     FROM order_locations
     WHERE hotel_id = $1 AND updated_at >= NOW() - ($2::integer * INTERVAL '1 second')`,
    [hotelId, activeLocationWindowSeconds]
  );
  return result.rows.map(mapLocation);
}

async function saveOrderLocation(order, coordinates) {
  if (isDemoMode()) {
    const previous = demoLocations.get(order._id);
    if (previous && Date.now() - new Date(previous.updatedAt).getTime() < minimumUpdateIntervalMs) {
      return { throttled: true };
    }
    const location = {
      orderId: order._id,
      hotelId: order.hotelId,
      ...coordinates,
      updatedAt: new Date().toISOString()
    };
    demoLocations.set(order._id, location);
    return { location };
  }

  if (getDatabaseProvider() === "mongodb") {
    const updatedAt = new Date();
    const cutoff = new Date(updatedAt.getTime() - minimumUpdateIntervalMs);
    try {
      const result = await getMongoDatabase().collection("order_locations").updateOne(
        {
          _id: order._id,
          $or: [{ updatedAt: { $lte: cutoff } }, { updatedAt: { $exists: false } }]
        },
        {
          $set: {
            orderId: order._id,
            hotelId: order.hotelId,
            ...coordinates,
            updatedAt
          }
        },
        { upsert: true }
      );
      if (!result.matchedCount && !result.upsertedCount) return { throttled: true };
      return {
        location: {
          orderId: order._id,
          hotelId: order.hotelId,
          ...coordinates,
          updatedAt: updatedAt.toISOString()
        }
      };
    } catch (error) {
      if (error.code === 11000) return { throttled: true };
      throw error;
    }
  }

  const result = await getPool().query(
    `INSERT INTO order_locations (order_id, hotel_id, latitude, longitude, accuracy, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (order_id) DO UPDATE
     SET hotel_id = EXCLUDED.hotel_id,
         latitude = EXCLUDED.latitude,
         longitude = EXCLUDED.longitude,
         accuracy = EXCLUDED.accuracy,
         updated_at = NOW()
     WHERE order_locations.updated_at <= NOW() - ($6::integer * INTERVAL '1 millisecond')
     RETURNING order_id, hotel_id, latitude, longitude, accuracy, updated_at`,
    [order._id, order.hotelId, coordinates.latitude, coordinates.longitude, coordinates.accuracy, minimumUpdateIntervalMs]
  );
  return result.rows.length ? { location: mapLocation(result.rows[0]) } : { throttled: true };
}

async function clearOrderLocation(orderId) {
  if (isDemoMode()) {
    demoLocations.delete(orderId);
    return;
  }
  if (getDatabaseProvider() === "mongodb") {
    await getMongoDatabase().collection("order_locations").deleteOne({ _id: orderId });
    return;
  }
  await getPool().query("DELETE FROM order_locations WHERE order_id = $1", [orderId]);
}

module.exports = { getHotelLocations, saveOrderLocation, clearOrderLocation };
