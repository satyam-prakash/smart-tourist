import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { Server as SocketIOServer } from "socket.io";

import { env } from "./config/env.js";
import { openApiSpec } from "./docs/openapi.js";
import { initSocketManager } from "./services/realtime/socketManager.js";

import authRoutes from "./routes/auth.js";
import dtidRoutes from "./routes/dtid.js";
import cityRoutes from "./routes/cities.js";
import tripRoutes from "./routes/trips.js";
import geofenceRoutes from "./routes/geofences.js";
import telemetryRoutes from "./routes/telemetry.js";
import sosRoutes from "./routes/sos.js";
import incidentRoutes from "./routes/incidents.js";

const app = express();
const server = http.createServer(app);

const io = new SocketIOServer(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});
initSocketManager(io);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "tourist-safety-api",
    blockchain_mode: env.mockBlockchain ? "MOCK" : "ON_CHAIN",
    default_city: env.defaultCity,
  });
});

app.get("/openapi.json", (_req, res) => res.json(openApiSpec));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/dtid", dtidRoutes);
app.use("/api/v1/cities", cityRoutes);
app.use("/api/v1/trips", tripRoutes);
app.use("/api/v1/geofences", geofenceRoutes);
app.use("/api/v1/telemetry", telemetryRoutes);
app.use("/api/v1/sos", sosRoutes);
app.use("/api/v1/incidents", incidentRoutes);

server.listen(env.port, "0.0.0.0", () => {
  console.log(`API running on http://localhost:${env.port}`);
  console.log(`Swagger Docs at http://localhost:${env.port}/docs`);
});
