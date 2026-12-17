import { openDB } from "idb";

const DB_NAME = "safetour_offline_db";
const DB_VERSION = 1;

async function getDb() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      if (!db.objectStoreNames.contains("sos_queue")) {
        db.createObjectStore("sos_queue", { keyPath: "id", autoIncrement: true });
      }
    },
  });
}

export async function saveOfflineGeoFences(city, polygons) {
  const db = await getDb();
  await db.put("kv", { city, polygons, syncedAt: Date.now() }, "geofences");
}

export async function loadOfflineGeoFences() {
  const db = await getDb();
  return (await db.get("kv", "geofences")) || { city: "Shillong", polygons: [] };
}

export async function saveOfflineTrip(tripData) {
  const db = await getDb();
  await db.put("kv", tripData, "active_trip");
}

export async function loadOfflineTrip() {
  const db = await getDb();
  return await db.get("kv", "active_trip");
}

export async function queueOfflineSos(payload) {
  const db = await getDb();
  await db.add("sos_queue", { ...payload, queuedAt: Date.now() });
}

export async function popAllQueuedSos() {
  const db = await getDb();
  const all = await db.getAll("sos_queue");
  await db.clear("sos_queue");
  return all;
}
